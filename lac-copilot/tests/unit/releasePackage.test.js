/* R1 (D22) — gói ứng viên phát hành: chỉ manifest khác mã nguồn; không còn quyền tới stack thử; dựng lại ra cùng mã băm. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { ROOT } = require('../helpers/env.js');
const { releaseManifest } = require('../../tools/release-manifest.js');

const SRC = path.join(ROOT, 'extension');
const dev = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));

test('RP-1: manifest phát hành chỉ khác ở version_name, quyền tuỳ chọn và CSP; không thêm quyền nào', () => {
  const m = releaseManifest(dev);
  assert.equal(m.version_name, dev.version);
  assert.deepEqual(m.optional_host_permissions, ['https://*.supabase.co/*']);
  assert.equal(m.content_security_policy.extension_pages, "script-src 'self'; object-src 'self'; connect-src 'self' https://*.supabase.co");
  const strip = (x) => { const { version_name, optional_host_permissions, content_security_policy, ...rest } = x; return rest; };
  assert.deepEqual(strip(m), strip(dev));
});

test('RP-2: manifest nguồn đổi khác dự kiến → dừng, không đoán', () => {
  const a = JSON.parse(JSON.stringify(dev));
  a.optional_host_permissions = ['https://*.supabase.co/*'];
  assert.throws(() => releaseManifest(a), /optional_host_permissions/);
  const b = JSON.parse(JSON.stringify(dev));
  b.optional_host_permissions.push('http://localhost:9999/*');
  assert.throws(() => releaseManifest(b), /bản phát triển/);
});

test('RP-3: ZIP dựng hai lần cùng mã băm; mọi file extension khớp nguồn từng byte trừ manifest.json', () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'lac-rp-'));
  try {
    const build = (d) => execFileSync('node', [path.join(ROOT, 'tools', 'release.js'), '--rc', '9', '--out', path.join(t, d)], { encoding: 'utf8' }).split(' ')[0];
    assert.equal(build('a'), build('b'));
    execFileSync('unzip', ['-q', path.join(t, 'a', `lac-copilot-v${dev.version}-rc9-install.zip`), '-d', path.join(t, 'x')]);
    const base = path.join(t, 'x', `lac-copilot-v${dev.version}`);
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const list = (d) => walk(d).map((f) => path.relative(d, f)).sort();
    assert.deepEqual(list(path.join(base, 'extension')), list(SRC));
    for (const f of list(SRC)) {
      const same = fs.readFileSync(path.join(SRC, f)).equals(fs.readFileSync(path.join(base, 'extension', f)));
      assert.equal(same, f !== 'manifest.json', f);
    }
    execFileSync('sha256sum', ['-c', '--quiet', 'SHA256SUMS.txt'], { cwd: base });
  } finally {
    fs.rmSync(t, { recursive: true, force: true });
  }
});
