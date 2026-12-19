// Minimal Cloudinary client (no SDK): signed raw uploads of JSON documents,
// listing via the Admin API, and deletes. Credentials come from a
// CLOUDINARY_URL of the form cloudinary://API_KEY:API_SECRET@CLOUD_NAME
import crypto from 'node:crypto';

export function parseCloudinaryUrl(url) {
  if (!url) return null;
  const m = String(url).trim().match(/^cloudinary:\/\/([^:]+):([^@]+)@([^/?#]+)/);
  if (!m) return null;
  return { apiKey: decodeURIComponent(m[1]), apiSecret: decodeURIComponent(m[2]), cloudName: m[3] };
}

function sign(params, secret) {
  const str = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(str + secret).digest('hex');
}

async function readJSON(res) {
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(`Cloudinary ${res.status}: ${data?.error?.message || text.slice(0, 300)}`);
    err.status = res.status === 401 ? 401 : 502;
    throw err;
  }
  return data;
}

export async function uploadJSON(creds, publicId, payload) {
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: publicId, overwrite: 'true', invalidate: 'true', timestamp };
  const form = new FormData();
  const json = JSON.stringify(payload);
  form.append('file', new Blob([json], { type: 'application/json' }), publicId.split('/').pop());
  for (const [k, v] of Object.entries(params)) form.append(k, String(v));
  form.append('api_key', creds.apiKey);
  form.append('signature', sign(params, creds.apiSecret));
  const res = await fetch(`https://api.cloudinary.com/v1_1/${creds.cloudName}/raw/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  const data = await readJSON(res);
  return { url: data.secure_url, publicId: data.public_id, version: data.version, bytes: data.bytes };
}

export async function listRaw(creds, prefix) {
  const auth = 'Basic ' + Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString('base64');
  const out = [];
  let cursor;
  do {
    const qs = new URLSearchParams({ prefix, max_results: '500', type: 'upload' });
    if (cursor) qs.set('next_cursor', cursor);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${creds.cloudName}/resources/raw?${qs}`, {
      headers: { authorization: auth },
      signal: AbortSignal.timeout(30_000),
    });
    const data = await readJSON(res);
    for (const r of data.resources || []) {
      // version = Unix time of the latest upload (overwrites included).
      out.push({ publicId: r.public_id, url: r.secure_url, bytes: r.bytes, createdAt: r.created_at, version: r.version });
    }
    cursor = data.next_cursor;
  } while (cursor && out.length < 5000);
  return out;
}

export async function destroyRaw(creds, publicId) {
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: publicId, invalidate: 'true', timestamp };
  const body = new URLSearchParams({ ...params, api_key: creds.apiKey, signature: sign(params, creds.apiSecret) });
  const res = await fetch(`https://api.cloudinary.com/v1_1/${creds.cloudName}/raw/destroy`, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(30_000),
  });
  return readJSON(res);
}
