import { randomUUID } from 'crypto';
import { query } from '../config/db.js';

export function generateId() {
  return randomUUID();
}

function toSnake(obj){
  if(Array.isArray(obj)) return obj.map(toSnake);
  if(obj===null||typeof obj!=='object'||obj instanceof Date) return obj;
  const out={};
  for(const [k,v] of Object.entries(obj)){
    const sk = String(k).replace(/[A-Z]/g, m=>'_'+m.toLowerCase());
    out[sk]=toSnake(v);
  }
  return out;
}

function toCamel(obj){
  if(Array.isArray(obj)) return obj.map(toCamel);
  if(obj===null||typeof obj!=='object'||obj instanceof Date) return obj;
  const out={};
  for(const [k,v] of Object.entries(obj)){
    const ck = String(k).replace(/_([a-z])/g,(m,c)=>c.toUpperCase());
    out[ck]=toCamel(v);
  }
  return out;
}

function toCamelRows(rows){return rows.map(toCamel);}

export { toSnake, toCamel, toCamelRows };

function cols(obj) {
  return Object.keys(obj);
}

function vals(obj) {
  return Object.values(obj);
}

function setClause(obj) {
  const keys = Object.keys(obj);
  return keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
}

export const BaseModel = (tableName) => {
  const idCol = 'id';

  async function findById(id, shopId) {
    if (shopId) {
      const { rows } = await query(`SELECT * FROM ${tableName} WHERE ${idCol} = $1 AND shop_id = $2`, [id, shopId]);
      return toCamel(rows[0]) || null;
    }
    const { rows } = await query(`SELECT * FROM ${tableName} WHERE ${idCol} = $1`, [id]);
    return toCamel(rows[0]) || null;
  }

  async function findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', where = '', whereParams = [] } = {}) {
    const whereSql = where ? `AND ${where}` : '';
    const params = [shopId, ...whereParams];
    const { rows } = await query(
      `SELECT * FROM ${tableName} WHERE shop_id = $1 ${whereSql} ORDER BY ${order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  }

  async function countByShop(shopId, { where = '', whereParams = [] } = {}) {
    const whereSql = where ? `AND ${where}` : '';
    const { rows } = await query(
      `SELECT COUNT(*)::int AS cnt FROM ${tableName} WHERE shop_id = $1 ${whereSql}`,
      [shopId, ...whereParams]
    );
    return rows[0].cnt;
  }

  async function create(data) {
    const id = data.id || generateId();
    const fields = { id, ...data, created_at: data.created_at || new Date().toISOString(), updated_at: new Date().toISOString() };
    delete fields.serverId;
    const snake = toSnake(fields);
    const keys = cols(snake);
    const params = vals(snake).map(prepareParam);
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
    await query(`INSERT INTO ${tableName} (${keys.join(', ')}) VALUES (${placeholders})`, params);
    return findById(id);
  }

  async function update(id, data, shopId) {
    const fields = { ...data, updated_at: new Date().toISOString() };
    delete fields.serverId;
    delete fields.shop_id; // Never allow changing shop_id via update
    const snake = toSnake(fields);
    const keys = cols(snake);
    const params = vals(snake).map(prepareParam);
    if (shopId) {
      params.push(shopId);
      await query(
        `UPDATE ${tableName} SET ${setClause(snake)} WHERE ${idCol} = $${params.length - 1} AND shop_id = $${params.length}`,
        params
      );
    } else {
      params.push(id);
      await query(
        `UPDATE ${tableName} SET ${setClause(snake)} WHERE ${idCol} = $${params.length}`,
        params
      );
    }
    return findById(id, shopId);
  }

  function prepareParam(v){
    if(v !== null && typeof v === 'object') return JSON.stringify(v);
    return v;
  }

  async function del(id, shopId) {
    if (shopId) {
      await query(`DELETE FROM ${tableName} WHERE ${idCol} = $1 AND shop_id = $2`, [id, shopId]);
    } else {
      await query(`DELETE FROM ${tableName} WHERE ${idCol} = $1`, [id]);
    }
    return { success: true };
  }

  async function findOne(where, whereParams = []) {
    const { rows } = await query(`SELECT * FROM ${tableName} WHERE ${where} LIMIT 1`, whereParams);
    return toCamel(rows[0]) || null;
  }

  async function findAll({ limit = 100, offset = 0, order = 'created_at DESC', where = '', whereParams = [] } = {}) {
    const whereSql = where ? `WHERE ${where}` : '';
    const { rows } = await query(
      `SELECT * FROM ${tableName} ${whereSql} ORDER BY ${order} LIMIT $${whereParams.length + 1} OFFSET $${whereParams.length + 2}`,
      [...whereParams, limit, offset]
    );
    return toCamelRows(rows);
  }

  return {
    findById,
    findByShop,
    countByShop,
    create,
    update,
    delete: del,
    findOne,
    findAll,
  };
};

export { query };
