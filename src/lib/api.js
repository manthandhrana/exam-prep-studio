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
    throw new Error(`Cannot reach the app server at ${url.split('/api')[0] || 'this site'} (${e.message}). Is "npm run dev" running?`);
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

// The browser bridge normally lives on the same server. For a hosted copy of
// the app, point Settings → Bridge URL at the server running on your PC.
const bridge = (path) => `${(getSettings().bridgeUrl || '').replace(/\/+$/, '')}/api/bridge${path}`;

export const api = {
  health: () => request('/api/health', { method: 'GET' }),
  save: (id, data) => request('/api/store/save', { body: { id, data } }),
  list: (prefix = 'examprep/') => request('/api/store/list', { body: { prefix } }),
  get: (id) => request('/api/store/get', { body: { id } }),
  remove: (id) => request('/api/store/delete', { body: { id } }),

  bridgeStatus: () => request(bridge('/status'), { method: 'GET', noCloudHeader: true }),
  bridgeLaunch: (sites) => request(bridge('/launch'), { body: { sites }, noCloudHeader: true }),
  bridgeExtSetup: () => request(bridge('/ext/setup'), { body: {}, noCloudHeader: true }),
  bridgeResearch: (body) => request(bridge('/research'), { body, noCloudHeader: true }),
  bridgeRun: (body) => request(bridge('/run'), { body, noCloudHeader: true }),
  bridgeJob: (id) => request(bridge(`/job/${id}`), { method: 'GET', noCloudHeader: true }),
  bridgeCancel: (id) => request(bridge(`/job/${id}/cancel`), { body: {}, noCloudHeader: true }),
};
