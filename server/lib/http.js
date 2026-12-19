// Small HTTP helpers shared by the routes.

export function fail(res, status, message) {
  res.status(status).json({ error: message });
}

export const accessCode = () => process.env.APP_ACCESS_CODE || '';

// Server-side secrets (env API keys, server storage, the browser bridge) are only
// usable by someone who knows the access code, when one is set.
export function serverSecretsAllowed(req) {
  const code = accessCode();
  return !code || req.get('x-access-code') === code;
}

export function requireAccess(req, res, next) {
  if (serverSecretsAllowed(req)) return next();
  fail(res, 401, 'Access code required. Enter it in Settings.');
}

// Wrap an async handler: JSON result or { error } with the right status.
export const asyncJson = (fn) => async (req, res) => {
  try {
    const out = await fn(req, res);
    if (!res.headersSent) res.json(out);
  } catch (e) {
    fail(res, e.status || 502, e.message);
  }
};

export const httpError = (status, message) => Object.assign(new Error(message), { status });
