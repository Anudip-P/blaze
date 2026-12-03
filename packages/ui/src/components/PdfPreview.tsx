'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  ChevronDown,
  ChevronUp,
  Maximize2,
  PanelLeft,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
}

export interface PdfPreviewProps {
  url: string;
  fileName: string;
}

export function PdfPreview({ url, fileName }: PdfPreviewProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState(1.15);
  const [rotation, setRotation] = useState(0);
  const [showSidebar, setShowSidebar] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;
    setLoading(true);
    setError(null);
    setCurrentPage(1);
    setPageInput('1');

    const task = pdfjsLib.getDocument({ url });
    task.promise
      .then((doc) => {
        if (cancelled) {
          void doc.cleanup();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load PDF');
        setLoading(false);
      });

    return () => {
      cancelled = true;
      void task.destroy();
      if (loadedDoc) void loadedDoc.cleanup();
    };
  }, [url]);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    const root = viewportRef.current;
    if (!root || numPages === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestPage = currentPage;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const p = Number((entry.target as HTMLElement).dataset.page);
            if (p) {
              bestRatio = entry.intersectionRatio;
              bestPage = p;
            }
          }
        }
        if (bestRatio > 0) setCurrentPage(bestPage);
      },
      { root, threshold: [0.25, 0.5, 0.75] }
    );

    for (let i = 1; i <= numPages; i++) {
      const el = pageRefs.current[i];
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [numPages, scale, rotation]);

  const jumpToPage = (p: number) => {
    const clamped = Math.max(1, Math.min(numPages || 1, p));
    setCurrentPage(clamped);
    const el = pageRefs.current[clamped];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const fitWidth = async () => {
    if (!pdfDoc || !viewportRef.current) return;
    const page = await pdfDoc.getPage(currentPage);
    const vp = page.getViewport({ scale: 1, rotation });
    const avail = Math.max(200, viewportRef.current.clientWidth - 64);
    setScale(Number(Math.min(3, Math.max(0.4, avail / vp.width)).toFixed(2)));
  };

  return (
    <div
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--blaze-bg)',
        color: 'var(--blaze-text)',
        fontFamily: 'var(--blaze-font-ui)',
      }}
    >
      {/* VS Code-style PDF Toolbar */}
      <div
        style={{
          height: 40,
          padding: '0 12px',
          borderBottom: '1px solid var(--blaze-border)',
          background: 'var(--blaze-panel)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <button
            type="button"
            title="Toggle Page Thumbnails"
            onClick={() => setShowSidebar((v) => !v)}
            style={{
              ...toolBtnStyle,
              background: showSidebar ? 'var(--blaze-selection)' : 'transparent',
              color: showSidebar ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
            }}
          >
            <PanelLeft size={14} />
          </button>
          <span
            style={{
              fontSize: 12,
              fontWeight: 500,
              color: 'var(--blaze-text)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {fileName}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            title="Previous Page"
            disabled={currentPage <= 1}
            onClick={() => jumpToPage(currentPage - 1)}
            style={{ ...toolBtnStyle, opacity: currentPage <= 1 ? 0.4 : 1 }}
          >
            <ChevronUp size={14} />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseInt(pageInput, 10);
              if (!Number.isNaN(parsed)) jumpToPage(parsed);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <input
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              style={{
                width: 34,
                height: 24,
                textAlign: 'center',
                borderRadius: 4,
                border: '1px solid var(--blaze-border)',
                background: 'var(--blaze-bg)',
                color: 'var(--blaze-text)',
                fontSize: 11.5,
                outline: 'none',
              }}
            />
            <span style={{ fontSize: 11.5, color: 'var(--blaze-text-muted)' }}>/ {numPages || '-'}</span>
          </form>

          <button
            type="button"
            title="Next Page"
            disabled={currentPage >= numPages}
            onClick={() => jumpToPage(currentPage + 1)}
            style={{ ...toolBtnStyle, opacity: currentPage >= numPages ? 0.4 : 1 }}
          >
            <ChevronDown size={14} />
          </button>

          <div style={dividerStyle} />

          <button
            type="button"
            title="Zoom Out"
            onClick={() => setScale((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))))}
            style={toolBtnStyle}
          >
            <ZoomOut size={14} />
          </button>
          <span style={{ fontSize: 11.5, color: 'var(--blaze-text-muted)', minWidth: 42, textAlign: 'center' }}>
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            title="Zoom In"
            onClick={() => setScale((s) => Math.min(3, Number((s + 0.15).toFixed(2))))}
            style={toolBtnStyle}
          >
            <ZoomIn size={14} />
          </button>
          <button type="button" title="Fit to Width" onClick={() => void fitWidth()} style={toolBtnStyle}>
            <Maximize2 size={13} />
          </button>

          <div style={dividerStyle} />

          <button
            type="button"
            title="Rotate Clockwise"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            style={toolBtnStyle}
          >
            <RotateCw size={13} />
          </button>
          <button
            type="button"
            title="Reset View"
            onClick={() => {
              setScale(1.15);
              setRotation(0);
              jumpToPage(1);
            }}
            style={toolBtnStyle}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {showSidebar && pdfDoc && (
          <aside
            style={{
              width: 156,
              borderRight: '1px solid var(--blaze-border)',
              background: 'var(--blaze-panel)',
              overflowY: 'auto',
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              flexShrink: 0,
            }}
          >
            {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <button
                key={pageNum}
                type="button"
                onClick={() => jumpToPage(pageNum)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  padding: 6,
                  borderRadius: 6,
                  border: `1px solid ${currentPage === pageNum ? 'var(--blaze-accent)' : 'transparent'}`,
                  background: currentPage === pageNum ? 'var(--blaze-selection)' : 'transparent',
                  cursor: 'pointer',
                }}
              >
                <PdfCanvasPage pdfDoc={pdfDoc} pageNumber={pageNum} scale={0.2} rotation={rotation} />
                <span style={{ fontSize: 11, color: 'var(--blaze-text-muted)' }}>{pageNum}</span>
              </button>
            ))}
          </aside>
        )}

        <div
          ref={viewportRef}
          style={{
            flex: 1,
            overflow: 'auto',
            padding: '24px 20px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
          }}
        >
          {loading && (
            <div style={{ color: 'var(--blaze-text-muted)', fontSize: 13, marginTop: 40 }}>
              Loading PDF...
            </div>
          )}
          {error && (
            <div style={{ color: '#ef4444', fontSize: 13, marginTop: 40 }}>
              {error}
            </div>
          )}
          {!loading &&
            !error &&
            pdfDoc &&
            Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <div
                key={pageNum}
                data-page={pageNum}
                ref={(el) => {
                  pageRefs.current[pageNum] = el;
                }}
                style={{
                  boxShadow: '0 10px 32px rgba(0, 0, 0, 0.32)',
                  border: '1px solid var(--blaze-border)',
                  borderRadius: 4,
                  background: '#ffffff',
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                <PdfCanvasPage pdfDoc={pdfDoc} pageNumber={pageNum} scale={scale} rotation={rotation} />
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

function PdfCanvasPage({
  pdfDoc,
  pageNumber,
  scale,
  rotation,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  rotation: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    pdfDoc
      .getPage(pageNumber)
      .then((page) => {
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale, rotation });
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport });
        return renderTask.promise;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale, rotation]);

  return <canvas ref={canvasRef} style={{ display: 'block' }} />;
}

const toolBtnStyle: React.CSSProperties = {
  width: 28,
  height: 28,
  borderRadius: 5,
  border: 'none',
  background: 'transparent',
  color: 'var(--blaze-text-muted)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const dividerStyle: React.CSSProperties = {
  width: 1,
  height: 16,
  background: 'var(--blaze-border)',
  margin: '0 4px',
};
