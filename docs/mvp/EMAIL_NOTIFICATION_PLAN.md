# Email Notification — thiết kế, backlog, tiêu chí nghiệm thu

Ngày 2026-12-27 · Thay cho thông báo Telegram theo quyết định của PO · **Trạng thái: MVP 3 loại thư xong ở local (Developer Verified), chờ QA độc lập. Chưa lên cloud, chưa gửi email thật nào.**

## 1. Kết luận

- **Dùng lại** Supabase Auth, Postgres, Edge Functions và SMTP giả ở local. Chặng gửi cuối dùng Gmail SMTP (D36).
- **D36, PO chốt 2026-12-27: Gmail SMTP**, vì không có tên miền riêng. Dùng App Password riêng, khác App Password của OTP, qua cổng 465. **Cổng 465 chưa thử từ Edge Function**; phải thử ở EM1 trước khi đi tiếp.
- **Không nằm trên đường găng 31/12.** Làm và test ở local được ngay. Lên cloud chỉ sau G1-A, G1-B, kiểm sau triển khai, và G2.
- Email mặc định **tắt**. Người dùng tự bật.

## 2. Rà hạ tầng hiện có

| Thành phần | Hiện trạng | Dùng lại được không |
|---|---|---|
| Email OTP | Supabase Auth qua Gmail SMTP, tối đa 30 email/giờ (đã kiểm 2026-12-17) | Giữ nguyên, chỉ cho OTP. Auth không có đường gửi email tuỳ ý cho ứng dụng |
| Địa chỉ nhận | `auth.users.email`, `email_confirmed_at` | Có. Đọc ở máy chủ lúc gửi, không chép vào `eos` |
| Múi giờ | `eos.profiles.timezone`, có kiểm tên IANA | Có |
| Sổ đồng ý | `eos.consent_records`; loại đồng ý bị khoá bằng `CHECK` | Có, cần thêm loại `email_notifications` |
| Số thẻ đến hạn, phút học | SQL trong `knowledgeProgress.js` và view thống kê | Có, khi đã qua G1 và G2 |
| Mục tiêu TOEIC | Chỉ là ô nhập trên giao diện, máy chủ không lưu | Chưa. Cần lưu mục tiêu và ngày thi |
| Lỗi đồng bộ | `sync_batches.rejected_count`, `devices.last_seen_at` | Một phần, xem §4 |
| Lịch chạy | pg_cron chưa bật | Cần duyệt |
| Test local | GoTrue và SMTP giả, không chuyển thư ra ngoài | Có |

**Telegram:** đã tìm trên mọi nhánh và kho `english-os-daily`. Chỉ có hai dòng tài liệu ở nhánh này, đã bỏ. Không có mã, dependency, cấu hình hay secret nào. Nhánh checkpoint `feature/phase08-wp2-daily-v39` còn một dòng trong bản cũ của `MVP_SPRINT.md`, giữ nguyên để QA.

## 3. Chọn cách gửi (D36)

| | Resend + tên miền riêng | Gmail SMTP đang có | Brevo |
|---|---|---|---|
| Chi phí | 0đ: 100 email/ngày, 3.000/tháng | 0đ: khoảng 500 email/ngày | 0đ: 300 email/ngày |
| Cần thêm | Tài khoản Resend, bản ghi DNS | App Password thứ hai | Tài khoản, tên miền |
| Gọi từ Edge Function | HTTPS | Supabase chặn cổng 25 và 587. Cổng 465 không nằm trong danh sách chặn, nhưng **chưa thử** | HTTPS |
| Tách khỏi OTP | Tách hẳn | Chung tài khoản: Gmail bị khoá thì **mất cả đăng nhập** | Tách hẳn |
| Nếu lộ khoá | Bị gửi thư giả danh từ tên miền | App Password có thể mở cả hộp thư | Bị gửi thư giả danh |
| Chống trùng phía nhà cung cấp | Có, khoá idempotency giữ 24 giờ | Không | Chưa kiểm |
| Vướng | Không có tên miền thì chỉ gửi được tới email của chính tài khoản Resend, và chỉ để thử | Có thể vào spam | Thay địa chỉ gửi Gmail bằng `@brevosend.com` |

Nhu cầu của MVP tối đa 3 email/ngày, nên hạn mức không phải yếu tố quyết định. Yếu tố quyết định là không làm hỏng đường đăng nhập và phạm vi thiệt hại nếu lộ khoá.

Mã gửi nằm sau một giao diện `transport`, nên sau này có tên miền thì đổi sang Resend không phải sửa phần còn lại.

**Hệ quả khi dùng Gmail:**

- OTP và thông báo chung tài khoản gửi. Trần 20 thư/ngày toàn hệ thống giữ thông báo cách xa hạn mức Gmail, nhưng nếu Google khoá tài khoản thì cả hai cùng dừng.
- App Password có thể mở cả hộp thư. Nên dùng một tài khoản Gmail lập riêng để gửi, không dùng hộp thư cá nhân. Không bắt buộc.
- Gmail không có khoá idempotency, nên kết quả không rõ thì không gửi lại (N4).
- Nếu cổng 465 không thông, dừng ở EM1 và báo PO; không tự đổi nhà cung cấp.

## 4. Các loại thông báo

MVP gồm nhắc học, nhắc ôn và báo cáo tuần. Mỗi loại có công tắc riêng. Không có gì đáng nói thì không gửi.

| Loại | Khi nào gửi | Nguồn số liệu | Mặc định sau khi bật email |
|---|---|---|---|
| Nhắc lịch học `study` | Đến giờ đã chọn, hôm đó chưa có phiên học | Phiên đã đồng bộ | Bật |
| Ôn từ vựng `review` | Đến giờ đã chọn, có thẻ đến hạn | Lịch ôn | Bật |
| Mục tiêu TOEIC `goal` — **hoãn** | Mỗi tuần một lần, khi đã đặt mục tiêu và ngày thi | Mục tiêu người dùng nhập, phút học | — |
| Báo cáo tuần `weekly` | Ngày và giờ đã chọn | Phút học, số lượt ôn, số bài | Bật |
| Lỗi đồng bộ `sync` — **hoãn** | Có lô bị từ chối, hoặc thiết bị từng đồng bộ đều im 3 ngày | Biên nhận lô, lần cuối thấy thiết bị | — |
| Gợi ý của LAC `coach` | Ghép vào email nhắc học hoặc ôn, không gửi thư riêng | Bộ luật của LAC Coach | Bật |

Các điểm phải nói đúng:

- **LAC chưa dùng AI.** "Cá nhân hoá" là luật cộng số liệu thật, kèm lý do bằng số. Dùng mô hình AI là WP10, cần duyệt chi phí và đồng ý `ai_processing`.
- Máy chủ chỉ biết dữ liệu đã đồng bộ. Bài Daily và câu luyện nghe nằm trong trình duyệt, nên email không nhắc tới. Người học mà chưa đồng bộ sẽ bị nhắc nhầm, nên câu chữ là "LAC chưa thấy phiên học nào được đồng bộ hôm nay".
- **Email không báo được ngay lỗi chỉ xảy ra trên máy**, như mất mạng hay hết phiên đăng nhập. Máy chủ chỉ thấy thiết bị im lặng. Cảnh báo tức thì vẫn ở side panel.
- LAC không ước lượng điểm TOEIC. Email mục tiêu chỉ nêu số ngày còn lại, phút học so với mức đã đặt, và điểm người dùng tự nhập.

## 5. Kiến trúc

```text
pg_cron mỗi 15 phút → pg_net (secret lấy từ Vault)
   → Edge Function eos-notify (tách khỏi eos-api)
       1. Lập kế hoạch: ai đến giờ, loại nào đang bật, còn đồng ý không
       2. Ghi hàng đợi: khoá duy nhất (user, loại, kỳ)
       3. Nhận việc: FOR UPDATE SKIP LOCKED, giữ chỗ 5 phút
       4. Kiểm lại đồng ý, hạn mức, giờ yên lặng; đọc email đã xác minh
       5. Dựng thư → transport → ghi kết quả
Trang Cài đặt → eos-api: đọc và lưu tuỳ chọn
```

**Dữ liệu mới**, đều bật RLS, chủ sở hữu chỉ đọc, ghi qua hàm:

| Bảng | Giữ gì | Không giữ gì |
|---|---|---|
| `notification_prefs` | Công tắc, giờ, ngày trong tuần, giờ yên lặng | Địa chỉ email |
| `notification_outbox` | Loại, kỳ, trạng thái, số lần thử, giờ thử lại, hạn, mã lỗi | Nội dung thư, email |

Hàng đợi cũng là nhật ký gửi, dự kiến giữ 90 ngày. Log của Edge Function chỉ có mã việc, loại, kết quả, thời gian.

**Migration:** từ **0018** trở đi, trên nhánh riêng `feature/email-notifications`. Công cụ G1 áp mọi migration có trong checkout, nên 0018 **không được** vào nhánh chạy G1-B (`66c2f82`).

### Quy tắc gửi

| Việc | Quy tắc |
|---|---|
| Địa chỉ | Chỉ `auth.users.email` có `email_confirmed_at`. API từ chối mọi trường email từ client. Trang Thông báo không hiện địa chỉ |
| Chống trùng | Khoá duy nhất `(user_id, kind, period_key)`, với kỳ tính theo ngày hoặc tuần ở múi giờ người dùng. |
| Thử lại | Lỗi mạng, 429, 5xx: sau 5, 15, 60 phút, tối đa 4 lần gửi và không quá hạn thư. Lỗi 4xx khác: dừng |
| Không rõ đã gửi chưa | Ghi `unknown`, **không gửi lại**. Thà mất một lời nhắc còn hơn gửi trùng |
| Hết hạn | Nhắc học và ôn: 2 giờ. Báo cáo tuần: 24 giờ. Quá hạn thì bỏ, không gửi bù |
| Tần suất | Tối đa 2 thư nhắc mỗi ngày và 3 thư tổng cộng cho một người. Nhắc học và ôn cùng giờ gộp một thư. |
| Ngắt khẩn | Trần 20 thư/ngày toàn hệ thống, và biến `EOS_NOTIFY_MODE` = `off`, `dry-run`, `live`. Mặc định `off` |
| Giờ yên lặng | Mặc định 22:00–07:00 theo múi giờ người dùng |
| Tắt nhận | Công tắc trong Cài đặt, và header huỷ đăng ký một chạm (POST, mã ký, chỉ có quyền tắt). Mở link bằng GET không đổi gì, vì bộ quét thư tự mở link |

### Riêng tư và bảo mật

- Nội dung thư đi qua nhà cung cấp gửi thư, nên cần đồng ý `email_notifications` riêng. Thu hồi là dừng ngay, kể cả thư đang chờ.
- Thư chỉ có **số đếm và câu của LAC**. Không có từ vựng, ghi chú, tên bài hay nội dung STUDY4.
- Không pixel theo dõi, không ảnh tải từ ngoài, không đo lượt mở.
- Khoá gửi thư chỉ ở secret của Edge Function; secret của lịch chạy ở Vault. Không có gì trong HTML, extension, repo hay log.
- `eos-notify` dùng vai trò DB riêng, tối thiểu. `eos-api` không đọc được khoá gửi thư hay bảng email.
- Xoá dữ liệu học hoặc tài khoản thì xoá luôn tuỳ chọn và hàng đợi. File xuất dữ liệu có phần tuỳ chọn.

## 6. Cài đặt thông báo

Đặt trong trang cài đặt của web **V4.1**. V4.0 giữ nguyên để QA.

- Công tắc chung, kèm câu nói rõ thư chứa gì. Khi bật, người dùng cấp đồng ý riêng `email_notifications`.
- Nói rõ thư gửi tới email dùng để đăng nhập. Không có ô nhập email.
- Từng loại: bật/tắt, giờ gửi, ngày gửi với báo cáo tuần.
- Múi giờ: lấy từ hồ sơ, đổi được. Giờ yên lặng.
- 10 lần gửi gần nhất: loại, giờ, kết quả. Nút gửi thử, tối đa 3 lần/ngày.

## 7. Thiết kế email

- Một khung chung 600 px, một cột, màu và chữ theo ENGLISH OS, LAC ở đầu thư. Font hệ thống vì nhiều trình đọc thư bỏ web font.
- LAC là ảnh PNG nhỏ đính trong thư. Gmail không hiện SVG.
- Mỗi thư một ý, một số chính, một nút. Có bản chữ thuần. Đọc được khi tắt ảnh và ở chế độ tối.
- Tiêu đề mẫu: "12 thẻ đến hạn hôm nay", "Tuần này bạn học 3 giờ 20 phút". Không giục, không gây lo, không nói mất chuỗi ngày.
- Người gửi "LAC · ENGLISH OS". Thư OTP dùng tên và mẫu khác, không có nội dung học.
- **Vướng:** web đang chạy trên máy người dùng, nên nút "Mở ENGLISH OS" chỉ mở được trên máy đó, khi máy chủ cục bộ đang bật. Trên điện thoại sẽ không mở. Thư ghi rõ điều này.

## 8. Backlog

| Mã | Việc | Cổng | Trạng thái |
|---|---|---|---|
| EN-0 | Rà hạ tầng, thiết kế, bỏ Telegram | — | Xong |
| EN-1 | Migration 0018, API tuỳ chọn, đồng ý `email_notifications` | Local | Xong ở local |
| EN-2 | `eos-notify`: kế hoạch, hàng đợi, thử lại, hạn mức, Gmail SMTP; chạy với SMTP giả | Local | Xong ở local |
| EN-3 | Mẫu email nhắc học, nhắc ôn, báo cáo tuần, thư thử | Local | Xong ở local |
| EN-4 | Trang Thông báo trong V4.1 | Local | Xong ở local |
| EN-5 | QA độc lập: Codex chức năng, Antigravity DB và bảo mật | — | Chờ QA |
| EN-6 | **EM1**: áp 0018, deploy ở `dry-run`, bật lịch, thử cổng 465 | **PO duyệt** | Chặn: chờ bằng chứng G1-B, G2, EN-5 |
| EN-7 | **EM2**: gửi thư thật tới đúng tài khoản PO, theo dõi 7 ngày | **PO duyệt** | Chặn: chờ EN-6 chạy ổn 48 giờ |
| EN-8 | Email mục tiêu TOEIC, email lỗi đồng bộ | Local | Hoãn, ngoài MVP theo brief 2026-12-27 |

Dự án chỉ có một Supabase là `english-os-dev`. Vì vậy "staging" là stack local cộng `dry-run` trên dev, và "production" là gửi thật ở EN-7.

Rủi ro cần nhớ: gói Free tự dừng sau 1 tuần không hoạt động, khi đó lịch gửi cũng dừng.

### Mã nằm ở đâu

| Phần | Đường dẫn |
|---|---|
| Migration 0018 (DB 0.4.0) | `central-db/supabase/migrations-next/`. Công cụ G1 không đọc thư mục này |
| Hàm gửi | `backend/supabase/functions/eos-notify/`, `_shared/notify/` |
| API tuỳ chọn (eos-api 0.3.0) | `_shared/eos/notifications.js` |
| Web V4.1 | `english-os-v4.1-notify-lac.html`, dựng bằng `node frontend/build-v41.mjs` |
| Xem trước email | [`email/preview.html`](email/preview.html), dựng lại bằng `node backend/scripts/notify-preview.mjs` |
| Test | `backend/tests/notify.test.js`, `notify-api.test.js`; `npm run notify:smoke` chạy hàm thật trong Deno |

### Các bước EM1 (chưa được duyệt, chưa chạy)

1. Chuyển 0018 sang `migrations/`, cập nhật các chỗ ghim 17 migration, chạy lại hồi quy, sao lưu rồi mới áp.
2. Tạo tài khoản DB riêng cho `eos-notify`, chỉ thuộc vai trò `eos_notifier`.
3. PO tự đặt secret: App Password riêng, khoá lịch, khoá ký link huỷ, danh sách người nhận chỉ gồm tài khoản PO.
4. Deploy eos-api 0.3.0 và `eos-notify` ở `dry-run`.
5. Bật lịch bằng `central-db/scripts/sql/em1-schedule.sql`.
6. Thử kết nối cổng 465 từ Edge Function, không gửi thư. **Không thông thì dừng**, báo PO.

## 9. Tiêu chí nghiệm thu

Cột kết quả là developer tự kiểm ở local với dữ liệu tổng hợp và SMTP giả. QA độc lập chưa làm.

| ID | Tiêu chí | Kết quả |
|---|---|---|
| N1 | Chỉ gửi tới email đã xác minh của chính tài khoản. Payload có trường email bị từ chối | Đạt local (NM-1, NM-10, NA-1) |
| N2 | Chưa đồng ý thì không có thư. Thu hồi khi thư đang chờ thì thư đó không được gửi | Đạt local (NM-10, NA-1) |
| N3 | 10 lượt chạy song song và sập giữa chừng: mỗi (người, loại, kỳ) không quá một thư | Đạt local (NM-1, 2, 5) |
| N4 | Lỗi tạm thời thử lại đúng lịch; lỗi vĩnh viễn dừng; không rõ thì không gửi lại | Đạt local (NM-3, 4) |
| N5 | Hạn mức theo người, trần toàn hệ thống và giờ yên lặng đều chặn được | Đạt local (NM-8, 9) |
| N6 | Đúng giờ theo múi giờ, kể cả qua nửa đêm và ngày đổi giờ mùa hè | Đạt local (NM-8, 16) |
| N7 | Không dùng cấu hình, khoá hay hạn mức OTP. Hỏng thông báo thì đăng nhập OTP vẫn chạy | Một phần: hàm, khoá và cấu hình tách riêng. Hai bên vẫn chung tài khoản Gmail; kiểm trên cloud ở EM1 |
| N8 | Không có khoá hay địa chỉ email trong HTML, gói, repo, log. Thư không có từ vựng, ghi chú, nội dung STUDY4 | Đạt local (NM-6, smoke); Antigravity chưa rà |
| N9 | Bật/tắt, giờ, múi giờ lưu đúng; A không đọc hay sửa được của B; axe 0 vi phạm | Đạt local (NM-11, NA-1, 4, 6) |
| N10 | Không có gì để nói thì không gửi. Số trong thư khớp dữ liệu | Đạt local (NM-7, 16) |
| N11 | GET vào link huỷ không đổi gì; POST tắt đúng loại; mã sai bị từ chối | Đạt local (NM-13) |
| N12 | Đọc được trên Gmail web và điện thoại, sáng và tối, khi tắt ảnh | Chưa: chỉ kiểm ở EM2 |
| N13 | Test không gửi thư ra ngoài. Thiếu `EOS_NOTIFY_MODE` thì không gửi | Đạt local (NM-12) |
| N14 | 7 ngày gửi thật: 0 thư trùng, 0 thư sai giờ yên lặng, OTP vẫn hoạt động | Chưa: EM2 |

Lịch pg_cron → pg_net → Vault đã chạy thử một lần trong Postgres local: gọi đúng đường dẫn, đúng khoá. Sau đó đã gỡ sạch.

### Giới hạn còn lại

- Cổng 465 của Gmail **chưa thử** từ Edge Function trên cloud.
- "Đã gửi" nghĩa là máy chủ thư đã nhận, không phải thư đã vào hộp thư đến.
- Ưu tiên không gửi trùng, nên khi mất phản hồi giữa chừng thì có thể mất một lời nhắc.
- Nhật ký gửi chưa có việc dọn tự động sau 90 ngày; cần cron bảo trì (C7) đang chờ duyệt.

## 10. Việc PO cần quyết

| # | Quyết định | Khuyến nghị |
|---|---|---|
| D36 | Nhà cung cấp gửi thư | **Đã chốt 2026-12-27: Gmail SMTP**, App Password riêng |
| D37 | Bật pg_cron và pg_net trên dev | Duyệt cùng EM1 |
| D38 | Gửi thư thật đầu tiên | Duyệt riêng ở EM2 |

## Nguồn

Các trang của Google, Resend và Brevo đọc qua kết quả tìm kiếm ngày 2026-12-27, chưa mở được trang gốc từ môi trường này. Kiểm lại hạn mức trước EN-6.

- Supabase: [giới hạn Edge Functions](https://supabase.com/docs/guides/functions/limits) · [SMTP cho Auth, tách thư Auth](https://supabase.com/docs/guides/auth/auth-smtp) · [đặt lịch bằng pg_cron](https://supabase.com/docs/guides/functions/schedule-functions)
- Gmail: [giới hạn gửi](https://support.google.com/mail/answer/22839)
- Resend: [hạn mức](https://resend.com/docs/knowledge-base/account-quotas-and-limits) · [giới hạn khi chưa có tên miền](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) · [idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)
- Brevo: [gói Free](https://help.brevo.com/hc/en-us/articles/208580669) · [thay địa chỉ gửi Gmail](https://help.brevo.com/hc/en-us/articles/14925263522578)
