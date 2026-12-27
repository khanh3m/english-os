# Email Notification — thiết kế, backlog, tiêu chí nghiệm thu

Ngày 2026-12-27 · Thay cho thông báo Telegram theo quyết định của PO · **Trạng thái: mới là thiết kế. Chưa có mã, chưa gửi email nào.**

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

Mỗi loại có công tắc riêng. Không có gì đáng nói thì không gửi.

| Loại | Khi nào gửi | Nguồn số liệu | Mặc định sau khi bật email |
|---|---|---|---|
| Nhắc lịch học `study` | Đến giờ đã chọn, hôm đó chưa có phiên học | Phiên đã đồng bộ | Bật |
| Ôn từ vựng `review` | Đến giờ đã chọn, có thẻ đến hạn | Lịch ôn | Bật |
| Mục tiêu TOEIC `goal` | Mỗi tuần một lần, khi đã đặt mục tiêu và ngày thi | Mục tiêu người dùng nhập, phút học | Tắt |
| Báo cáo tuần `weekly` | Ngày và giờ đã chọn | Phút học, số lượt ôn, số bài | Bật |
| Lỗi đồng bộ `sync` | Có lô bị từ chối, hoặc thiết bị từng đồng bộ đều im 3 ngày | Biên nhận lô, lần cuối thấy thiết bị | Bật |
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
| `notification_prefs` | Công tắc, giờ, ngày trong tuần, giờ yên lặng, mục tiêu, ngày thi | Địa chỉ email |
| `notification_outbox` | Loại, kỳ, trạng thái, số lần thử, giờ thử lại, hạn, mã lỗi | Nội dung thư, email |

Hàng đợi cũng là nhật ký gửi, xoá sau 90 ngày. Log của Edge Function chỉ có mã việc, loại, kết quả, thời gian.

**Migration:** từ **0018** trở đi, trên nhánh riêng `feature/email-notifications`. Công cụ G1 áp mọi migration có trong checkout, nên 0018 **không được** vào nhánh chạy G1-B (`66c2f82`).

### Quy tắc gửi

| Việc | Quy tắc |
|---|---|
| Địa chỉ | Chỉ `auth.users.email` có `email_confirmed_at`. API từ chối mọi trường email từ client. Trang Cài đặt chỉ hiện địa chỉ dạng che bớt, lấy từ phiên đăng nhập |
| Chống trùng | Khoá duy nhất `(user_id, kind, period_key)`, với kỳ tính theo ngày hoặc tuần ở múi giờ người dùng. Mã việc dùng làm khoá idempotency của Resend |
| Thử lại | Lỗi mạng, 429, 5xx: sau 5, 15, 60 phút, tối đa 4 lần gửi và không quá hạn thư. Lỗi 4xx khác: dừng |
| Không rõ đã gửi chưa | Resend: thử lại cùng khoá. SMTP: ghi `unknown`, **không gửi lại**. Thà mất một lời nhắc còn hơn gửi trùng |
| Hết hạn | Nhắc học và ôn: 2 giờ. Báo cáo tuần: 24 giờ. Quá hạn thì bỏ, không gửi bù |
| Tần suất | Tối đa 2 thư nhắc mỗi ngày và 3 thư tổng cộng cho một người. Nhắc học và ôn cùng giờ gộp một thư. Lỗi đồng bộ: 1 thư mỗi 24 giờ, tối đa 3 thư cho một sự cố |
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

- Công tắc chung, kèm câu nói rõ thư đi qua nhà cung cấp nào và chứa gì.
- "Gửi tới `k•••@gmail.com`, email bạn đang đăng nhập." Không có ô nhập email.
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

| Mã | Việc | Phụ thuộc | Cổng | Trạng thái |
|---|---|---|---|---|
| EN-0 | Rà hạ tầng, thiết kế, bỏ Telegram | — | — | Xong, chờ PO xem |
| EN-1 | Migration 0018, API tuỳ chọn, đồng ý `email_notifications`, test pgTAP | — | Local | Chưa làm |
| EN-2 | `eos-notify`: kế hoạch, hàng đợi, thử lại, hạn mức, `transport`; chạy với SMTP giả | EN-1 | Local | Chưa làm |
| EN-3 | Mẫu email 6 loại, HTML xem trước, LAC theo luật ở máy chủ | EN-2 | Local | Chưa làm |
| EN-4 | Trang Cài đặt thông báo trong V4.1 | EN-1, QA xong V4.0 | Local | Chưa làm |
| EN-5 | QA độc lập: Codex chức năng, Antigravity DB và bảo mật | EN-1…EN-4 | — | Chưa làm |
| EN-6 | **EM1**: áp 0018, deploy với `dry-run`, bật lịch | G1-B, kiểm sau triển khai, G2, EN-5, D36 | **PO duyệt** | Chặn |
| EN-7 | **EM2**: gửi thư thật tới đúng một địa chỉ là tài khoản PO, theo dõi 7 ngày | EN-6 chạy `dry-run` ổn 48 giờ | **PO duyệt** | Chặn |

Dự án chỉ có một Supabase là `english-os-dev`. Vì vậy "staging" là stack local cộng `dry-run` trên dev, và "production" là gửi thật ở EN-7.

Rủi ro cần nhớ: gói Free tự dừng sau 1 tuần không hoạt động, khi đó lịch gửi cũng dừng.

## 9. Tiêu chí nghiệm thu

| ID | Tiêu chí | Bằng chứng |
|---|---|---|
| N1 | Chỉ gửi tới email đã xác minh của chính tài khoản. Payload có trường email bị từ chối. Tài khoản chưa xác minh không nhận thư | Tự động |
| N2 | Chưa đồng ý thì không có thư nào. Thu hồi khi thư đang chờ thì thư đó không được gửi | Tự động |
| N3 | 10 lượt chạy lịch song song và một lần sập giữa chừng: mỗi (người, loại, kỳ) không quá một thư trong SMTP giả | Tự động |
| N4 | Lỗi tạm thời được thử lại đúng lịch; lỗi vĩnh viễn dừng; kết quả SMTP không rõ thì không gửi lại | Tự động |
| N5 | Hạn mức theo người, trần toàn hệ thống và giờ yên lặng đều chặn được | Tự động |
| N6 | Đúng giờ theo múi giờ đã chọn, kể cả đổi múi giờ, qua nửa đêm và ngày đổi giờ mùa hè | Tự động |
| N7 | Gửi thông báo không dùng cấu hình, khoá hay hạn mức OTP. Làm hỏng transport thông báo thì đăng nhập OTP vẫn chạy | Tự động |
| N8 | Quét HTML, extension, gói, repo và log: không có khoá, không có địa chỉ email. Thư không chứa từ vựng, ghi chú hay nội dung STUDY4 | Tự động + Antigravity |
| N9 | Bật/tắt từng loại, giờ, múi giờ lưu đúng; người dùng A không đọc hay sửa được của B; axe 0 vi phạm | Tự động |
| N10 | Không có gì để nói thì không gửi. Số trong thư khớp số trên web tại cùng thời điểm | Tự động |
| N11 | GET vào link huỷ không đổi gì; POST tắt đúng loại; mã sai bị từ chối | Tự động |
| N12 | Thư đọc được trên Gmail web và Gmail điện thoại, sáng và tối, khi tắt ảnh | Người dùng, ở EN-7 |
| N13 | Test không gửi thư nào ra ngoài. Thiếu biến `EOS_NOTIFY_MODE` thì không gửi | Tự động |
| N14 | 7 ngày gửi thật: 0 thư trùng, 0 thư sai giờ yên lặng, OTP vẫn hoạt động | Cloud |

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
