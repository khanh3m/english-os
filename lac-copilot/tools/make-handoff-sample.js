#!/usr/bin/env node
/*
 * Phase 5B — sinh file JSON mẫu BÀN GIAO cho nghiệm thu đồng bộ bằng dữ liệu tổng hợp:
 *   tests/fixtures/phase5b/sample-import-39997781.json  (nằm trong gói source → test chạy được ngoài kho)
 * Nguồn: tests/fixtures/sample-import-39997781.json (đề giả "Mock TOEIC Test A", testId 900001; 2 phiên, 7 sự kiện, 1 kết quả).
 * Khác fixture: MỌI bản ghi đã mang sẵn testData=true (fixture cố ý gỡ cờ để test cơ chế tự gắn cờ khi nhập — giữ nguyên fixture đó).
 * Không có dữ liệu học tập thật, không có thông tin tài khoản. Chạy lại cho kết quả giống hệt (không đọc đồng hồ).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'tests', 'fixtures', 'sample-import-39997781.json');
const OUT = path.join(__dirname, '..', 'tests', 'fixtures', 'phase5b', 'sample-import-39997781.json');
const REASON = 'synthetic_phase5b_acceptance';

function build() {
  const b = JSON.parse(fs.readFileSync(SRC, 'utf8'));
  for (const k of Object.keys(b.data)) {
    for (const x of b.data[k]) {
      if ('testData' in x) x.testData = true;
      if ('testDataReason' in x) x.testDataReason = REASON;
    }
  }
  b.counts.testDataSessions = b.data.sessions.filter((s) => s.testData === true).length;
  return b;
}

if (require.main === module) {
  const b = build();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(b, null, 2) + '\n');
  console.log(path.relative(process.cwd(), OUT), JSON.stringify(b.counts));
}
module.exports = { build, OUT, REASON };
