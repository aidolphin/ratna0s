/*
 * RatnaOS Backend — Secrets validation
 * ------------------------------------
 * Central, fail-fast validation of all environment-backed secrets used by the
 * backend. No secret has a fallback default value; the server refuses to start
 * when a required secret is missing or too weak.
 *
 * Imported by src/index.js before any routes are mounted so a misconfigured
 * environment can never serve requests with weak or default secrets.
 */

const WEAK_SECRETS = new Set([
  'change-me-in-production',
  'change-me',
  'secret',
  'jwt-secret',
  'my-secret',
  'ratnaos-secret',
  'development',
  'production',
  'test',
]);

/** Minimum acceptable length for the JWT signing secret. */
export const JWT_SECRET_MIN_LENGTH = 32;

/**
 * Validate the JWT_SECRET environment variable.
 * Throws when missing, too short, or a known weak value.
 * Returns the validated secret string.
 */
export function loadJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.trim().length === 0) {
    throw new Error(
      'JWT_SECRET is not configured. Set a strong random secret (>= 32 chars) in the environment before starting the backend.'
    );
  }

  const trimmed = secret.trim();
  if (WEAK_SECRETS.has(trimmed.toLowerCase())) {
    throw new Error(
      'JWT_SECRET is a known weak/default value. Set a strong random secret in the environment.'
    );
  }

  if (trimmed.length < JWT_SECRET_MIN_LENGTH) {
    throw new Error(
      `JWT_SECRET is too weak: must be at least ${JWT_SECRET_MIN_LENGTH} characters (current: ${trimmed.length}). Set a strong random secret in the environment.`
    );
  }

  return secret;
}

/**
 * Validate CORS_ORIGIN. Rejects wildcard '*' and missing values.
 * Returns an array of approved origins (comma-split, trimmed).
 */
export function loadCorsOrigins() {
  const raw = process.env.CORS_ORIGIN;
  if (!raw || raw.trim().length === 0) {
    throw new Error(
      'CORS_ORIGIN is not configured. Set a comma-separated list of approved production domains before starting the backend.'
    );
  }

  const origins = raw.split(',').map((o) => o.trim()).filter(Boolean);

  if (origins.includes('*') || origins.includes('null')) {
    throw new Error(
      'CORS_ORIGIN must not be wildcard (*) or null. List explicit approved origins.'
    );
  }

  for (const origin of origins) {
    try {
      new URL(origin);
    } catch (_) {
      throw new Error(`CORS_ORIGIN contains an invalid URL: ${origin}`);
    }
  }

  return origins;
}

/**
 * Validate all required secrets at startup. Throws on the first problem so
 * the process never binds a port with insecure configuration.
 */
export function validateSecrets() {
  loadJwtSecret();
  loadCorsOrigins();
}
