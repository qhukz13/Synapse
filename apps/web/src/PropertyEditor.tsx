import { useState } from "react";
import type { Topic } from "@synapse/core";
import type { Catalogue } from "@synapse/core/view";
import { useQueryClient } from "@tanstack/react-query";
export function PropertyEditor({
  note,
  catalog,
}: {
  note: Topic;
  catalog: Catalogue;
}) {
  const client = useQueryClient();
  const [field, setField] = useState<{
    key: string;
    hash: string;
    expect: string | string[];
  }>();
  const [values, setValues] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fields = Object.entries(note.fm.meta).filter(([key, v]) =>
    typeof v === "string"
      ? ["type", "domain", "difficulty", "importance"].includes(key)
      : ["tags", "prerequisites"].includes(key) &&
        Array.isArray(v) &&
        v.every((item) => typeof item === "string"),
  );
  if (!fields.length) return null;
  if (!field)
    return (
      <details>
        <summary>Edit properties</summary>
        <div className="view-controls">
          {fields.map(([key, v]) => (
            <button
              key={key}
              onClick={() => {
                const expect = v as string | string[];
                setField({ key, expect, hash: note.hash });
                setValues(typeof expect === "string" ? [expect] : expect);
                setError("");
              }}
            >
              Edit {key}
            </button>
          ))}
        </div>
      </details>
    );
  const list = Array.isArray(field.expect);
  function reaches(slug: string, seen = new Set<string>()): boolean {
    if (slug === note.slug) return true;
    if (seen.has(slug)) return false;
    seen.add(slug);
    const row = catalog.prerequisites[slug];
    return !!row && [...row.met, ...row.unmet].some((s) => reaches(s, seen));
  }
  const cycle =
    field.key === "prerequisites" &&
    values.some((value) =>
      catalog.topics.some(
        (t) =>
          t.title.toLowerCase() ===
            value
              .trim()
              .replace(/^\[\[|\]\]$/g, "")
              .toLowerCase() && reaches(t.slug),
      ),
    );
  async function save() {
    if (!field || busy) return;
    if (cycle && !confirm("This creates a prerequisite cycle. Save anyway?"))
      return;
    setBusy(true);
    try {
      const response = await fetch(
        "/api/topics/" + encodeURIComponent(note.slug) + "/property",
        {
          method: "PATCH",
          headers: { "x-synapse": "1", "content-type": "application/json" },
          body: JSON.stringify({
            kind: list ? "list" : "scalar",
            key: field.key,
            expect: field.expect,
            baseHash: field.hash,
            value: list ? values : values[0],
          }),
        },
      );
      if (!response.ok) throw Error((await response.json()).message);
      setField(undefined);
      await client.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save property.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="property-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <strong>Editing {field.key}</strong>
      {values.map((v, i) => (
        <div key={i}>
          <input
            required
            aria-label={field.key + (list ? " " + (i + 1) : "")}
            list={
              field.key === "prerequisites" ? "prerequisite-options" : undefined
            }
            value={v}
            onChange={(e) =>
              setValues(
                values.map((old, j) => (j === i ? e.target.value : old)),
              )
            }
          />
          {list && (
            <button
              type="button"
              onClick={() => setValues(values.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      {field.key === "prerequisites" && (
        <datalist id="prerequisite-options">
          {catalog.topics.map((t) => (
            <option key={t.slug} value={t.title} />
          ))}
        </datalist>
      )}
      {cycle && <p role="alert">This creates a prerequisite cycle.</p>}
      {error && <p role="alert">{error}</p>}
      <div>
        {list && (
          <button type="button" onClick={() => setValues([...values, ""])}>
            Add value
          </button>
        )}
        <button disabled={busy}>Save property</button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setField(undefined)}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
