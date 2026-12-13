import { Temporal } from "@js-temporal/polyfill";
import type { Context } from "../app";
import {
  STREAK_MIN_MS,
  dailyStudyTime,
  type Interval,
} from "@synapse/core/sessions";

export function registerStats({ app, state, sessions, work, nid }: Context) {
  app.get("/api/stats/streak", () => {
    const { today, todayMs, timeZone, streak } = sessions.stats();
    return { today, todayMs, timeZone, ...streak, thresholdMs: STREAK_MIN_MS };
  });
  app.get("/api/stats", () => {
    const { today, todayMs, timeZone, streak, dailyMs, totalMs } =
      sessions.stats();
    const topics = new Map(work.index.nodes.map((n) => [nid(n.slug), n]));
    const groups = {
      stage: new Map<string, Interval[]>(),
      domain: new Map<string, Interval[]>(),
      topic: new Map<string, Interval[]>(),
      session: new Map<string, Interval[]>(),
    };
    function add(
      group: Map<string, Interval[]>,
      key: string,
      interval: Interval,
    ) {
      if (!group.has(key)) group.set(key, []);
      group.get(key)!.push(interval);
    }
    const now = Date.now();
    for (const row of state.db
      .prepare(
        `SELECT s.id,s.nid,s.state,g.started_at,g.ended_at FROM study_session s JOIN session_segment g ON s.id=g.session_id WHERE s.state!='discarded'`,
      )
      .iterate()) {
      const node = topics.get(String(row.nid));
      const fallback = row.nid === null ? "General study" : "Unlinked topic";
      const interval = {
        start: Number(row.started_at),
        end: Number(row.ended_at ?? (row.state === "running" ? now : 0)),
      };
      add(
        groups.stage,
        node ? (node.stage ? "Stage " + node.stage : "Unassigned") : fallback,
        interval,
      );
      add(
        groups.domain,
        node ? node.domain || "Unassigned" : fallback,
        interval,
      );
      add(groups.topic, node?.slug ?? fallback, interval);
      if (row.state === "ended") add(groups.session, String(row.id), interval);
    }
    const totals = (group: Map<string, Interval[]>) =>
      Array.from(group, ([key, segments]) => ({
        key,
        value: Object.values(dailyStudyTime(segments, timeZone, now)).reduce(
          (a, b) => a + b,
          0,
        ),
      }))
        .filter((r) => r.value > 0)
        .sort((a, b) => b.value - a.value);
    const lengths = [0, 0, 0, 0];
    for (const { value } of totals(groups.session)) {
      const i =
        value < 600000 ? 0 : value < 1800000 ? 1 : value < 3600000 ? 2 : 3;
      lengths[i] = lengths[i]! + 1;
    }
    const weeks = new Map<
      string,
      { key: string; ms: number; completed: number; reviews: number }
    >();
    function week(date: Temporal.PlainDate) {
      const key = date.subtract({ days: date.dayOfWeek - 1 }).toString();
      if (!weeks.has(key))
        weeks.set(key, { key, ms: 0, completed: 0, reviews: 0 });
      return weeks.get(key)!;
    }
    for (const [date, ms] of Object.entries(dailyMs))
      week(Temporal.PlainDate.from(date)).ms += ms;
    for (const row of state.db
      .prepare(
        `SELECT at,0 AS review FROM status_event WHERE to_category='completed' AND from_category IS NOT 'completed' UNION ALL SELECT completed_at,1 FROM review_log`,
      )
      .iterate()) {
      const w = week(
        Temporal.Instant.fromEpochMilliseconds(Number(row.at))
          .toZonedDateTimeISO(timeZone)
          .toPlainDate(),
      );
      if (row.review) w.reviews++;
      else w.completed++;
    }
    return {
      today,
      todayMs,
      timeZone,
      streak,
      dailyMs,
      totalMs,
      thresholdMs: STREAK_MIN_MS,
      weeks: [...weeks.values()].sort((a, b) => b.key.localeCompare(a.key)),
      stage: totals(groups.stage),
      domain: totals(groups.domain),
      topic: totals(groups.topic).map((r) => ({
        ...r,
        key: work.index.nodes.find((n) => n.slug === r.key)?.title ?? r.key,
      })),
      lengths,
    };
  });
}
