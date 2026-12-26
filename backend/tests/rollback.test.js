// Lệnh `remote-deploy.mjs rollback` (D18, TDR-31). Management API và Supabase CLI đều GIẢ: không có mạng, không đụng cloud.
// Tiến trình con chạy script thật; `--import` thay fetch bằng máy chủ giả trong bộ nhớ và ghi mọi lời gọi ra file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROLLBACK_TARGETS, prepareRollback } from '../scripts/remote-deploy.mjs';
import { VERSION } from '../supabase/functions/_shared/eos/app.js';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF = 'jtcpsngwjogwugbesmiu';

const FAKE_FETCH = `
import fs from 'node:fs';
const S = JSON.parse(process.env.FAKE_STATE), LOG = process.env.FAKE_LOG, LIVE = process.env.FAKE_LIVE;
const json = (b, status = 200, headers = {}) => new Response(JSON.stringify(b), { status, headers });
let stale = S.staleHealth || 0;
globalThis.setTimeout = ((o) => (fn, ms, ...a) => o(fn, Math.min(ms, 5), ...a))(globalThis.setTimeout);
globalThis.fetch = async (u, o = {}) => {
  const url = new URL(u), method = o.method || 'GET', p = url.pathname;
  fs.appendFileSync(LOG, JSON.stringify({ method, host: url.host, path: p }) + '\\n');
  if (url.host === 'api.supabase.com') {
    const q = p.replace('/v1/projects/${REF}', '');
    if (q === '') return json({ name: 'english-os-dev', region: 'eu-west-1', status: S.projectStatus || 'ACTIVE_HEALTHY' });
    if (q === '/secrets') return json(['EOS_DB_URL', 'EOS_ALLOWED_ORIGINS', 'EOS_DB_CA_CERT'].map((name) => ({ name })));
    if (q === '/database/query/read-only') return /rolcanlogin/.test(o.body)
      ? json([{ rolcanlogin: true, rolinherit: false, rolsuper: false, rolbypassrls: false, rolcreaterole: false, member_of: ['authenticated'] }])
      : json([{ v: S.db?.v || '0.3.6', n: S.db?.n || 17, algo: '2' }]);
    if (q === '/config/auth') return S.authDenied ? json({ message: 'forbidden' }, 403) : json({ external_email_enabled: true, external_anonymous_users_enabled: false,
      mailer_otp_length: S.otp || 6, mailer_templates_magic_link_content: '{{ .Token }}', mailer_templates_confirmation_content: '{{ .Token }}', smtp_host: 'x' });
    if (q === '/postgrest') return json({ db_schema: 'public' });
    if (q === '/functions') return json(S.noFunction ? [] : [{ slug: 'eos-api', version: 2, status: 'ACTIVE', verify_jwt: false }]);
    if (q === '/functions/eos-api') return json({ slug: 'eos-api', version: 3, status: 'ACTIVE', verify_jwt: !!S.verifyJwt });
  }
  if (url.host === '${REF}.supabase.co') {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': 'http://127.0.0.1:8787' } });
    if (p.endsWith('/v1/me')) return json({}, 401);
    if (p.endsWith('/health')) {
      const deployed = fs.existsSync(LIVE);
      if (!deployed && S.healthDown) return json({ error: 'boom' }, 500);
      const version = deployed && stale-- <= 0 ? fs.readFileSync(LIVE, 'utf8') : (S.live || '${VERSION}');
      return json({ status: 'ok', version, database: S.deepDown ? 'down' : 'ok' });
    }
  }
  throw new Error('lời gọi không mong đợi: ' + method + ' ' + u);
};`;

// CLI giả: ghi tham số + ảnh chụp thư mục nhận được, rồi "đưa lên" phiên bản đọc từ chính mã đó.
const FAKE_CLI = `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2), w = args[args.indexOf('--workdir') + 1];
fs.writeFileSync(process.env.FAKE_CLI_OUT, JSON.stringify({ args, workdir: w, token: process.env.SUPABASE_ACCESS_TOKEN }));
fs.cpSync(path.join(w, 'supabase'), process.env.FAKE_CLI_OUT + '.src', { recursive: true });
if (process.env.FAKE_CLI_EXIT) process.exit(Number(process.env.FAKE_CLI_EXIT));
fs.writeFileSync(process.env.FAKE_LIVE, /VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(w, 'supabase/functions/_shared/eos/app.js'), 'utf8'))[1]);
`;

function run(t, args, state = {}, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-rb-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = (n) => path.join(dir, n);
  fs.mkdirSync(f('tmp'));
  fs.writeFileSync(f('fetch.mjs'), FAKE_FETCH);
  fs.writeFileSync(f('cli.cjs'), FAKE_CLI, { mode: 0o755 });
  fs.writeFileSync(f('log'), '');
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(f('fetch.mjs')).href, 'scripts/remote-deploy.mjs', ...args], {
    cwd: BACKEND, encoding: 'utf8', timeout: 60_000,
    env: { ...process.env, TMPDIR: f('tmp'), SUPABASE_PROJECT_REF: '', SUPABASE_CLI: f('cli.cjs'), FAKE_STATE: JSON.stringify(state), FAKE_LOG: f('log'), FAKE_LIVE: f('live'), FAKE_CLI_OUT: f('cli'), ...env },
  });
  return {
    code: r.status, out: r.stdout + r.stderr,
    calls: fs.readFileSync(f('log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)),
    cli: fs.existsSync(f('cli')) ? JSON.parse(fs.readFileSync(f('cli'), 'utf8')) : null,
    src: f('cli.src'), leftovers: fs.readdirSync(f('tmp')),
  };
}
const ROLLBACK = ['rollback', '--to', '0.1.0', '--confirm', REF];
const treeOf = (dir) => { // mã băm cây Git của thư mục, tính độc lập với prepareRollback
  const git = (a, extra = {}) => execFileSync('git', a, { cwd: BACKEND, encoding: 'utf8', env: { ...process.env, ...extra } }).trim();
  const idx = { GIT_INDEX_FILE: path.join(dir, '..', 'idx'), GIT_WORK_TREE: dir, GIT_DIR: path.resolve(BACKEND, git(['rev-parse', '--git-dir'])) };
  execFileSync('git', ['-c', 'core.autocrlf=false', 'add', '-A', '-f', '.'], { cwd: dir, env: { ...process.env, ...idx } });
  return execFileSync('git', ['write-tree'], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...idx } }).trim();
};

test('RB1: dry-run dựng đúng mã đã deploy, không gọi mạng, không gọi CLI, không để lại file tạm', (t) => {
  const r = run(t, ['rollback', '--to', '0.1.0', '--dry-run']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Dry-run đạt/);
  assert.deepEqual(r.calls, []);
  assert.equal(r.cli, null);
  assert.deepEqual(r.leftovers, []);
});

test('RB2: thiếu/sai --confirm, thiếu/sai --to → từ chối trước mọi lời gọi mạng', (t) => {
  for (const [args, re] of [[['--to', '0.1.0'], /--confirm/], [['--to', '0.1.0', '--confirm', 'khac'], /--confirm/], [['--confirm', REF], /--to/],
    [['--to', '0.0.9', '--confirm', REF], /--to/], [['--to', 'constructor', '--confirm', REF], /--to/], [['--to', VERSION, '--confirm', REF], /--to/]]) {
    const r = run(t, ['rollback', ...args]);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.out, re);
    assert.deepEqual([r.calls.length, r.cli], [0, null]);
  }
});

test('RB3: luồng đầy đủ — CLI nhận đúng từng byte mã 0.1.0, đúng dự án, verify_jwt tắt; chờ hết bản cũ rồi smoke đúng 0.1.0', (t) => {
  const r = run(t, ROLLBACK, { staleHealth: 3 });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Đã quay lại 0\.1\.0, smoke đạt/);
  assert.deepEqual(r.cli.args, ['functions', 'deploy', 'eos-api', `--remote=${REF}`, '--use-api', '--no-verify-jwt', '--yes', '--workdir', r.cli.workdir]);
  assert.equal(r.cli.token, 'sbp_' + '0'.repeat(40), 'CLI chỉ nhận token giữ chỗ');
  assert.equal(treeOf(r.src), ROLLBACK_TARGETS['0.1.0'].tree);
  assert.deepEqual(r.leftovers, [], 'dọn thư mục tạm');
  const writes = r.calls.filter((c) => !['GET', 'OPTIONS'].includes(c.method));
  assert.ok(writes.every((c) => c.path.endsWith('/database/query/read-only')), 'script không tự ghi gì qua Management API');
});

test('RB4: DB lạ, dự án tạm dừng, chưa có function → chặn, CLI không chạy', (t) => {
  for (const state of [{ db: { n: 18, v: '0.3.7' } }, { db: { n: 17, v: '0.3.5' } }, { projectStatus: 'INACTIVE' }, { noFunction: true }]) {
    const r = run(t, ROLLBACK, state);
    assert.equal(r.code, 1, JSON.stringify(state));
    assert.match(r.out, /không rollback/);
    assert.equal(r.cli, null);
    assert.deepEqual(r.leftovers, []);
  }
});

test('RB5: sự cố thật — /health đang lỗi 500, Auth không đọc được hoặc cấu hình OTP sai → vẫn quay lại được', (t) => {
  for (const state of [{ healthDown: true }, { authDenied: true }, { otp: 8 }]) {
    const r = run(t, ROLLBACK, state);
    assert.equal(r.code, 0, r.out);
  }
});

test('RB6: đang chạy 0.1.0 → dừng; CLI lỗi, verify_jwt bật, DB không nối được, hoặc bản cũ không lên → báo thất bại, dọn thư mục tạm', (t) => {
  const same = run(t, ROLLBACK, { live: '0.1.0' });
  assert.equal(same.code, 1); assert.match(same.out, /đang chạy đã là 0\.1\.0/); assert.equal(same.cli, null);
  for (const [state, env, re] of [[{}, { FAKE_CLI_EXIT: '3' }, /CLI deploy thất bại \(exit 3\)/], [{ verifyJwt: true }, {}, /verify_jwt/],
    [{ deepDown: true }, {}, /sau deploy thất bại/], [{ staleHealth: 999 }, {}, /sau deploy thất bại/]]) {
    const r = run(t, ROLLBACK, state, env);
    assert.equal(r.code, 1, r.out); assert.match(r.out, re); assert.doesNotMatch(r.out, /Đã quay lại/);
    assert.deepEqual(r.leftovers, []);
  }
});

test('RB7: mã băm không khớp (nhãn 0.1.0 nhưng commit khác) hoặc thiếu commit → từ chối', () => {
  const T = ROLLBACK_TARGETS['0.1.0'];
  assert.throws(() => prepareRollback('0.1.0', { '0.1.0': { ...T, commit: '4c8db4c' } }), /không khớp mã băm/);
  assert.throws(() => prepareRollback('0.1.0', { '0.1.0': { ...T, commit: 'f'.repeat(40) } }), /thiếu lịch sử/);
});

test('RB8: deploy thường không đổi điều kiện — vẫn chặn khi Auth sai hoặc DB thiếu; thành công chỉ khi đúng bản mới chạy', (t) => {
  const args = ['deploy', '--confirm', REF];
  for (const state of [{ otp: 8 }, { authDenied: true }, { db: { n: 10, v: '0.2.0' } }]) {
    const r = run(t, args, { live: '0.1.0', ...state });
    assert.equal(r.code, 1, JSON.stringify(state)); assert.equal(r.cli, null);
  }
  const ok = run(t, args, { live: '0.1.0', staleHealth: 2 });
  assert.equal(ok.code, 0, ok.out);
  assert.equal(path.resolve(ok.cli.workdir), BACKEND);
  const stuck = run(t, args, { live: '0.1.0', staleHealth: 999 });
  assert.equal(stuck.code, 1, 'trước đây: bản cũ 0.1.0 còn trả lời vẫn được tính là smoke đạt');
});

test('RB9 (OPS-F02): gọi qua symlink vẫn chạy thật — lệnh sai báo lỗi, không im lặng với mã 0', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-link-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.symlinkSync(BACKEND, path.join(d, 'be'));
  const r = spawnSync(process.execPath, [path.join(d, 'be/scripts/remote-deploy.mjs'), 'lenh-sai'], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /Dùng: check/);
});
