import { getSettings } from '@/lib/settings.js';

function headers(extra = {}) {
  const s = getSettings();
  const h = { 'content-type': 'application/json', ...extra };
  if (s.accessCode) h['x-access-code'] = s.accessCode;
  if (s.cloudinaryUrl) h['x-cloudinary-url'] = s.cloudinaryUrl;
  return h;
}

async function request(url, { method = 'POST', body, extraHeaders, noCloudHeader } = {}) {
  const h = headers(extraHeaders);
  if (noCloudHeader) delete h['x-cloudinary-url'];
  let res;
  try {
    res = await fetch(url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    throw new Error(`Cannot reach the app server (${e.message}). Check your internet connection and reload the page.`);
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { error: text.slice(0, 300) || `HTTP ${res.status}` };
  }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// Server-side browser bridge (developers running the app server themselves). Users of the
// website go through the Chrome extension instead (src/lib/extension.js).
const bridge = (path) => `${(getSettings().bridgeUrl || '').replace(/\/+$/, '')}/api/bridge${path}`;

export const api = {
  health: () => request('/api/health', { method: 'GET' }),
  save: (id, data) => request('/api/store/save', { body: { id, data } }),
  list: (prefix = 'examprep/') => request('/api/store/list', { body: { prefix } }),
  get: (id) => request('/api/store/get', { body: { id } }),
  remove: (id) => request('/api/store/delete', { body: { id } }),

  // Public courses: written by the owner into the website's own storage (never a Cloudinary
  // typed into Settings), read by anyone without the access code.
  siteSave: (id, data) => request('/api/store/save', { body: { id, data }, noCloudHeader: true }),
  siteGet: (id) => request('/api/store/get', { body: { id }, noCloudHeader: true }),
  siteRemove: (id) => request('/api/store/delete', { body: { id }, noCloudHeader: true }),
  publicGet: (id) => request(`/api/public/get?id=${encodeURIComponent(id)}`, { method: 'GET', noCloudHeader: true }),

  bridgeStatus: () => request(bridge('/status'), { method: 'GET', noCloudHeader: true }),
  bridgeLaunch: (sites) => request(bridge('/launch'), { body: { sites }, noCloudHeader: true }),
  bridgeResearch: (body) => request(bridge('/research'), { body, noCloudHeader: true }),
  bridgeRun: (body) => request(bridge('/run'), { body, noCloudHeader: true }),
  bridgeJob: (id) => request(bridge(`/job/${id}`), { method: 'GET', noCloudHeader: true }),
  bridgeCancel: (id) => request(bridge(`/job/${id}/cancel`), { body: {}, noCloudHeader: true }),
};
