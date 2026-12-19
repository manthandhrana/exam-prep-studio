// Extract text from a PDF in the browser (pdf.js, lazy-loaded): syllabus uploads and
// PDFs found by web research.
import { importWithRetry } from '@/lib/chunks.js';

export async function extractPdfText(file, onProgress) {
  return extractPdfBytes(new Uint8Array(await file.arrayBuffer()), onProgress);
}

export async function extractPdfBytes(bytes, onProgress, maxPages = Infinity) {
  const pdfjs = await importWithRetry(() => import('pdfjs-dist'));
  const { default: workerSrc } = await importWithRetry(() => import('pdfjs-dist/build/pdf.worker.min.mjs?url'));
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const task = pdfjs.getDocument({ data: bytes });
  const doc = await task.promise;
  const pages = [];
  const last = Math.min(doc.numPages, maxPages);
  for (let i = 1; i <= last; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    const out = [];
    for (const item of content.items) {
      line += item.str;
      if (item.hasEOL) {
        out.push(line);
        line = '';
      }
    }
    if (line) out.push(line);
    pages.push(out.join('\n'));
    onProgress?.(i, last);
  }
  const numPages = doc.numPages;
  await task.destroy().catch(() => {});
  return { text: pages.join('\n\n').trim(), pages: numPages };
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Rough check: is the extracted text usable (not a scanned / font-garbled PDF)? */
export function looksReadable(text) {
  if (!text || text.length < 80) return false;
  const letters = (text.match(/[A-Za-z\u0900-\u097F\u0A80-\u0AFF]/g) || []).length;
  return letters / text.length > 0.4;
}
