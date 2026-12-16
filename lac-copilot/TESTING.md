# LAC AI Copilot v0.2.0 — Hướng dẫn chạy lại toàn bộ bộ kiểm thử

Tài liệu này đi kèm gói **`lac-copilot-v0.2.0-source.zip`**. Gói có đủ mã nguồn, bộ test, mock fixtures,
trình sinh fixture, cấu hình và `package-lock.json` để bạn tự chạy lại mọi bài test và tự kiểm chứng kết quả
ghi trong `TEST_REPORT.md` (không cần tin vào báo cáo pass/fail).

> Mọi bài test chạy trên **mock fixtures** (HTML giả lập cấu trúc STUDY4). Không bài test nào truy cập
> study4.com thật, không đăng nhập, không tạo lượt luyện đề trên tài khoản thật.

## 1. Yêu cầu

| Thành phần | Phiên bản đã kiểm thử | Ghi chú |
|---|---|---|
| Node.js | 22.x (tối thiểu 20) | file `.nvmrc` = 22 |
| npm | đi kèm Node | dùng `npm ci` để cài đúng theo `package-lock.json` |
| Chromium cho Playwright | bản đi kèm Playwright 1.63.0 | chỉ cần cho test E2E |
| `zip` (tuỳ chọn) | bất kỳ | chỉ cần cho `npm run package` |

Phụ thuộc dev (khoá phiên bản trong `package-lock.json`): `jsdom` (mock DOM), `fake-indexeddb` (IndexedDB trong Node),
`ajv` (đối chiếu độc lập với validator nhúng), `playwright` 1.63.0 (E2E). Extension **không** dùng thư viện nào
trong số này khi chạy — chúng chỉ phục vụ kiểm thử.

## 2. Cài đặt

```bash
unzip lac-copilot-v0.2.0-source.zip
```

```bash
cd lac-copilot-v0.2.0-source
```

```bash
npm ci
```

```bash
npx playwright install chromium
```

Lệnh cuối tải trình duyệt Chromium dành cho Playwright (một lần trên mỗi máy). Nếu chỉ chạy unit + mock DOM thì có thể bỏ qua.
Trên Linux thiếu thư viện hệ thống, dùng `npx playwright install --with-deps chromium`.

## 3. Chạy test

| Lệnh | Nội dung | Thời gian tham khảo |
|---|---|---|
| `npm run test:unit` | Unit test (Node + fake-indexeddb) | ~10 giây |
| `npm run test:dom` | Mock DOM: content script thật trong JSDOM + service worker thật trong `vm` | ~1 phút |
| `npm run test:e2e` | Chromium thật + extension thật (Load unpacked) + mock fixtures qua `ctx.route` | ~2 phút |
| `npm run test:fast` | unit + mock DOM | ~1 phút |
| `npm test` | cả ba lớp | ~3 phút |

```bash
npm test
```

Chạy riêng một file hoặc một test theo tên:

```bash
node --test tests/unit/resultMatching.test.js
```

```bash
node --test --test-name-pattern="P1 tái hiện" "tests/unit/*.test.js"
```

### Kiểm tra baseline ENGLISH OS V3.6

Test `baseline ENGLISH OS V3.6 không bị chỉnh sửa` đọc file `english-os-v3.6-animated-lac.html` ở **thư mục cha** của `lac-copilot`
(đúng vị trí trong repo). Gói `lac-copilot-v0.2.0-source.zip` **không chứa** file baseline. Khi chạy từ gói source, chỉ định file bằng:

```bash
LAC_BASELINE_FILE=/duong/dan/english-os-v3.6-animated-lac.html npm run test:unit
```

Nếu không tìm thấy file, test này được báo là **skipped** (bỏ qua, kèm lý do), không phải "đạt". Khi chạy trong repo, test chạy bình thường.

E2E chạy Chromium **headless** với DNS bị chặn (`--host-resolver-rules=MAP * ~NOTFOUND`): mọi request tới study4.com bị
`ctx.route` chặn và trả về mock fixture; test cũng khẳng định extension không gửi request nào ra ngoài.

## 4. Fixtures và công cụ

| Lệnh | Tác dụng |
|---|---|
| `npm run fixtures` | Sinh lại `tests/fixtures/*.html`, `fixtures.json` và `sample-import-39997781.json` |
| `npm run schema` | Sinh lại `DATA_SCHEMA.json` **và** `extension/src/shared/dataSchema.js` từ hằng số của extension |
| `npm run build` | Sinh lại ảnh LAC (`lacArt.js`) từ baseline ENGLISH OS và `selectors.json` |
| `npm run package` | Tạo `release/lac-copilot-v<ver>-install.zip` và `release/lac-copilot-v<ver>-source.zip` |

`tests/fixtures/legacy-v0.1.0-export.json` là một bản xuất thật do v0.1.0 tạo (schema 1.0.0), giữ lại để kiểm tra
tương thích ngược của trình nhập JSON.

## 5. Cấu trúc thư mục test

```
tests/
  helpers/   env.js (nạp module + đồng hồ giả), fixtures.js, harness.js (trình duyệt giả cho mock DOM), e2e.js (Playwright)
  unit/      sessionTracker, resultMatching, timeAndLiveness, importValidation, queueSyncExport, shared, probe, securityStatic,
             compatibility, migrations, phase3Regression (v0.2.0)
  dom/       contentPipeline, clearData, compatibilityPipeline (v0.2.0)
  e2e/       extension.e2e, hardening.e2e, mascotControls.e2e, sidepanelTabs.e2e, mascotPlacement.e2e, updateCompat.e2e (v0.2.0)
  fixtures/  generate.js, generate-sample-import.js, *.html, fixtures.json, sample-import-39997781.json, legacy-v0.1.0-export.json
```

## 6. Lưu ý

- Test E2E ghi ảnh chụp vào `docs/screenshots/` (ghi đè ảnh cũ).
- `updateCompat.e2e` dựng bản v0.1.0 và v0.1.1 từ lịch sử git (`git archive`). Chạy từ gói source (không có `.git`) thì test này
  **bị bỏ qua (skipped)** — bỏ qua không phải là đạt.
- Đo hiệu năng (không thuộc `npm test`): `node tools/perf-measure.js --idle=30` và `node tools/perf-measure.js --leak=120`.
- Nếu Playwright không tìm thấy trình duyệt: chạy lại `npx playwright install chromium`, hoặc đặt biến
  `PLAYWRIGHT_BROWSERS_PATH` trỏ tới thư mục trình duyệt đã cài.
- Không chạy E2E song song (`--test-concurrency=1` đã đặt sẵn) vì mỗi file mở một Chromium có extension.
