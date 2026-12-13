import { afterAll, beforeAll, expect, it } from "vitest";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { configFrom, projectDir } from "./config";
import { createApp, type Context } from "./app";

let root: string;
let ctx: Context;
const headers = {
  host: "127.0.0.1:4317",
  origin: "http://127.0.0.1:4317",
  "x-synapse": "1",
  "content-type": "application/json",
};
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "synapse-reviews-"));
  await cp(
    join(projectDir, "packages/core/test/fixtures/vault"),
    join(root, "vault"),
    { recursive: true },
  );
  ctx = await createApp(
    configFrom({ vaultPath: join(root, "vault"), dataDir: join(root, "data") }),
  );
});
afterAll(async () => {
  await ctx?.app.close();
  if (root) await rm(root, { recursive: true, force: true });
});

it("queues only manually selected topics and records completed review history", async () => {
  const add = await ctx.app.inject({
    method: "POST",
    url: "/api/reviews",
    headers,
    payload: {
      slug: "machine-learning",
      dueDate: "2026-12-01",
      reason: "Revisit loss functions",
    },
  });
  expect(add.statusCode).toBe(201);
  expect(add.json()).toMatchObject({
    title: "Machine Learning",
    dueDate: "2026-12-01",
  });
  expect(
    (await ctx.app.inject({ url: "/api/reviews", headers })).json(),
  ).toHaveLength(1);
  expect(
    (
      await ctx.app.inject({
        method: "POST",
        url: "/api/reviews",
        headers,
        payload: { slug: "machine-learning" },
      })
    ).statusCode,
  ).toBe(409);
  expect(
    (
      await ctx.app.inject({
        method: "POST",
        url: "/api/reviews",
        headers,
        payload: { slug: "linear-regression", dueDate: "2026-02-30" },
      })
    ).statusCode,
  ).toBe(422);
  const complete = await ctx.app.inject({
    method: "POST",
    url: `/api/reviews/${add.json().id}/complete`,
    headers,
    payload: { confidence: 3, note: "Explained it from memory." },
  });
  expect(complete.statusCode).toBe(200);
  expect(
    (await ctx.app.inject({ url: "/api/reviews", headers })).json(),
  ).toHaveLength(0);
  expect(
    (
      await ctx.app.inject({ url: "/api/reviews?history=true", headers })
    ).json(),
  ).toMatchObject([
    {
      title: "Machine Learning",
      confidence: 3,
      note: "Explained it from memory.",
    },
  ]);
  expect(
    (
      await ctx.app.inject({
        method: "POST",
        url: `/api/reviews/${add.json().id}/complete`,
        headers,
        payload: {},
      })
    ).statusCode,
  ).toBe(404);
});

it("lets the learner remove a queued review without changing curriculum status", async () => {
  const originalStatus = (
    await ctx.app.inject({ url: "/api/topics/linear-regression", headers })
  ).json().status.value;
  const add = await ctx.app.inject({
    method: "POST",
    url: "/api/reviews",
    headers,
    payload: { slug: "linear-regression" },
  });
  expect(add.statusCode).toBe(201);
  const removed = await ctx.app.inject({
    method: "DELETE",
    url: `/api/reviews/${add.json().id}`,
    headers,
    payload: {},
  });
  expect(removed.statusCode).toBe(204);
  expect(
    (await ctx.app.inject({ url: "/api/reviews", headers })).json(),
  ).toHaveLength(0);
  expect(
    (
      await ctx.app.inject({ url: "/api/topics/linear-regression", headers })
    ).json().status.value,
  ).toBe(originalStatus);
});

it("unions overlapping intervals and uses the same local day for the streak and weekly totals", async () => {
  const start = Date.parse("2025-01-06T12:00Z");
  const db = ctx.state.db;
  db.prepare(
    "INSERT INTO study_session(id,nid,state,started_at,ended_at) VALUES('sample',?,'ended',?,?)",
  ).run(ctx.nid("linear-regression"), start, start + 600000);
  const insert = db.prepare(
    "INSERT INTO session_segment(session_id,started_at,ended_at) VALUES('sample',?,?)",
  );
  insert.run(start, start + 400000);
  insert.run(start + 300000, start + 600000);
  const stats = (await ctx.app.inject({ url: "/api/stats", headers })).json();
  expect(stats.dailyMs["2025-01-06"]).toBe(600000);
  expect(stats.weeks).toContainEqual({
    key: "2025-01-06",
    ms: 600000,
    completed: 0,
    reviews: 0,
  });
  expect(stats.lengths).toEqual([0, 1, 0, 0]);
  expect(stats.topic).toContainEqual({
    key: "Linear Regression",
    value: 600000,
  });
  expect(
    (await ctx.app.inject({ url: "/api/stats/streak", headers })).json(),
  ).toMatchObject({ longest: 1, thresholdMs: 600000 });
});
it("changes review dates and only schedules explicit follow-ups", async () => {
  const add = await ctx.app.inject({
    method: "POST",
    url: "/api/reviews",
    headers,
    payload: { slug: "vectors" },
  });
  expect(add.statusCode).toBe(201);
  const url = "/api/reviews/" + add.json().id;
  expect(
    (
      await ctx.app.inject({
        method: "PATCH",
        url,
        headers,
        payload: { dueDate: "2028-02-29" },
      })
    ).statusCode,
  ).toBe(200);
  const finish = (nextDueDate: string) =>
    ctx.app.inject({
      method: "POST",
      url: url + "/complete",
      headers,
      payload: { nextDueDate },
    });
  expect((await finish("2029-02-29")).statusCode).toBe(422);
  const queue = async () =>
    (await ctx.app.inject({ url: "/api/reviews", headers })).json();
  expect(await queue()).toMatchObject([
    { id: add.json().id, dueDate: "2028-02-29" },
  ]);
  expect((await finish("2029-03-01")).statusCode).toBe(200);
  expect(await queue()).toMatchObject([
    { slug: "vectors", dueDate: "2029-03-01" },
  ]);
  expect((await queue())[0].id).not.toBe(add.json().id);
});

it("restores recorded statistics and queue from an isolated database backup", async () => {
  const original = await ctx.app.inject({ url: "/api/stats", headers });
  const queue = await ctx.app.inject({ url: "/api/reviews", headers });
  const backup = await ctx.app.inject({
    method: "POST",
    url: "/api/settings/backup",
    headers,
    payload: {},
  });
  expect(backup.statusCode).toBe(200);
  const dataDir = join(root, "restore");
  await cp(backup.json().path, join(dataDir, "state.db"));
  const restored = await createApp(
    configFrom({ vaultPath: ctx.config.vaultPath, dataDir }),
  );
  try {
    expect(
      (await restored.app.inject({ url: "/api/stats", headers })).json(),
    ).toEqual(original.json());
    expect(
      (await restored.app.inject({ url: "/api/reviews", headers })).json(),
    ).toEqual(queue.json());
  } finally {
    await restored.app.close();
  }
});
