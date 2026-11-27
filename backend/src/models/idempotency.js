import { BaseModel, query } from './base.js';

export const IdempotencyModel = {
  ...BaseModel('idempotency_keys'),

  async findByKey(key, client = null) {
    const exec = client ? (text, params) => client.query(text, params) : query;
    const { rows } = await exec(`SELECT * FROM idempotency_keys WHERE id = $1 LIMIT 1`, [key]);
    return rows[0] || null;
  },

  /**
   * Atomically claim an idempotency key.
   *
   * Uses INSERT ... ON CONFLICT DO NOTHING RETURNING so the caller can
   * distinguish "we won the claim" (row returned) from "key already existed"
   * (null returned). When a `client` is supplied (inside a PostgreSQL
   * transaction), the claim participates in that transaction so a rollback
   * also rolls back the claim — preventing orphaned 'processing' rows.
   *
   * @param {string} key - Idempotency key
   * @param {string} shopId - Shop ID
   * @param {string} requestHash - SHA-256 of the request body
   * @param {object|null} client - Optional pg transaction client
   * @returns {object|null} The inserted row if we claimed it, null if it already existed
   */
  async createProcessing(key, shopId, requestHash, client = null) {
    const id = key;
    const exec = client
      ? (text, params) => client.query(text, params)
      : query;
    // Take a transaction-scoped advisory lock on the idempotency key so that
    // concurrent requests for the same key are serialized at the database
    // level. The lock is automatically released on COMMIT or ROLLBACK.
    await exec(`SELECT pg_advisory_xact_lock(hashtext($1))`, [id]);
    const { rows } = await exec(
      `INSERT INTO idempotency_keys (id, shop_id, request_hash, status, created_at)
       VALUES ($1, $2, $3, 'processing', now())
       ON CONFLICT (id) DO NOTHING
       RETURNING id, shop_id, request_hash, status, created_at`,
      [id, shopId, requestHash]
    );
    return rows[0] || null;
  },

  /**
   * Mark an idempotency key as complete with the cached response body.
   * Client-aware variant for use inside transactions.
   */
  async markCompleteWithClient(client, key, responseBody) {
    await client.query(
      `UPDATE idempotency_keys SET status = 'complete', response_body = $1, completed_at = now() WHERE id = $2`,
      [JSON.stringify(responseBody), key]
    );
  },

  /**
   * Mark an idempotency key as failed.
   * Client-aware variant for use inside transactions.
   */
  async markFailedWithClient(client, key) {
    await client.query(
      `UPDATE idempotency_keys SET status = 'failed', completed_at = now() WHERE id = $1`,
      [key]
    );
  },

  async markComplete(key, responseBody) {
    await query(
      `UPDATE idempotency_keys SET status = 'complete', response_body = $1, completed_at = now() WHERE id = $2`,
      [JSON.stringify(responseBody), key]
    );
    return this.findByKey(key);
  },

  async markFailed(key) {
    await query(
      `UPDATE idempotency_keys SET status = 'failed', completed_at = now() WHERE id = $1`,
      [key]
    );
  },
};

export default IdempotencyModel;
