/*
 * RatnaOS Backend — Input validation & prototype pollution prevention
 * -------------------------------------------------------------------
 * Sanitizes all incoming request data (body, query, params) to strip dangerous
 * prototype-pollution keys (__proto__, constructor, prototype) before route
 * handlers see them. Also enforces JSON content-type for state-changing
 * endpoints that expect a body.
 */

// Keys that can be used to pollute Object.prototype via deep merge/assignment.
const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strip prototype-pollution keys from an object/array.
 * Returns a sanitized copy; does not mutate the input.
 */
export function sanitizeInput(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeInput);
  }
  if (value !== null && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (PROTOTYPE_POLLUTION_KEYS.has(key)) continue;
      out[key] = sanitizeInput(val);
    }
    return out;
  }
  return value;
}

/**
 * Middleware: strip prototype-pollution keys from req.body, req.query and
 * req.params so route handlers cannot accidentally pollute Object.prototype.
 */
export function preventPrototypePollution(req, res, next) {
  if (req.body) req.body = sanitizeInput(req.body);
  if (req.query) req.query = sanitizeInput(req.query);
  if (req.params) req.params = sanitizeInput(req.params);
  next();
}

/** Allowed content types for endpoints that accept a request body. */
const BODY_CONTENT_TYPES = new Set([
  'application/json',
]);

/**
 * Middleware: require application/json content-type for state-changing
 * endpoints that include a body. Safe methods and endpoints without a body are
 * unaffected; the check only applies when Content-Type is present and the
 * method is state-changing.
 */
export function requireJsonBody(req, res, next) {
  const method = req.method;
  const isStateChanging = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(method);
  if (!isStateChanging) return next();

  const contentType = req.headers['content-type'] || '';
  const hasBody = req.headers['content-length'] && Number(req.headers['content-length']) > 0;
  if (!hasBody) return next();

  const primaryType = contentType.split(';')[0].trim().toLowerCase();
  if (!BODY_CONTENT_TYPES.has(primaryType)) {
    return res.status(415).json({
      error: 'Unsupported Media Type',
      message: 'Content-Type must be application/json',
    });
  }
  next();
}

export { PROTOTYPE_POLLUTION_KEYS };
