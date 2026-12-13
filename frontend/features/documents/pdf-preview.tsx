"use client";

import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/workspace";

GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

export default function PdfPreview({ source, page, onPage, box }: {
  source: string;
  page: number;
  onPage: (page: number) => void;
  box: [number, number, number, number] | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [rendered, setRendered] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const task = getDocument({ url: source, useSystemFonts: true });
    void task.promise.then(document => { if (active) setPdf(document); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; void task.destroy().catch(() => {}); };
  }, [source]);

  useEffect(() => {
    const target = canvas.current;
    if (!pdf || !target) return;
    let active = true;
    let task: RenderTask | undefined;
    async function render(document: PDFDocumentProxy, element: HTMLCanvasElement) {
      try {
        const current = await document.getPage(page);
        if (!active) return;
        const viewport = current.getViewport({ scale: 1.5 });
        element.width = viewport.width;
        element.height = viewport.height;
        task = current.render({ canvas: element, viewport });
        await task.promise;
        if (active) setRendered(page);
      } catch {
        if (active) setFailed(true);
      }
    }
    void render(pdf, target);
    return () => { active = false; task?.cancel(); };
  }, [pdf, page]);

  if (failed) {
    return (
      <Alert>
        <AlertTitle>The preview is unavailable.</AlertTitle>
        <AlertDescription>Use Open original to view the PDF.</AlertDescription>
      </Alert>
    );
  }

  return (
    <>
      {!pdf && <Loading>Loading PDF preview…</Loading>}
      {pdf && (
        <div className="flex flex-wrap items-center justify-between gap-2" role="group" aria-label="PDF pages">
          <Button type="button" variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
          <span className="text-sm">Page {page} of {pdf.numPages}</span>
          <Button type="button" variant="secondary" size="sm" disabled={page >= pdf.numPages} onClick={() => onPage(page + 1)}>Next</Button>
        </div>
      )}
      <div className="pdf-sheet" hidden={!pdf} aria-busy={rendered !== page}>
        <canvas ref={canvas} aria-label={`Preview of PDF page ${page}`} role="img" />
        {box && rendered === page && (
          <span
            className="pdf-highlight"
            aria-label="Evidence highlighted on this page"
            role="img"
            style={{
              left: `${box[0] * 100}%`,
              top: `${box[1] * 100}%`,
              width: `${(box[2] - box[0]) * 100}%`,
              height: `${(box[3] - box[1]) * 100}%`,
            }}
          />
        )}
      </div>
    </>
  );
}
