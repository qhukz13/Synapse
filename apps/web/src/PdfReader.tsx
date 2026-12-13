import { useEffect, useRef, useState } from "react";
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
GlobalWorkerOptions.workerSrc = worker;
export default function PdfReader({ url }: { url: string }) {
  const key = "synapse.pdf." + url;
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let current = true;
    const task = getDocument({ url });
    task.onPassword = () => {
      if (current) setError(true);
    };
    task.promise
      .then((pdf) => {
        if (!current) return;
        const saved = Number(localStorage.getItem(key));
        setPage(
          Number.isInteger(saved) && saved > 0 && saved <= pdf.numPages
            ? saved
            : 1,
        );
        setDoc(pdf);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
      void task.destroy();
    };
  }, [url, key]);
  useEffect(() => {
    if (!doc) return;
    let current = true,
      cancel = () => {};
    doc
      .getPage(page)
      .then(async (p) => {
        const el = canvas.current;
        if (!el || !current) return;
        const base = p.getViewport({ scale: 1 });
        const width = Math.min(1600, el.parentElement!.clientWidth) * zoom;
        const scale = Math.min(
          (width * devicePixelRatio) / base.width,
          Math.sqrt(12000000 / (base.width * base.height)),
        );
        const viewport = p.getViewport({ scale });
        el.width = viewport.width;
        el.height = viewport.height;
        el.style.width = width + "px";
        const render = p.render({ canvas: el, viewport });
        cancel = () => render.cancel();
        await render.promise;
        if (current) localStorage.setItem(key, String(page));
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
      cancel();
    };
  }, [doc, page, key, zoom]);
  if (error)
    return (
      <p role="alert">
        Cannot display this PDF.{" "}
        <a href={url} download>
          Download file
        </a>
      </p>
    );
  if (!doc) return <p role="status">Opening PDF…</p>;
  return (
    <>
      <div className="view-controls">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <span>
          Page {page} of {doc.numPages}
        </span>
        <button
          disabled={page >= doc.numPages}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
        <select
          aria-label="PDF zoom"
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        >
          {[1, 1.25, 1.5, 2].map((n) => (
            <option key={n} value={n}>
              {n * 100}%
            </option>
          ))}
        </select>
      </div>
      <div style={{ overflow: "auto", maxHeight: "60vh" }}>
        <canvas ref={canvas} aria-label={"PDF page " + page} />
      </div>
    </>
  );
}
