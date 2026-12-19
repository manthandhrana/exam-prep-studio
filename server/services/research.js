// Web research helpers: read PDFs found by Google-dork searches and bundle everything
// that was read into one "source material" text for the AI prompts.
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$)/i;

/** Download a public PDF (≤ 20 MB) and return its text (first 40 pages). */
export async function pdfText(url, { maxPages = 40, timeoutMs = 25_000 } = {}) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || PRIVATE_HOST.test(u.hostname)) throw new Error('Not a public URL.');
  const res = await fetch(u, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ExamPrepStudio/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > 20 * 1024 * 1024) throw new Error('PDF too large.');
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > 20 * 1024 * 1024) throw new Error('PDF too large.');
  if (String.fromCharCode(...buf.slice(0, 5)) !== '%PDF-') throw new Error('Not a PDF.');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: buf, useSystemFonts: true, disableFontFace: true, isEvalSupported: false });
  const doc = await task.promise;
  let text = '';
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let line = '';
    for (const it of tc.items) {
      line += it.str;
      if (it.hasEOL) {
        text += line + '\n';
        line = '';
      } else line += ' ';
    }
    text += line + '\n\n';
  }
  await task.destroy();
  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

/** All pages read → one text block, longest-first per page, capped overall. */
export function bundlePages(pages, { perPage = 7000, total = 32_000 } = {}) {
  let out = '';
  for (const p of pages) {
    const block = `### ${p.title || p.url}\nSource: ${p.url}\n${p.text.slice(0, perPage)}\n\n`;
    if (out.length + block.length > total) {
      out += block.slice(0, Math.max(0, total - out.length));
      break;
    }
    out += block;
  }
  return out.trim();
}
