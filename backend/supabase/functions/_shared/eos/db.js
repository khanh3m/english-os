// Một giao dịch / request, danh tính đặt bằng SET LOCAL ROLE + set_config(..., true): tự hết hiệu lực khi giao dịch kết thúc,
// nên kết nối trả về pool không mang danh tính của người dùng trước (có test isolation.test.js).
import pg from 'pg';

export function createDb({ connectionString, max = 3, statementTimeoutMs = 15000, connectionTimeoutMillis = 5000, idleTimeoutMillis = 10000 } = {}) {
  if (!connectionString) throw new Error('db: thiếu connectionString (EOS_DB_URL)');
  const pool = new pg.Pool({ connectionString, max, connectionTimeoutMillis, idleTimeoutMillis, application_name: 'eos-api' });
  // Lỗi của kết nối rảnh trong pool không được làm sập tiến trình.
  pool.on('error', () => {});

  async function withUser(claims, fn, { timeoutMs = statementTimeoutMs } = {}) {
    if (!claims?.sub) throw new Error('db: thiếu claims');
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query('begin');
      await client.query('set local role authenticated');
      await client.query(
        `select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true),
                set_config('request.jwt.claim.role', 'authenticated', true),
                set_config('statement_timeout', $3, true), set_config('idle_in_transaction_session_timeout', $4, true)`,
        [JSON.stringify(claims), claims.sub, String(Math.max(1000, timeoutMs | 0)), String(Math.max(2000, (timeoutMs | 0) + 5000))],
      );
      const out = await fn((text, params) => client.query(text, params));
      await client.query('commit');
      return out; // chỉ trả về SAU commit (ack sau commit)
    } catch (e) {
      try { await client.query('rollback'); } catch { broken = true; }
      throw e;
    } finally {
      client.release(broken ? true : undefined);
    }
  }

  async function ping() {
    const c = await pool.connect();
    try { await c.query('select 1'); } finally { c.release(); }
  }

  return { withUser, ping, end: () => pool.end(), pool };
}
