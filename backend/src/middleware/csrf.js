/*
 * RatnaOS Backend — CSRF protection middleware
 * --------------------------------------------
 * Validates the same-site double-submit CSRF token on state-changing requests
 * (POST/PUT/DELETE/PATCH) that carry a session cookie. Safe methods (GET/HEAD/OPTIONS)
 * are exempt. The CSRF token is issued at login and stored in the
 * `ratnaos_csrf` cookie; clients echo it in the `X-CSRF-Token` header.
 */

import { getCsrfToken } from './cookies.js';

// HTTP methods that mutate state and therefore require CSRF validation when a
// session cookie is present.
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);

// Bootstrap endpoints that cannot carry a valid CSRF token yet because they are
// what issue/refresh the session in the first place. Exempting these avoids a
// chicken-and-egg block at login while every other state-changing request
// remains protected. Paths are stored WITHOUT the /api mount prefix, matching
// req.path as seen by this middleware (mounted at app.use('/api', ...)).
const CSRF_EXEMPT_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/token/refresh',
  '/auth/logout',
  '/auth/password/reset',
  '/public/onboard',
]);

/** Read a single cookie value by name from the Cookie header. */
function getCookieByName(req, name) {
  const cookies = (req.headers.cookie || '').split(';').map((c) => c.trim());
  for (const cookie of cookies) {
    const eq = cookie.indexOf('=');
    if (eq === -1) continue;
    if (cookie.slice(0, eq) === name) {
      return cookie.slice(eq + 1);
    }
  }
  return null;
}

/** Timing-safe comparison of two strings. Returns false if lengths differ. */
function timingSafeEqual(a, b) {
  if (a == null || b == null || a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/**
 * CSRF validation middleware.
 *
 * - Skips validation entirely when no session/CSRF cookie is present (e.g. public
 *   endpoints or bearer-token-only clients).
 * - Skips safe methods (GET/HEAD/OPTIONS).
 * - Requires the X-CSRF-Token header to match the ratnaos_csrf cookie using a
 *   timing-safe comparison.
 * - Returns 403 with code CSRF_INVALID on mismatch/missing token.
 */
export function csrfProtection(req, res, next) {
  const method = req.method;

  // Safe methods do not mutate state.
  if (!STATE_CHANGING_METHODS.has(method)) {
    return next();
  }

  // Bootstrap auth endpoints are exempt (they establish/refresh the session).
  // Normalize req.path (strip a possible /api prefix) before matching.
  const path = req.path.replace(/^\/api/, '');
  if (CSRF_EXEMPT_PATHS.has(path)) {
    return next();
  }

  // Only enforce CSRF when a session cookie is present, or when an
  // X-Requested-With header indicates a programmatic (AJAX/fetch) client.
  // Bearer-token clients that set this header are also subject to CSRF,
  // since the token may be stored alongside cookies in the browser.
  const cookieHeader = req.headers.cookie || '';
  const hasSessionCookie = cookieHeader.includes('ratnaos_access')
    || cookieHeader.includes('ratnaos_sid');
  const isProgrammaticClient = req.headers['x-requested-with'] === 'XMLHttpRequest';

  if (!hasSessionCookie && !isProgrammaticClient) {
    return next();
  }

  const headerToken = req.headers['x-csrf-token'];
  const cookieToken = getCookieByName(req, 'ratnaos_csrf');

  if (!headerToken || !cookieToken) {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'CSRF token required for state-changing requests',
      code: 'CSRF_INVALID',
    });
  }

  if (!timingSafeEqual(headerToken, cookieToken)) {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Invalid CSRF token',
      code: 'CSRF_INVALID',
    });
  }

  next();
}

export { STATE_CHANGING_METHODS, timingSafeEqual };
