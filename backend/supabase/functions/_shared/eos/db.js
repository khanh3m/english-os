// Một giao dịch / request, danh tính đặt bằng SET LOCAL ROLE + set_config(..., true): tự hết hiệu lực khi giao dịch kết thúc,
// nên kết nối trả về pool không mang danh tính của người dùng trước (có test isolation.test.js).
import pg from 'pg';

// Tham số TLS trong URL bị pg ưu tiên hơn tuỳ chọn `ssl` truyền riêng (đã kiểm: sslmode=require trong URL làm mất CA ghim),
// nên khi ghim CA phải bỏ chúng khỏi URL.
const URL_SSL_PARAMS = ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat', 'ssl'];

/** Chuẩn hoá PEM từ secret: chấp nhận xuống dòng thật hoặc chuỗi "\n" (secret một dòng). */
export function normalizePem(pem) {
  const s = String(pem || '').replace(/\\n/g, '\n').replace(/\r\n?/g, '\n').trim();
  if (!/^-----BEGIN CERTIFICATE-----\n[\s\S]+\n-----END CERTIFICATE-----$/.test(s)) throw new Error('db: EOS_DB_CA_CERT không phải chứng chỉ PEM');
  return s + '\n';
}

/**
 * Cấu hình kết nối. Có `caCert` → TLS bắt buộc + xác minh chứng chỉ máy chủ VÀ tên máy theo CA ghim (tương đương verify-full),
 * bỏ mọi tham số TLS trong URL. Không có `caCert` → giữ nguyên ngữ nghĩa của pg cho URL (sslmode=require của pg 8 = xác minh bằng
 * kho CA hệ thống; pooler Supabase dùng CA riêng nên sẽ bị từ chối — xem SUPABASE_SETUP_GUIDE §4).
 */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

// Tham số query đổi ĐÍCH kết nối: pg-connection-string gán mọi tham số query vào cấu hình → ?host=… ghi đè tên máy trong URL.
const URL_TARGET_PARAMS = ['host', 'hostaddr', 'port'];
const lower = (k) => k.toLowerCase();

export function connectionConfig(connectionString, caCert) {
  const u = new URL(connectionString);
  const entries = [...u.searchParams.entries()];
  // WP1.2 (phát hiện khi rà IDA-06-001): ?host=máy-từ-xa trên URL 127.0.0.1 vượt kiểm tra loopback rồi kết nối KHÔNG TLS.
  if (entries.some(([k]) => URL_TARGET_PARAMS.includes(lower(k)))) {
    throw new Error('db: EOS_DB_URL không được chứa host/hostaddr/port trong query — đặt máy chủ ở phần tên máy của URL');
  }
  if (!caCert) {
    // Fail-closed: tới máy chủ KHÔNG phải loopback mà không có CA ghim thì chỉ chấp nhận ĐÚNG MỘT sslmode=verify-full (CA công khai).
    // IDA-06-001: URLSearchParams.get lấy giá trị ĐẦU, pg lấy giá trị CUỐI → ?sslmode=verify-full&sslmode=disable từng qua kiểm tra
    // mà kết nối không mã hoá. Nay xét mọi khoá không phân biệt hoa thường; trùng / xung đột / ssl / uselibpqcompat → từ chối.
    if (!LOOPBACK.has(u.hostname)) {
      const ssl = entries.filter(([k]) => URL_SSL_PARAMS.includes(lower(k)));
      const ok = ssl.length === 1 && ssl[0][0] === 'sslmode' && ssl[0][1] === 'verify-full';
      if (!ok) {
        throw new Error('db: kết nối tới máy chủ từ xa cần TLS có xác minh — đặt secret EOS_DB_CA_CERT (CA của Supabase) hoặc đúng một sslmode=verify-full');
      }
    }
    return { connectionString };
  }
  // Có CA ghim: bỏ MỌI tham số TLS trong URL (không phân biệt hoa thường) để tuỳ chọn ssl bên dưới là nguồn duy nhất.
  for (const k of new Set(entries.map(([k]) => k))) if (URL_SSL_PARAMS.includes(lower(k))) u.searchParams.delete(k);
  return { connectionString: u.toString(), ssl: { ca: normalizePem(caCert), rejectUnauthorized: true } };
}

export function createDb({ connectionString, caCert, max = 3, statementTimeoutMs = 15000, connectionTimeoutMillis = 5000, idleTimeoutMillis = 10000 } = {}) {
  if (!connectionString) throw new Error('db: thiếu connectionString (EOS_DB_URL)');
  // Lỗi cấu hình TLS không làm hỏng khởi động (để /health nông vẫn trả lời); mọi thao tác DB sẽ ném lỗi → 503.
  let pool;
  let configError = null;
  try {
    pool = new pg.Pool({ ...connectionConfig(connectionString, caCert), max, connectionTimeoutMillis, idleTimeoutMillis, application_name: 'eos-api' });
  } catch (e) {
    configError = e;
    console.error(`[eos-api] ${e.message}`);
    pool = { connect: async () => { throw configError; }, end: async () => {}, on: () => {} };
  }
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
