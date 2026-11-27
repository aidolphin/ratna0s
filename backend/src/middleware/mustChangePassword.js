/*
 * RatnaOS Backend — must_change_password enforcement middleware
 * ------------------------------------------------------------
 * Forces users with must_change_password = true to reset their password
 * before accessing any state-changing endpoint. Read-only (GET) endpoints
 * remain accessible so the user can still view their data.
 *
 * Endpoints that are always allowed (no enforcement):
 *   - /api/auth/password/reset   (password change endpoint)
 *   - /api/auth/logout
 *   - /api/auth/token/refresh
 *   - /api/auth/authenticate-token
 *
 * Usage:
 *   router.use(authenticate(), requirePasswordChange());
 */
const ALLOWED_PATHS = new Set([
  '/api/auth/password/reset',
  '/api/auth/logout',
  '/api/auth/token/refresh',
  '/api/auth/authenticate-token',
]);

export function requirePasswordChange() {
  return (req, res, next) => {
    // Read-only requests always pass
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }

    // Auth endpoints that manage the password change are always allowed
    if (ALLOWED_PATHS.has(req.path)) {
      return next();
    }

    const user = req.user;
    if (!user) {
      return next();
    }

    if (user.must_change_password) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Password change required. Please reset your password before continuing.',
        code: 'MUST_CHANGE_PASSWORD',
      });
    }

    next();
  };
}
