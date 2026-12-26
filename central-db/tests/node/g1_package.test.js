'use strict';
/* RB-04 — gói G1 trên đĩa phải đúng từng byte trước khi diễn tập. Không cần PostgreSQL. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const TOP = path.resolve(ROOT, '..');
const MIG = path.join(ROOT, 'supabase/migrations');
const tmpdir = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-pkg-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const load = () => import(path.join(ROOT, 'scripts/g1-verify-package.mjs'));

test('PK-1: repo đúng gói; SHA ghim trong công cụ = bảng §0 của runbook', async () => {
  const { verifyG1Package, G1_PACKAGE } = await load();
  assert.deepEqual(verifyG1Package().problems, []);
  const plan = fs.readFileSync(path.join(TOP, 'docs/phase6/WP1_G1_MIGRATION_PLAN.md'), 'utf8');
  const table = Object.fromEntries([...plan.matchAll(/^\| 00\d\d \| `([^`]+)` \| `([0-9a-f]{64})`/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(table, { ...G1_PACKAGE });
});

test('PK-2: CRLF, sửa một byte, thiếu file, thừa file → đều bị phát hiện', async (t) => {
  const { verifyG1Package } = await load();
  const f = '20261222000300_final_remediation.sql';
  for (const [change, re] of [
    [(d) => fs.writeFileSync(path.join(d, f), fs.readFileSync(path.join(d, f), 'utf8').replace(/\n/g, '\r\n')), /CRLF/],
    [(d) => fs.appendFileSync(path.join(d, f), ' '), /khác giá trị/],
    [(d) => fs.rmSync(path.join(d, f)), /thiếu/],
    [(d) => fs.writeFileSync(path.join(d, '20270101000000_la.sql'), 'select 1;\n'), /lạ/],
  ]) {
    const d = tmpdir(t);
    fs.cpSync(MIG, d, { recursive: true });
    change(d);
    const r = verifyG1Package(d);
    assert.equal(r.ok, false);
    assert.match(r.problems.join('\n'), re);
  }
});

test('PK-3: clone kiểu Windows (core.autocrlf=true) — .gitattributes giữ LF; bản không có .gitattributes thì công cụ báo CRLF', { skip: fs.existsSync(path.join(TOP, '.git')) ? false : 'không có kho Git' }, (t) => {
  const d = tmpdir(t);
  const checkout = (dir, withAttr) => { // dựng cây nhỏ rồi checkout với autocrlf=true, đúng như Git for Windows
    const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { stdio: ['ignore', 'pipe', 'pipe'] });
    fs.mkdirSync(path.join(dir, 'central-db/supabase'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'central-db/scripts'));
    git('init', '-q');
    fs.cpSync(MIG, path.join(dir, 'central-db/supabase/migrations'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'scripts/g1-verify-package.mjs'), path.join(dir, 'central-db/scripts/g1-verify-package.mjs'));
    if (withAttr) fs.copyFileSync(path.join(TOP, '.gitattributes'), path.join(dir, '.gitattributes'));
    git('-c', 'core.autocrlf=false', 'add', '-A');
    git('commit', '-qm', 'x');
    fs.rmSync(path.join(dir, 'central-db'), { recursive: true });
    git('-c', 'core.autocrlf=true', 'checkout', '-q', '--', '.');
    return spawnSync(process.execPath, ['central-db/scripts/g1-verify-package.mjs'], { cwd: dir, encoding: 'utf8' });
  };
  const bad = checkout(path.join(d, 'a'), false);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /CRLF/);
  const good = checkout(path.join(d, 'b'), true);
  assert.equal(good.status, 0, good.stderr);
});

test('PK-4: ảnh chụp lưu trên Windows — BOM và dạng xuất của SQL Editor đọc được; file sai dạng bị từ chối', async (t) => {
  const { readSnapshot } = await import(path.join(ROOT, 'scripts/g1-restore-rehearsal.mjs'));
  const f = path.join(tmpdir(t), 's.json');
  const snap = { tables: { devices: 1 }, events_md5: 'x' };
  for (const body of [JSON.stringify(snap), '\uFEFF' + JSON.stringify(snap), JSON.stringify([{ g1_snapshot: snap }]), JSON.stringify([{ g1_snapshot: JSON.stringify(snap) }])]) {
    fs.writeFileSync(f, body);
    assert.deepEqual(readSnapshot(f), snap);
  }
  fs.writeFileSync(f, '[]');
  assert.throws(() => readSnapshot(f), /không đúng dạng/);
});
