#!/usr/bin/env node
/*
 * G1 — kiểm gói migration TRÊN MÁY NÀY trước khi diễn tập khôi phục (RB-04). Chỉ đọc file cục bộ, không mạng, không cần npm ci.
 *
 *   node scripts/g1-verify-package.mjs
 *
 * So byte trên đĩa với SHA-256 đã ghim của cả 17 file (0011–0017: cùng bảng WP1_G1_MIGRATION_PLAN.md §0). Trên Windows, Git có
 * core.autocrlf=true đổi LF → CRLF khi checkout: nội dung nhìn giống nhau nhưng khác bản sẽ áp, và diễn tập vẫn "đạt".
 * Mã thoát 0 = đúng gói. g1-restore-rehearsal.mjs tự gọi hàm này và từ chối chạy khi sai.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'migrations');
export const G1_PACKAGE = Object.freeze({
  '20261218000100_knowledge_bank_v2.sql': 'ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff',
  '20261219000100_wp1_2_stabilization.sql': '13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f',
  '20261221000100_knowledge_sync_v2.sql': 'e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc',
  '20261221000200_srs_v2_early_review.sql': '35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9',
  '20261222000100_g1_stabilization.sql': '40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2',
  '20261222000200_final_stabilization.sql': '051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc',
  '20261222000300_final_remediation.sql': '11a557e21d8d2e3fc7ceead8b64d20c1ce1b9df143578d4bb402734e848a0c6d',
});
// 0001–0010 đã có trên dev; `remote.mjs preflight` so với máy chủ, còn ở đây chặn sớm để không diễn tập trên nền sai (OPS-F04).
export const RELEASED_PACKAGE = Object.freeze({
  '20261216000100_eos_foundation.sql': 'cb60a13385301eb318a89a86a4513c503aa4ddbd3063a48274d3071b346aa3e2',
  '20261216000200_identity_devices_consent.sql': 'c1cb9ab09d13ffd5e68d6fd207454f637c2f51067486d582a92f6893a05f65db',
  '20261216000300_learning_store.sql': 'c7e649a1040aaeee4277820aa10962ac2105913e91516ca63b2745b4aea120b2',
  '20261216000400_results_knowledge.sql': '835396287cf7c7d3640ad871221951d7881f58d051b78b8097695b46f57e7938',
  '20261216000500_sync_privacy.sql': 'b4d5827516393c4645c92b0be57341ff93054b09818664b7c4c783a6688c3038',
  '20261216000600_rls_grants.sql': '2dc4654fca29c67b22793a6fa79e05b3765d3bca2c266589e91811802bedeb1e',
  '20261216000700_ingestion.sql': '8737bf85f1b20e48e087e27f69b79713c1b82be0952422b9785ae458956e1c9c',
  '20261216000800_deletion_export.sql': '445f651a85b820b0d4db587d5505134a9f55b6d8dff196dee4a14e105511e272',
  '20261216000900_analytics_views.sql': 'b1eba3d8548e8a2988dbfdbdc41e6ea18f184b1978992d6818472e19875f94f7',
  '20261217000100_phase5_backend_support.sql': 'd8042d28b4295b57644db09984d4ab142d39ab007093bfc6f7add8a42d5bb03d',
});
const PINNED = { ...RELEASED_PACKAGE, ...G1_PACKAGE };

/**
 * Script được chạy trực tiếp hay được import? So đường dẫn THẬT của file (OPS-F02): gọi qua symlink/junction, ổ đĩa viết thường hay
 * tên khác hoa-thường trên Windows vẫn phải chạy — trước đây công cụ thoát im lặng với mã 0, trông như "đạt".
 */
export function isMain(metaUrl, argv1 = process.argv[1], { platform = process.platform, realpath = fs.realpathSync.native } = {}) {
  if (!argv1) return false;
  const real = (p) => { try { return realpath(p); } catch { return p; } };
  const norm = (p) => (platform === 'win32' ? real(p).toLowerCase() : real(p));
  return norm(fileURLToPath(metaUrl, { windows: platform === 'win32' })) === norm(platform === 'win32' ? path.win32.resolve(argv1) : path.resolve(argv1));
}

export function verifyG1Package(dir = MIGRATIONS) {
  const problems = [];
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const want = Object.keys(PINNED);
  const extra = all.filter((f) => !want.includes(f));
  if (all.length !== want.length || extra.length) problems.push(`cần đúng ${want.length} file migration, có ${all.length}${extra.length ? ` (lạ: ${extra.join(', ')})` : ''}`);
  const files = [];
  for (const f of all) {
    const buf = fs.readFileSync(path.join(dir, f));
    const crlf = buf.includes('\r\n');
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (crlf) problems.push(`${f}: xuống dòng CRLF — lấy lại mã với "git clone -c core.autocrlf=false …"`);
    else if (PINNED[f] && PINNED[f] !== sha) problems.push(`${f}: SHA-256 ${sha} khác giá trị đã ghim`);
    if (G1_PACKAGE[f]) files.push({ file: f, sha, ok: sha === G1_PACKAGE[f] });
  }
  for (const f of want) if (!all.includes(f)) problems.push(`thiếu ${f}`);
  return { ok: problems.length === 0, files, problems };
}

if (isMain(import.meta.url)) {
  const r = verifyG1Package();
  for (const f of r.files) console.log(`${f.ok ? '✔' : '✖'} ${f.sha}  ${f.file}`);
  for (const p of r.problems) console.error(`✖ ${p}`);
  console.log(r.ok ? `✔ Đúng gói G1: ${r.files.length}/7 SHA-256 khớp, 10/10 migration đã phát hành khớp, không có CRLF.` : '✖ SAI GÓI — DỪNG, không diễn tập và không áp.');
  process.exit(r.ok ? 0 : 1);
}
