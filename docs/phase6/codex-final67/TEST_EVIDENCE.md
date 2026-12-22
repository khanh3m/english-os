# Tái hiện trên clone riêng

Nguồn feature/phase6c-final-stabilization @ ac005a53c545dfeeb16c2d3d8cf2dd0be40daca3. Dùng nhánh codex/qa-phase06-07-final để có thêm scripts. So sánh diff với SHA nguồn trước khi chạy. Chỉ dùng cluster bỏ được trên máy thử, SMTP giả, người dùng và nội dung tổng hợp. Không dùng biến kết nối thật. Test sinh ảnh nên thực hiện trong bản sao.

## Môi trường và sai khác

Node 24.22.3, Playwright 1.63, Chrome for Testing 159.0.8154.59. Dùng lại node_modules cục bộ. PostgreSQL 17.12 và pgTAP 1.3.3 native qua adapter CLI thay container eosdb, GoTrue v2.199.0, Edge runtime v1.82.0 native. Bản sao stack.mjs bỏ khởi động container DB vì PG đã chạy. Bản sao tls.test.js dùng cổng riêng 9111/9112 cho hai cấu hình CA, giữ assertion. Không sửa timeout E2E. Đây là kết quả local có điều chỉnh hạ tầng, chưa chứng minh cài sạch trên máy khác.

Lệnh chuẩn theo G1_FINAL_REQA_HANDOFF §3, chỉ với môi trường local dùng riêng. Bước reset xoá dữ liệu DB thử. Tách npm test extension thành test:fast và E2E một lần, sau đó lặp bốn file thêm bốn lần.

```bash
sha256sum -c docs/phase6/fs-evidence/checksums.sha256
(cd docs/phase6/fs-demo && sha256sum -c SHA256SUMS.txt && unzip -t *.zip)
for d in central-db lac-copilot backend; do (cd "$d" && npm ci); done
(cd central-db && node scripts/db.mjs reset && npm test)
(cd backend && node scripts/stack.mjs up && npm test && npm run edge:smoke)
(
 cd lac-copilot
 npm run test:fast
 opts=(--test --test-force-exit --test-concurrency=1 --test-reporter=tap)
 node "${opts[@]}" 'tests/e2e/*.test.js'
 for i in 2 3 4 5; do
   node "${opts[@]}" tests/e2e/{sidepanelTabs,noteDraft,wp5Review,wp6Summary}.e2e.test.js
 done
)
(cd backend && for i in 2 3 4 5; do node --test --test-name-pattern=FE8-9 tests/frontend-v38.test.js; done)
```

FE8-9 bổ sung còn chạy một lần trên bản sao frontend-v38.test.js trong cùng thư mục với ba dòng dưới chèn sau dòng 492, trước goto. Giữ nguyên cơ chế chặn request của A đến khi B đăng nhập.

```js
const cdp=await ctx.newCDPSession(pg);
await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:220,downloadThroughput:512000,uploadThroughput:128000});
```

## Probe độc lập

```bash
d=lac-copilot/tests/codex/final67
node "$d/dashboard.mjs"
node "$d/note.cjs"
node "$d/panel.cjs"
node "$d/reload.cjs"
QA_TIMER=1 node "$d/reload.cjs"
node "$d/retry.mjs"
(cd backend && node scripts/stack.mjs down)
```

- dashboard → dash.jsonl, 13/13. Chrome Los Angeles, API mô phỏng trong trang cho A→B→A. Khác với FE8-9 có đăng nhập local thật.
- note → note.jsonl, 1 lần ghi và 5 lượt nối chuỗi đúng một bản trong IndexedDB.
- panel → panel.jsonl, 3 đối chứng và 15 lần thử có focus. Quan sát tham số export qua wrapper chuyển tiếp. reload → reload.jsonl và timer.jsonl đọc file tải thực tế, không bọc API. i=0 là đối chứng. QA_TIMER chờ DOM đổi tự nhiên thay cho gửi STATE_CHANGED, không khẳng định nguồn duy nhất là timer. Probe thử ban đầu chờ header vẽ lại khi giữ focus bị timeout vì guardedLoad ngăn vẽ, không tính là lỗi sản phẩm. Bản cuối tách tình huống blur và focus.
- retry → retry.jsonl, cần cluster thử 127.0.0.1:54322 với quyền postgres local. Không truy cập bảng ứng dụng.
- panel, reload, timer và retry trả mã 1 khi phát hiện sai lệch. Xem FINDING_REGISTRY.md. Không cộng các lần lặp hoặc probe vào regression.
- regression.txt trích tên ca, trạng thái, thời lượng từ log, pgTAP theo tổng hợp runner. Không đưa token, raw payload hay file xuất vào Git. checksums.txt ghi kết quả 21 mục theo manifest của handoff. ZIP preview kiểm tra CRC và so byte 56/56 file thuộc extension trong ZIP với source. E2E chạy từ source.
