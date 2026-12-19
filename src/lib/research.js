// Google-dork research in the user's own Chrome (extension): searches, reads the best pages,
// downloads the PDFs found and reads them here, then bundles everything into one
// source-material text for the AI. The same result shape as the server's research job.
import { extResearch, extFetchPdf } from '@/lib/extension.js';
import { extractPdfBytes } from '@/lib/pdf.js';

const MAX_PDFS = 5;

/** All pages read → one text block, capped per page and overall. */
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

function fromBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

const fileName = (url) => {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() || url);
  } catch {
    return url;
  }
};

/**
 * @param {{queries:string[], perQuery:number, maxPages:number}} opts
 * @param {(job)=>void} onJob  progress: { state, step, results }
 * @returns {Promise<{ text, chars, pages:[{url,title,chars,pdf}], results }>}
 */
export async function researchInExtension(opts, { onJob, signal } = {}) {
  const body = await extResearch(opts, {
    signal,
    onUpdate: (p) => onJob?.({ state: 'running', step: p.step, results: p.results }),
  });
  const pages = (body.pages || []).filter((p) => p?.text);
  const pdfs = (body.pdfs || []).slice(0, MAX_PDFS);
  for (const [i, url] of pdfs.entries()) {
    if (signal?.aborted) throw new Error('Cancelled.');
    onJob?.({ state: 'running', step: `Reading PDF ${i + 1}/${pdfs.length}: ${fileName(url).slice(0, 60)}` });
    try {
      const { base64 } = await extFetchPdf(url);
      const { text } = await extractPdfBytes(fromBase64(base64), null, 40);
      if (text.length > 300) pages.push({ url, title: fileName(url), text, pdf: true });
    } catch {
      /* unreadable / scanned / blocked PDF — skip */
    }
  }
  if (!pages.length) throw new Error('No readable pages were found. Try other search queries.');
  const text = bundlePages(pages);
  return {
    text,
    chars: text.length,
    results: body.results || [],
    pages: pages.map((p) => ({ url: p.url, title: p.title, chars: p.text.length, pdf: Boolean(p.pdf) })),
  };
}
