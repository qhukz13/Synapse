import MarkdownView, { CodeBlock } from "./markdown/MarkdownView";
import { useMemo } from "react";

export function parseRows(source: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (c === '"' && quoted && source[i + 1] === '"') {
      field += '"';
      i++;
    } else if (c === '"' && (quoted || !field)) quoted = !quoted;
    else if (!quoted && c === separator) {
      row.push(field);
      field = "";
    } else if (!quoted && (c === "\n" || c === "\r")) {
      if (c === "\r" && source[i + 1] === "\n") i++;
      rows.push([...row, field]);
      row = [];
      field = "";
      if (rows.length === 501) return rows;
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}
function lines(value: unknown) {
  return typeof value === "string"
    ? value
    : Array.isArray(value)
      ? value.filter((v) => typeof v === "string").join("")
      : "";
}
function object(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}
function Output({ value }: { value: unknown }) {
  const out = object(value),
    data = object(out.data);
  const image = lines(data["image/png"]);
  if (image)
    return (
      <img
        loading="lazy"
        alt="Notebook output"
        src={"data:image/png;base64," + image}
      />
    );
  const text =
    lines(out.text) ||
    lines(data["text/plain"]) ||
    (Array.isArray(out.traceback) ? out.traceback.map(lines).join("\n") : "");
  if (text) return <pre>{text}</pre>;
  const html = lines(data["text/html"]);
  if (html)
    return (
      <iframe
        sandbox=""
        title="Notebook output"
        referrerPolicy="no-referrer"
        srcDoc={
          `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>body{color:#222;font:14px sans-serif}</style>` +
          html.replace(/<meta\b[^>]*>/gi, "")
        }
      />
    );
  return <small>Unsupported output format</small>;
}
function Notebook({ source }: { source: string }) {
  const book = useMemo(() => {
    try {
      return object(JSON.parse(source));
    } catch {
      return { cells: null };
    }
  }, [source]);
  if (!Array.isArray(book.cells))
    return <p role="alert">This notebook has no readable cell list.</p>;
  const language =
    lines(object(object(book.metadata).language_info).name) || "python";
  return (
    <div className="notebook">
      <small>{book.cells.length} cells · Saved outputs only</small>
      {book.cells.map((raw, i) => {
        const cell = object(raw),
          code = lines(cell.source);
        return (
          <section key={i} className="notebook-cell">
            {cell.cell_type === "markdown" ? (
              <MarkdownView source={code} resolveLink={() => undefined} />
            ) : cell.cell_type === "code" ? (
              <>
                <small>
                  In [
                  {typeof cell.execution_count === "number"
                    ? cell.execution_count
                    : " "}
                  ]
                </small>
                <CodeBlock language={language} code={code} />
              </>
            ) : (
              <pre>{code}</pre>
            )}
            {Array.isArray(cell.outputs) &&
              cell.outputs.map((output, index) => (
                <Output key={index} value={output} />
              ))}
          </section>
        );
      })}
    </div>
  );
}
export default function StudyFile({
  source,
  extension,
}: {
  source: string;
  extension: string;
}) {
  if (extension === "ipynb") return <Notebook source={source} />;
  if (!source) return <p>Empty file</p>;
  if (extension === "md")
    return <MarkdownView source={source} resolveLink={() => undefined} />;
  if (extension === "csv" || extension === "tsv") {
    const rows = parseRows(source, extension === "csv" ? "," : "\t");
    return (
      <>
        {rows.length > 500 && <p>Showing the first 500 rows.</p>}
        <table className="data-preview">
          <tbody>
            {rows.slice(0, 500).map((row, i) => (
              <tr key={i}>
                {row.map((value, j) =>
                  i ? <td key={j}>{value}</td> : <th key={j}>{value}</th>,
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <details>
          <summary>Source</summary>
          <pre>{source}</pre>
        </details>
      </>
    );
  }
  return <CodeBlock language={extension} code={source} />;
}
