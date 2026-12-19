// Extract text from a syllabus PDF in the browser (pdf.js, lazy-loaded).
export async function extractPdfText(file, onProgress) {
  const pdfjs = await import('pdfjs-dist');
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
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
    onProgress?.(i, doc.numPages);
  }
  return { text: pages.join('\n\n').trim(), pages: doc.numPages };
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
