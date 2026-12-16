# Báo cáo hiệu năng — LAC AI Copilot v0.2.0

> **Phạm vi đo: MỨC B — Chromium headless (Playwright) + trang STUDY4 giả lập (mock fixture).**
> Đây **không** phải số đo trên STUDY4 thật, cũng không phải Chrome bản phát hành trên máy người dùng.
> Mọi con số dưới đây lấy từ `docs/perf/perf-v0.2.0.json` và `docs/perf/leak-v0.2.0.json`, đo **một lần**; không có số nào được ước đoán.
> **Không đo** CPU % theo thời gian thực, RAM của tiến trình, FPS, độ trễ nhập liệu — các chỉ số đó không có trong báo cáo này.

## 1. Môi trường & cách tái lập

| Mục | Giá trị |
|---|---|
| Trình duyệt | Chromium 158.0.8127.88, headless, qua Playwright |
| Máy | Linux 6.18 (container), 4 vCPU Intel Xeon @ 2.30GHz |
| Node.js | v22.23.5 |
| Trang | `tests/fixtures` — trang luyện đề TOEIC giả lập (Part 1–…, có đồng hồ đếm ngược 1 giây của chính trang) |
| Đối chứng | Một extension MV3 **rỗng** (service worker trống) chạy cùng kịch bản → phần chênh lệch là của LAC |

```bash
node tools/perf-measure.js --idle=30 > docs/perf/perf-v0.2.0.json
node tools/perf-measure.js --leak=120 > docs/perf/leak-v0.2.0.json
```

Nguồn số liệu: CDP `Performance.getMetrics` (một phiên CDP cho mỗi trang; bộ đếm thời gian tính từ lúc bật), `PerformanceObserver('longtask')`
cài trước khi trang tải, `HeapProfiler.collectGarbage` cho phép đo rò rỉ.

> Lưu ý: lần chạy đầu tiên mở phiên CDP mới cho mỗi lần đo nên `ScriptDuration`/`LayoutCount` luôn ≈ 0 — sai cách đo. Đã sửa
> (dùng lại một phiên) và chạy lại; báo cáo chỉ dùng lần chạy đã sửa.

## 2. Trang làm bài (content script + mascot)

| Chỉ số | Không có LAC (đối chứng) | Có LAC | Chênh lệch |
|---|---|---|---|
| Số node DOM sau khi tải | 701 | 779 | +78 (host mascot + Shadow DOM) |
| Số event listener JS sau khi tải | 12 | 52 | +40 |
| JS heap đã dùng sau khi tải (chưa GC) | 1,46 MB | 2,93 MB | +1,48 MB |
| Long task (> 50 ms) trong toàn bộ kịch bản | 0 | 0 | 0 |
| **Hoạt động** (chọn đáp án + bấm qua các tab Part): thời gian chạy script | 2,5 ms | 4,6 ms | +2,1 ms |
| Hoạt động: tổng thời gian task | 54,7 ms | 47,7 ms | trong mức dao động |
| Hoạt động: layout / recalc style | 2 / 13 | 2 / 13 | 0 / 0 |
| **Nhàn rỗi 30 giây**: thời gian chạy script | 2,8 ms | 12,0 ms | +9,2 ms / 30 s |
| Nhàn rỗi 30 giây: tổng thời gian task | 49,3 ms | 52,5 ms | +3,2 ms / 30 s |
| Nhàn rỗi 30 giây: layout / recalc style | 30 / 30 | 30 / 30 | 0 / 0 (30 lần là do đồng hồ 1 giây của trang) |
| Nhàn rỗi 30 giây: listener mới | 0 | 0 | 0 |

Diễn giải (trong giới hạn một lần đo): khi nhàn rỗi, LAC dùng thêm khoảng **9 ms thời gian script mỗi 30 giây** (heartbeat 20 s,
mascot kiểm tra vị trí mỗi 1,5 s khi tab hiển thị) và **không gây thêm layout**. Không có long task.

Ghi nhận: kịch bản ghi được 6 event (`SESSION_STARTED`, `PAGE_ENTERED`, `PART_CHANGED`, 3 × `QUESTION_ANSWERED`) — khớp số radio
hiển thị được chọn trên Part đầu của fixture. Không có request mạng ra ngoài (`externalRequests: []`).

### Dọn dẹp khi tắt

| Thao tác | Listener | Node | Ghi chú |
|---|---|---|---|
| Tạm dừng theo dõi | +16 | +2 | Đo 1,5 s sau thao tác, **không ép GC**; nguyên nhân tăng chưa phân tích |
| Tắt mascot | +18 | +1 | Như trên |

Bảng này **không** chứng minh dọn dẹp hoàn tất hay chưa. Bằng chứng dọn dẹp hiện có là kiểm thử chức năng (tạm dừng → không ghi event mới). Phân tích listener sau tạm dừng (có ép GC) là việc còn mở (P3).

## 3. Rò rỉ bộ nhớ (ép GC, nhàn rỗi 120 giây, trang làm bài + side panel cùng mở)

| | Node đầu → cuối | Listener đầu → cuối | JS heap đầu → cuối |
|---|---|---|---|
| Trang làm bài | 753 → 753 | 52 → 52 | 2,04 MB → 2,11 MB (+73 KB) |
| Side panel | 290 → 290 | 33 → 33 | 2,10 MB → 2,19 MB (+89 KB) |

Không tăng node hay listener sau 120 giây. Heap tăng < 100 KB; với một lần đo 2 phút **không đủ** để kết luận có hay không có
rò rỉ heap dài hạn (có thể là mã JIT / bộ đệm). Cần đo phiên 2 giờ (độ dài một đề Full Test) trên Chrome thật.

## 4. Side Panel (rộng 360 px)

| Chỉ số | Giá trị |
|---|---|
| Sau khi mở: node / listener / heap | 299 / 33 / 2,64 MB |
| Nhàn rỗi 30 s: bản ghi MutationObserver trên `#main` | 32 (đồng hồ "thời gian hiển thị" cập nhật 1 lần/giây + làm mới dữ liệu 15 giây/lần) |
| Nhàn rỗi 30 s: thời gian script / layout | 4,6 ms / 32 |
| Chuyển tab 20 lần (Hiện tại → Kho kiến thức → Dữ liệu → Cài đặt, lặp lại) | 648 ms đồng hồ tường **gồm cả độ trễ điều khiển của Playwright**; script 20,2 ms; layout 26 |

## 5. Bộ hẹn giờ và observer (kiểm kê tĩnh từ mã nguồn)

| Thành phần | Loại | Tần suất / phạm vi | Dừng khi |
|---|---|---|---|
| `pageMonitor` heartbeat | `setInterval` | 20 s | Rời trang, tạm dừng, đổi loại trang |
| `mascotHost` kiểm tra vị trí | `setInterval` | 1,5 s, **chỉ khi tab hiển thị** | Ẩn/tắt mascot, teardown |
| `mascotHost` scroll/resize | listener (throttle 400 ms) | — | teardown |
| `submitWatcher` | `setInterval` | 250 ms, **chỉ khi đang chờ xác nhận nộp bài** | Hết trạng thái chờ |
| Nhận diện lại khi DOM đến muộn | `setTimeout` | tối đa 5 lần (0,5 / 1,5 / 3 / 6 / 10 s) | Nhận diện được hoặc hết lượt |
| `domObserver` | `MutationObserver` | Chỉ quan sát vùng hẹp: tab Part, thanh điều hướng câu, gốc dialog, thuộc tính class/style của body | teardown |
| Side panel đồng hồ | `setInterval` | 1 s, chỉ cập nhật một con số ở tab Hiện tại | Đóng panel |
| Side panel làm mới | `setInterval` | 15 s, chỉ khi panel hiển thị | Đóng panel |

## 6. Chưa đo / cần đo ở mức C

- CPU %, RAM tiến trình renderer/extension, FPS khi cuộn, độ trễ khi chọn đáp án — trên Chrome thật, STUDY4 thật.
- Phiên dài (Full Test 120 phút), máy cấu hình thấp, nhiều tiện ích khác cùng chạy.
- Kích thước IndexedDB sau nhiều tuần sử dụng.

Gợi ý cách đo cho người kiểm thử: Chrome → `Shift+Esc` (Task Manager) ghi lại "Memory footprint" và "CPU" của tab STUDY4 và của
"Extension: LAC AI Copilot" trước / trong / sau một phiên luyện đề (mục 11 trong `REAL_WORLD_TEST_CHECKLIST.md`).
