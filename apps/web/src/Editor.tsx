import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { EditorView, basicSetup } from "codemirror";
import { markdown } from "@codemirror/lang-markdown";

const Preview = lazy(() => import("./markdown/MarkdownView"));
import { mergeDraft, savedDrafts, storeDraft, type Draft } from "./drafts";
interface Props {
  file: string;
  slug: string;
  title: string;
  source: { text: string; hash: string };
}
export default function Editor({ slug, title, source, file }: Props) {
  const mount = useRef<HTMLDivElement>(null),
    editor = useRef<EditorView | null>(null);
  const [base, setBase] = useState(source),
    [draft, setDraft] = useState(source.text);
  const [showPreview, setShowPreview] = useState(false);
  const [message, setMessage] = useState(""),
    [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<{
    hash: string;
    theirs: string;
  } | null>(null);
  const [id] = useState(() => crypto.randomUUID());
  const [recovered, setRecovered] = useState<Draft[]>([]);
  const [storageError, setStorageError] = useState(false);
  const newline = useRef(source.text.includes("\r\n") ? "\r\n" : "\n");
  useEffect(() => {
    void savedDrafts(file)
      .then((rows) =>
        setRecovered(rows.filter((r) => r.id !== id && r.text !== source.text)),
      )
      .catch(() => setStorageError(true));
  }, [file, id]);
  useEffect(() => {
    void storeDraft({ id, file, base, text: draft, at: Date.now() }).catch(() =>
      setStorageError(true),
    );
  }, [draft, base, file, id]);
  function replace(text: string, disk: { text: string; hash: string }) {
    const view = editor.current;
    if (!view) return;
    newline.current = disk.text.includes("\r\n") ? "\r\n" : "\n";
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
    });
    setBase(disk);
    setConflict(null);
  }
  function combine() {
    if (!conflict) return;
    const merged = mergeDraft(base.text, draft, conflict.theirs);
    if (merged === null) {
      setMessage(
        "Both versions changed the same lines. Compare them before choosing a version.",
      );
      return;
    }
    replace(merged, { text: conflict.theirs, hash: conflict.hash });
    setMessage("Independent edits combined. Review the draft before saving.");
  }
  useEffect(() => {
    if (!mount.current) return;
    const view = new EditorView({
      parent: mount.current,
      doc: source.text,
      extensions: [
        basicSetup,
        markdown(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ "aria-label": "Markdown source" }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged)
            setDraft(
              update.state.doc.toString().replace(/\n/g, newline.current),
            );
        }),
      ],
    });
    editor.current = view;
    return () => {
      view.destroy();
      editor.current = null;
    };
    // Editor state must survive updates after external writes.
  }, []);
  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(
        "/api/topics/" + encodeURIComponent(slug) + "/source",
        {
          method: "PUT",
          headers: { "X-Synapse": "1", "Content-Type": "application/json" },
          body: JSON.stringify({ text: draft, baseHash: base.hash }),
        },
      );
      const value = await response.json();
      if (response.status === 409 && value.details?.hash) {
        setConflict(value.details);
        setMessage(
          "The file changed on disk. Compare the versions before saving.",
        );
        return;
      }
      if (!response.ok) throw Error(value.message || "Save failed");
      setBase({ text: draft, hash: value.hash });
      setConflict(null);
      setMessage("Saved");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }
  function chooseDisk() {
    if (!conflict || !editor.current) return;
    replace(conflict.theirs, { text: conflict.theirs, hash: conflict.hash });
    setMessage("Disk version loaded");
  }
  return (
    <>
      <h1>Edit {title}</h1>
      {storageError && (
        <p role="alert">
          Browser draft storage is unavailable. Save before leaving.
        </p>
      )}
      {recovered.map((row) => (
        <details key={row.id}>
          <summary>Recover draft · {new Date(row.at).toLocaleString()}</summary>
          <pre>{row.text}</pre>
          <button
            type="button"
            disabled={saving || draft !== base.text}
            onClick={() => {
              replace(row.text, row.base);
              if (row.base.hash !== source.hash)
                setConflict({ hash: source.hash, theirs: source.text });
              setMessage("Draft recovered for review.");
            }}
          >
            Restore draft
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirm("Discard this saved draft?"))
                void storeDraft({ ...row, text: row.base.text })
                  .then(() =>
                    setRecovered((rows) => rows.filter((r) => r.id !== row.id)),
                  )
                  .catch(() => setStorageError(true));
            }}
          >
            Discard saved draft
          </button>
        </details>
      ))}

      {source.hash !== base.hash && !conflict && (
        <p role="status">The file changed on disk. Your draft is still open.</p>
      )}
      <form
        className="curriculum-editor-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving && !conflict && draft !== base.text) void save();
        }}
        onKeyDown={(event) => {
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "s"
          ) {
            event.preventDefault();
            event.currentTarget.requestSubmit();
          }
        }}
      >
        <div className={showPreview ? "editor-split" : ""}>
          <div className="source-editor" ref={mount} />
          {showPreview && (
            <Suspense fallback={<p role="status">Rendering preview…</p>}>
              <Preview
                source={draft.replace(
                  /^(?:\uFEFF)?---[^\S\r\n]*\r?\n[\s\S]*?\r?\n---[^\S\r\n]*(?:\r?\n|$)/,
                  "",
                )}
                resolveLink={() => undefined}
              />
            </Suspense>
          )}
        </div>
        <div className="view-controls">
          <button
            type="submit"
            disabled={saving || draft === base.text || !!conflict}
          >
            Save changes
          </button>
          <button
            type="button"
            aria-pressed={showPreview}
            onClick={() => setShowPreview(!showPreview)}
          >
            Preview
          </button>
          <p role="status">{message}</p>
        </div>
      </form>
      {conflict && (
        <section aria-label="Edit conflict">
          <h2>Compare versions</h2>
          <details>
            <summary>Original version</summary>
            <pre>{base.text}</pre>
          </details>
          <details open>
            <summary>Disk version</summary>
            <pre>{conflict.theirs}</pre>
          </details>
          <p>Your draft is still open above.</p>
          <div className="view-controls">
            <button type="button" onClick={combine}>
              Merge independent edits
            </button>
            <button type="button" onClick={chooseDisk}>
              Load disk version
            </button>
            <button
              type="button"
              onClick={() => {
                setBase({ text: conflict.theirs, hash: conflict.hash });
                setConflict(null);
                setMessage(
                  "Draft kept. Review it against the disk version before saving.",
                );
              }}
            >
              Keep draft for review
            </button>
          </div>
        </section>
      )}
    </>
  );
}
