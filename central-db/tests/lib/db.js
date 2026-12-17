'use strict';
/*
 * Tiện ích kết nối cho test Node (chỉ dùng với database CỤC BỘ dùng-một-lần, dữ liệu TỔNG HỢP).
 * Biến môi trường: EOS_DB_URL (mặc định postgresql://postgres:postgres@127.0.0.1:54322/eos_test — container cục bộ).
 */
const { Client } = require('pg');
const crypto = require('crypto');

const DEFAULT_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/eos_test';
const url = () => process.env.EOS_DB_URL || DEFAULT_URL;

function guardLocal(u) {
  const h = new URL(u).hostname;
  if (!['127.0.0.1', 'localhost', '::1'].includes(h) && process.env.EOS_ALLOW_NON_LOCAL !== '1') {
    throw new Error(`Từ chối chạy test trên máy chủ không cục bộ (${h}). Test chỉ dùng database dùng-một-lần.`);
  }
}

async function connect(u = url()) {
  guardLocal(u);
  const c = new Client({ connectionString: u });
  await c.connect();
  return c;
}

const uuid = () => crypto.randomUUID();

/** Tạo người dùng tổng hợp trong auth.users (vai trò quản trị của test). */
async function createUser(c, id = uuid()) {
  await c.query(`insert into auth.users (id, aud, role) values ($1, 'authenticated', 'authenticated')`, [id]);
  return id;
}

/** Chạy fn trong MỘT giao dịch với danh tính authenticated = uid (giống JWT của Supabase). Commit nếu fn thành công. */
async function asUser(c, uid, fn, { commit = true } = {}) {
  await c.query('begin');
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true),
                          set_config('role', 'authenticated', true)`,
      [uid, JSON.stringify({ sub: uid, role: 'authenticated' })]);
    const out = await fn(c);
    await c.query(commit ? 'commit' : 'rollback');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  }
}

async function asRole(c, role, fn) {
  await c.query('begin');
  try {
    await c.query(`select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true), set_config('role', $1, true)`, [role]);
    const out = await fn(c);
    await c.query('rollback');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  }
}

/** Người dùng tổng hợp sẵn sàng đồng bộ: hồ sơ, thiết bị, đồng ý đồng bộ hoạt động (+ kiến thức nếu yêu cầu). */
async function syncReadyUser(c, { knowledge = true, activity = true } = {}) {
  const uid = await createUser(c);
  const device = await asUser(c, uid, async (q) => {
    const d = (await q.query(`select eos.register_device('Máy test', '0.2.0', '1.2.0') as id`)).rows[0].id;
    if (activity) await q.query(`select eos.record_consent('remote_sync_activity', true, 'draft-0.1')`);
    if (knowledge) await q.query(`select eos.record_consent('remote_sync_knowledge', true, 'draft-0.1')`);
    return d;
  });
  return { uid, device };
}

async function pushEvents(c, uid, device, events, batchId = uuid()) {
  return asUser(c, uid, async (q) => (await q.query('select eos.ingest_event_batch($1, $2, $3::jsonb) as r', [device, batchId, JSON.stringify(events)])).rows[0].r);
}

async function pushEntities(c, uid, device, type, records, batchId = uuid()) {
  return asUser(c, uid, async (q) => (await q.query('select eos.ingest_entity_snapshots($1, $2, $3, $4::jsonb) as r',
    [device, batchId, type, JSON.stringify(records)])).rows[0].r);
}

const wrap = (arr, base = null) => arr.map((record) => (base == null ? { record } : { record, baseRevision: base }));

module.exports = { connect, url, uuid, createUser, asUser, asRole, syncReadyUser, pushEvents, pushEntities, wrap, guardLocal };
