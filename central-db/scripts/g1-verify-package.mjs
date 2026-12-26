#!/usr/bin/env node
/*
 * G1 — kiểm gói migration TRÊN MÁY NÀY trước khi diễn tập khôi phục (RB-04). Chỉ đọc file cục bộ, không mạng, không cần npm ci.
 *
 *   node scripts/g1-verify-package.mjs
 *
 * So byte trên đĩa với SHA-256 đã ghim của 0011–0017 (cùng bảng WP1_G1_MIGRATION_PLAN.md §0). Trên Windows, Git có
 * core.autocrlf=true đổi LF → CRLF khi checkout: nội dung nhìn giống nhau nhưng khác bản sẽ áp, và diễn tập vẫn "đạt".
 * Mã thoát 0 = đúng gói. g1-restore-rehearsal.mjs tự gọi hàm này và từ chối chạy khi sai.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
const RELEASED = 10; // 0001–0010 đã có trên dev; SHA của chúng do `remote.mjs preflight` so với máy chủ.

export function verifyG1Package(dir = MIGRATIONS) {
  const problems = [];
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const want = Object.keys(G1_PACKAGE);
  const extra = all.slice(RELEASED).filter((f) => !want.includes(f));
  if (all.length !== RELEASED + want.length || extra.length) problems.push(`cần đúng ${RELEASED + want.length} file migration, có ${all.length}${extra.length ? ` (lạ: ${extra.join(', ')})` : ''}`);
  const files = [];
  for (const f of all) {
    const buf = fs.readFileSync(path.join(dir, f));
    const crlf = buf.includes('\r\n');
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (crlf) problems.push(`${f}: xuống dòng CRLF — lấy lại mã với "git clone -c core.autocrlf=false …"`);
    else if (G1_PACKAGE[f] && G1_PACKAGE[f] !== sha) problems.push(`${f}: SHA-256 ${sha} khác giá trị đã ghim`);
    if (G1_PACKAGE[f]) files.push({ file: f, sha, ok: sha === G1_PACKAGE[f] });
  }
  for (const f of want) if (!all.includes(f)) problems.push(`thiếu ${f}`);
  return { ok: problems.length === 0, files, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const r = verifyG1Package();
  for (const f of r.files) console.log(`${f.ok ? '✔' : '✖'} ${f.sha}  ${f.file}`);
  for (const p of r.problems) console.error(`✖ ${p}`);
  console.log(r.ok ? `✔ Đúng gói G1: ${r.files.length}/7 SHA-256 khớp, không có CRLF.` : '✖ SAI GÓI — DỪNG, không diễn tập và không áp.');
  process.exit(r.ok ? 0 : 1);
}
