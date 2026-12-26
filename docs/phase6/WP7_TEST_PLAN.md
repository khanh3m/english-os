# WP7 — Kế hoạch nghiệm thu nhiều thiết bị trên dev

Ngày 2026-12-26. **Chỉ là kế hoạch. Chưa chạy gì trên cloud.** WP7 đang được PO hoãn; tài liệu này để chạy ngay khi mở lại. Phiếu thao tác từng bước: [`WP7_COMPUTER_USE_CHECKLIST.md`](WP7_COMPUTER_USE_CHECKLIST.md).

Tiêu chí phải đóng: C5, C6 (checklist 5B); K10, L2, L4, L5. WP9 (ghi từ web) chỉ được xét sau khi L4, L5, K10 đạt.

## 1. Mục tiêu

Chứng minh trên `english-os-dev`, với **dữ liệu tổng hợp**: số bản ghi **mất, trùng, sống lại = 0** khi hai thiết bị cùng dùng một tài khoản.

Ở local đã có test tương ứng (cột cuối §4). WP7 kiểm phần local không có: mạng thật, pooler thật, Edge Function thật, Chrome thật.

## 2. Điều kiện bắt đầu

| # | Điều kiện | Ai |
|---|---|---|
| 1 | G1 và G2 đạt: DB 0.3.6, `eos-api` 0.2.0, smoke đạt | PO, Claude |
| 2 | QA độc lập không còn finding chặn ở đồng bộ | Codex, Antigravity |
| 3 | PO duyệt **G3**: đưa dữ liệu tổng hợp lên dev | PO |
| 4 | **Tài khoản thử riêng**, email khác tài khoản đang có bài E7. Tạo trước khi tắt đăng ký mới (C11) | PO |
| 5 | Gói extension 0.4.0 dạng ứng viên thử, **chưa phát hành**. Dùng `release-0.4.0-rc1/lac-copilot-v0.4.0-rc1-install.zip`, SHA-256 `b7cd6540…db6c3` | Claude |
| 6 | PAT chỉ đọc, hạn ngắn, để đếm dòng. Hoặc PO tự chạy truy vấn ở §6 trong SQL Editor, khi đó không cần PAT | PO |

**Vì sao dùng tài khoản riêng:** cuối đợt phải xoá sạch dữ liệu thử bằng "Xoá toàn bộ dữ liệu trên máy chủ". Dùng chung tài khoản sẽ xoá luôn bài E7.

**Dùng 0.4.0 trước khi phát hành:** WP7 phải chạy trên bản sẽ phát hành, nên 0.4.0 chỉ cài ở hai profile thử. Bản 0.3.1 đang dùng giữ nguyên thư mục và profile.

## 3. Chuẩn bị máy

1. Giải nén gói thử vào **thư mục mới**. Không chép đè thư mục 0.3.1: các profile nạp cùng thư mục sẽ cùng đổi phiên bản.
2. Tạo hai profile Chrome mới: `LAC-A`, `LAC-B`. Không đăng nhập Google, không mở `study4.com`.
3. Ở mỗi profile, "Load unpacked" thư mục đó. Ghi Extension ID. Kỳ vọng hai ID giống nhau vì cùng đường dẫn, **chưa xác minh**.
4. PO thêm `chrome-extension://<ID>` vào `EOS_ALLOWED_ORIGINS`, giữ các origin cũ.
5. Cả hai profile đăng nhập tài khoản thử. Đặt tên thiết bị "Máy A", "Máy B". Bật đồng ý **kiến thức**; đồng ý **hoạt động** chỉ bật cho nhóm E.
6. Dữ liệu: mục kiến thức có tên bắt đầu bằng `[WP7]`. Phiên và event lấy từ file JSON tổng hợp của 5B (đề giả `900001`).

Lưu ý: dữ liệu có cờ `testData` không được tính vào tiến độ và ôn tập. Vì vậy mục kiến thức tạo bằng tay trong panel (không có cờ) để kiểm được L2; chúng nằm trong tài khoản thử và được xoá ở cuối.

## 4. Kịch bản

"Đồng bộ" = bấm **Đồng bộ ngay** và chờ xong. Ngắt mạng **một** máy bằng DevTools của service worker. Tắt Wi-Fi ngắt cả hai profile vì cùng một máy tính.

| Mã | Tiêu chí | Các bước | Phải thấy | Test local tương ứng |
|---|---|---|---|---|
| **M1** Lan truyền | L4 | A lưu 5 mục đủ loại, có thẻ, nghĩa, ngữ cảnh; đồng bộ A rồi B | B có đúng 5 mục, đủ trường | EXT3c |
| **M2** Sửa song song | L4 | Ngắt mạng cả hai; A và B sửa **cùng mục** khác nhau; nối lại, đồng bộ A, B | B hiện thẻ "Cần xử lý xung đột"; cả hai bản còn đọc được; chọn xong thì A và B giống nhau | EXT3, EXT9 |
| **M3** Ôn song song | L4 | Ngắt mạng; A chấm "Nhớ rồi", B chấm "Chưa nhớ" cùng mục; nối lại, đồng bộ A, B, A | Nhật ký có đúng 2 lượt; lịch ôn hai máy giống nhau; không báo xung đột | EXT8, EXT9, EXT13 |
| **M4** Ngoại tuyến giữa lô | L4 | Tạo 60 mục ở A (hai lô); ngắt mạng ngay khi đang gửi; nối lại, đồng bộ | Máy chủ có đúng 60 mục; hàng chờ về 0 | EXT2, MD3 |
| **M5** Tắt trình duyệt khi còn hàng chờ | L4 | Ngắt mạng, tạo 10 mục, đóng Chrome, mở lại, nối mạng | Đủ 10 mục, không trùng | Chưa có trên Chrome thật (TD-05) |
| **M6** Xoá một mục | K10 | A xoá mục M1; B đang ngắt mạng và **có sửa chưa gửi** trên mục đó; B nối lại | Mục và bản sửa chưa gửi biến mất ở B (hệ quả PO đã chấp nhận, BL-15); B báo có mục bị xoá từ thiết bị khác; không sống lại sau 2 lần đồng bộ | EXT10, EXT12 |
| **M7** Xoá theo nhóm | K10 | A xoá theo loại; đồng bộ B | B mất đúng nhóm đó, nhóm khác còn | EXT11 |
| **M8** Xoá toàn bộ | K10 | A "Xoá toàn bộ dữ liệu trên máy chủ"; B có mục chưa gửi rồi đồng bộ | Dữ liệu cũ không quay lại; máy chủ về 0 | EXT4 |
| **M9** Client cũ và mới | L4 | Profile thứ ba dùng 0.3.1 ở **thư mục riêng** (ID khác, cần thêm origin); sửa tên một mục 1.2 mà A đã thêm ngữ cảnh | Trường mới của A không mất; loại chỉ có ở 1.3 không hiện ở profile 0.3.1 | EXT3b, MD6 |
| **M10** Đồng hồ lệch | L1 | Hai profile chung đồng hồ nên làm tuần tự: đóng A, chỉnh giờ Windows nhanh 2 giờ, B ôn một mục và đồng bộ, trả giờ về, mở A và đồng bộ | Lượt ôn được nhận, có cờ lệch; lịch hai máy giống nhau | EXT13 |
| **M11** Dashboard | L2 | Mở V3.8 cục bộ, so số mục, đến hạn, lượt ôn với panel A | Số bằng nhau; không có nút ghi | FE8, wp8 |
| **M12** Thu hồi đồng ý | L5 | A tạo 5 mục khi ngắt mạng; thu hồi đồng ý kiến thức; nối mạng, đồng bộ hai lần | Số mục trên máy chủ **không tăng**; 5 mục vẫn còn ở A | SY1, cloudSync |
| **M13** Đổi tài khoản | L5 | A còn hàng chờ thì đăng xuất, đăng nhập tài khoản thử **thứ hai** (đặt tên thiết bị "Máy A2"), đồng bộ; mở V3.8 bằng tài khoản thứ hai; rồi đăng nhập lại tài khoản đầu | Tài khoản thứ hai: 0 dòng và Dashboard trống; danh sách ID của tài khoản đầu không đổi; đăng nhập lại thì hàng chờ mới được gửi | cloudSync, VD-2, FE8-9 |
| **M14** Nâng cấp tại chỗ | L4 | Sau M9: xuất JSON ở profile 0.3.1 thử, chép 0.4.0 vào thư mục của **profile thử đó**, Reload, xuất lại | Số mục và danh sách ID giống nhau, đồng bộ tiếp không tạo trùng. Bản 0.3.1 đang dùng thật giữ nguyên làm đối chứng | updateCompat, downgradeSafety |
| **E1** Gửi lại cùng lô | L5, C6 | Script §5: gửi một lô event hai lần, cùng `batchId`, rồi khác `batchId` | Lần 2: phát lại biên nhận. Lần 3: `duplicate`. Số dòng không tăng | FR-5 |
| **E2** Cùng id, khác nội dung | L5, C6 | Script gửi `eventId` cũ với nội dung khác | `event_conflict`; dòng cũ giữ nguyên | FR-5 |
| **E3** Hai thiết bị cùng gửi | L4 | Script: 2 thiết bị, 20 lô × 50 event mỗi bên, song song | Đủ 2.000 dòng; 0 lỗi 500; ghi độ trễ p50, p95, so với [số local](TDR14_PERFORMANCE_REPORT.md) | FR-1…4, `perf-ingest-locks.mjs` |

M2, M3, M4, M6 lặp **3 lần**. Các mã khác một lần. M12–M14 thêm ngày 2026-12-26 theo góp ý của Codex (`c4f5fe3`). M11 là bằng chứng **đọc sau đăng nhập** mà smoke của G2 không có.

Với M5, M6, M7, M8, M12, M13: lưu danh sách `knowledge_id` trước và sau mỗi lượt (truy vấn ở §6) để truy được mục nào lệch, không chỉ số lượng.

## 5. Script cần viết khi được duyệt

`backend/scripts/wp7-cloud-probe.mjs`, chạy **trên máy PO**:

- Nhận địa chỉ dự án và khoá publishable; hỏi email và mã OTP trong terminal. Token chỉ ở bộ nhớ, không in, không ghi file.
- Từ chối chạy nếu dự án không phải `english-os-dev` hoặc thiếu `--confirm <ref>`.
- Chỉ tạo event với đề giả `900001`, cờ `testData = true`.
- Kiểm bằng stack local trước, cùng mã, khác địa chỉ.

Lý do không chạy từ phiên Claude: cần mã OTP của người dùng, và mã đó không nên đi qua chat.

## 6. Đếm phía máy chủ (chỉ đọc)

Chạy trước, sau mỗi nhóm và ở cuối. Không trả nội dung học.

```sql
with u as (select user_id from eos.devices where label = 'Máy A' order by registered_at desc limit 1)
select (select count(*) from eos.knowledge_entries where user_id = u.user_id) as muc,
       (select count(*) from eos.knowledge_review_log where user_id = u.user_id) as luot_on,
       (select count(*) from eos.learning_events where user_id = u.user_id) as event,
       (select count(*) from eos.data_tombstones where user_id = u.user_id) as bia_mo,
       (select count(*) from eos.knowledge_entries k join eos.data_tombstones t on t.user_id = k.user_id
          and t.entity_type = 'knowledge' and t.entity_key = k.knowledge_id::text where k.user_id = u.user_id) as song_lai,
       (select count(*) from (select 1 from eos.knowledge_entries k where k.user_id = u.user_id
          group by type, normalized_key, sense_key having count(*) > 1) d) as trung
from u;
```

Danh sách ID, chỉ trả mã, không trả nội dung (đổi nhãn thành `Máy A2` cho tài khoản thứ hai ở M13; dùng lại nhãn đó trong truy vấn trên):

```sql
with u as (select user_id from eos.devices where label = 'Máy A' order by registered_at desc limit 1)
select k.knowledge_id from eos.knowledge_entries k join u using (user_id) order by 1;
```

`song_lai` và `trung` phải luôn bằng 0. `luot_on`, `muc`, `event` phải bằng số tính tay trong phiếu ghi.

## 7. Dừng và dọn

**Dừng ngay** nếu: `song_lai` > 0; mất mục; đọc được dữ liệu tài khoản khác; lỗi 500 lặp lại; dữ liệu E7 thay đổi số dòng. Giữ nguyên hiện trạng, xuất chẩn đoán, báo PO.

**Dọn sau khi đạt:** xoá toàn bộ dữ liệu máy chủ của cả hai tài khoản thử; đếm lại bằng 0; đăng xuất hai profile; thu hồi PAT; bỏ origin thử khỏi secret nếu không dùng nữa; đếm lại dữ liệu E7 không đổi.

## 8. Đạt khi

- M1–M14, E1–E3 đạt, các mã lặp đạt 3/3.
- Mất, trùng, sống lại = 0.
- Có phiếu ghi: giờ, phiên bản, số đếm trước và sau, ảnh màn hình không lộ email.
- Codex rà bằng chứng; PO chấp nhận.

Một mã không đạt thì C5 hoặc C6 vẫn mở và WP9 vẫn đóng.

## 9. Phân công và công sức

| Việc | Ai |
|---|---|
| Duyệt, tạo tài khoản thử, OTP, secret | PO |
| Thao tác hai profile | PO hoặc Computer Use trên máy PO |
| Script, phiếu ghi, phân tích | Claude Code |
| Rà độc lập | Codex; Antigravity xem số đếm và bia mộ |

Roadmap ước lượng 2 ngày công. Phần thao tác trên trình duyệt chưa được đo thời gian.

## 10. Giới hạn

- Hai profile trên một máy không thay được hai máy khác mạng.
- Không kiểm trên STUDY4 thật; việc đó thuộc phiếu phát hành 0.4.0.
- M10 cần quyền chỉnh giờ Windows; không có thì ghi "chưa chạy".
- 0.4.0 trên Chrome thật là lần chạy đầu; lỗi cài đặt có thể xuất hiện trước lỗi đồng bộ.
