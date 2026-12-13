import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import "./statistics.css";

type Row = { key: string; value: number };
type Stats = {
  today: string;
  todayMs: number;
  totalMs: number;
  timeZone: string;
  thresholdMs: number;
  streak: { current: number; longest: number };
  dailyMs: Record<string, number>;
  weeks: { key: string; ms: number; completed: number; reviews: number }[];
  stage: Row[];
  domain: Row[];
  topic: Row[];
  lengths: number[];
};
function duration(ms: number) {
  const m = Math.floor(ms / 60000);
  return m >= 60
    ? Math.floor(m / 60) + "h " + (m % 60) + "m"
    : m + "m " + (Math.floor(ms / 1000) % 60) + "s";
}
function Table({ rows, time }: { rows: Row[]; time: boolean }) {
  return (
    <details>
      <summary>View data</summary>
      <table>
        <thead>
          <tr>
            <th>Group</th>
            <th>{time ? "Study time" : "Count"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, value }, i) => (
            <tr key={i}>
              <th scope="row">{key}</th>
              <td>{time ? duration(value) : value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
function calendar(year: number, d: Stats) {
  const rows: Row[] = [];
  for (
    let date = Date.UTC(year, 0, 1);
    date < Date.UTC(year + 1, 0, 1);
    date += 86400000
  ) {
    const key = new Date(date).toISOString().slice(0, 10);
    if (key > d.today) break;
    rows.push({ key, value: d.dailyMs[key] ?? 0 });
  }
  return rows;
}
function download(groups: { title: string; rows: Row[]; time: boolean }[]) {
  const lines = ["Metric,Group,Value,Unit"];
  for (const { title, rows, time } of groups)
    for (const { key, value } of rows) {
      const safe = key.replace(/^(?=\s*[=+@-])/, "'").replaceAll('"', '""');
      lines.push(
        [title, '"' + safe + '"', value, time ? "milliseconds" : "count"].join(
          ",",
        ),
      );
    }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "synapse-statistics.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function Statistics() {
  const { data: d, error } = useQuery<Stats>({
    queryKey: ["stats"],
    refetchInterval: 30000,
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/stats", { signal });
      if (!res.ok) throw Error("Could not load statistics.");
      return res.json();
    },
  });
  const [selected, setYear] = useState<number>();
  if (error) return <p role="alert">{error.message}</p>;
  if (!d) return <p role="status">Loading statistics…</p>;
  const current = Number(d.today.slice(0, 4)),
    year = selected ?? current;
  const days = calendar(year, d);
  const first = Math.min(
    current,
    ...Object.keys(d.dailyMs).map((x) => Number(x.slice(0, 4))),
  );
  const groups = [
    {
      title: "Weekly study time",
      rows: d.weeks.map((w) => ({ key: w.key, value: w.ms })),
      time: true,
    },
    {
      title: "Completed sessions by length",
      rows: ["Under 10 min", "10–29 min", "30–59 min", "60+ min"].map(
        (key, i) => ({ key, value: d.lengths[i]! }),
      ),
      time: false,
    },
    { title: "Time by stage", rows: d.stage, time: true },
    { title: "Time by domain", rows: d.domain, time: true },
    {
      title: "Weekly completions",
      rows: d.weeks.map((w) => ({ key: w.key, value: w.completed })),
      time: false,
    },
    {
      title: "Weekly reviews",
      rows: d.weeks.map((w) => ({ key: w.key, value: w.reviews })),
      time: false,
    },
    { title: "Time by topic", rows: d.topic, time: true },
  ];
  return (
    <div className="statistics">
      <header className="panel-heading">
        <h1>Statistics</h1>
        <button
          onClick={() =>
            download([
              {
                title: "Daily study time",
                time: true,
                rows: Object.entries(d.dailyMs).map(([key, value]) => ({
                  key,
                  value,
                })),
              },
              ...groups,
            ])
          }
        >
          Export CSV
        </button>
      </header>
      <section className="dashboard-panel">
        <div className="stat-summary">
          {[
            ["Current streak", d.streak.current + " days"],
            ["Longest streak", d.streak.longest + " days"],
            ["Total study", duration(d.totalMs)],
            ["Today", duration(d.todayMs)],
          ].map(([label, value]) => (
            <div key={label}>
              {label}
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <progress
          aria-label="Today's streak goal"
          max={d.thresholdMs}
          value={Math.min(d.todayMs, d.thresholdMs)}
        />
        <p>
          A day counts when you record at least 10 minutes of study (local time,
          midnight to midnight). · {d.timeZone}
        </p>
        {!d.totalMs && (
          <p>Statistics appear after your first recorded session.</p>
        )}
        <div className="panel-heading">
          <h2>Daily study time</h2>
          <select
            aria-label="Calendar year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {Array.from({ length: current - first + 1 }, (_, i) => (
              <option key={i}>{current - i}</option>
            ))}
          </select>
        </div>
        <div className="calendar-scroll">
          <div className="study-calendar">
            {"MTWTFSS".split("").map((day, i) => (
              <small key={i}>{day}</small>
            ))}
            {days.map(({ key, value }, i) => {
              const title =
                key +
                " · " +
                duration(value) +
                " · " +
                (value >= d.thresholdMs ? "qualifies" : "below 10 min");
              return (
                <span
                  key={key}
                  title={title}
                  aria-label={title}
                  role="img"
                  className={value >= d.thresholdMs ? "qualified" : ""}
                  style={{
                    gridRow: i
                      ? undefined
                      : ((new Date(key).getUTCDay() + 6) % 7) + 1,
                    background: value
                      ? "color-mix(in srgb,var(--accent) " +
                        (value < 600000
                          ? 20
                          : value < 1200000
                            ? 40
                            : value < 1800000
                              ? 60
                              : value < 3600000
                                ? 80
                                : 100) +
                        "%,var(--bg-2))"
                      : undefined,
                  }}
                />
              );
            })}
          </div>
        </div>
        <p>
          Darker to brighter marks more time. Outlined days qualify for your
          streak.
        </p>
        <Table rows={days} time />
      </section>
      <p>
        All time · Weeks start on Monday. Completions count recorded changes to
        completed status.
      </p>
      <div className="stats-grid">
        {groups.map(({ title, rows, time }) => {
          const max = Math.max(1, ...rows.map((r) => r.value));
          return (
            <section className="dashboard-panel" key={title}>
              <h2>{title}</h2>
              {rows.length ? (
                <>
                  {rows.slice(0, 8).map(({ key, value }, i) => (
                    <div className="stat-bar" key={i}>
                      <span>{key}</span>
                      <meter min={0} max={max} value={value} aria-label={key} />
                      <small>{time ? duration(value) : value}</small>
                    </div>
                  ))}
                  <Table rows={rows} time={time} />
                </>
              ) : (
                <p>No records yet.</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
