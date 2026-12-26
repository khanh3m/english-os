# Phase 08 — Source Registry

Bản 1 · Ngày đọc điều khoản và thử feed: **2026-12-26** · Chờ PO duyệt (D26).

**Cách đọc.** "Đã đọc" nghĩa là tôi đã mở trang chính thức và đọc câu chữ liên quan. Cột "Dùng gì" chỉ dựa vào câu chữ đó. Đây không phải tư vấn pháp lý. Điều khoản có thể đổi, nên xem lại mỗi quý.

## 1. Nhóm A — Lấy tự động, chỉ hiện tiêu đề, nguồn, ngày và link

Điều khoản đã đọc; feed mở được, không cần đăng nhập, `robots.txt` cho phép.

| Nguồn | Điều khoản đã đọc (trích) | Sau này thương mại | Feed đã chạy thử |
|---|---|---|---|
| **The Conversation** ([quy định](https://theconversation.com/us/republishing-guidelines)) | CC BY-ND. "Extracts: you can run the first few lines or paragraphs" kèm link. "You can't systematically republish all of our articles." | Link: không thấy hạn chế. Đăng lại: "Commercial, non-journalism usage: license fees may apply" → **phải hỏi trước** | `/us/business`, `/uk/business`, `/au/business`, `/us/technology`, `/uk/technology` + `/articles.atom`; chủ đề `marketing-13`, `advertising-738`, `consumers-632`, `finance-433`, `stock-markets-13552`, `financial-markets-621`, `fonts-7579` |
| **Global Voices** ([quy định](https://globalvoices.org/about/global-voices-attribution-policy/)) | CC BY: "for any purpose, even commercially"; ghi nguồn. Ảnh, video của bên khác phải xin riêng | **Phù hợp** | `/-/topics/economics-business/feed/`, `/-/topics/technology/feed/`. Phải cách nhau 10 giây |
| **Our World in Data** ([FAQ](https://ourworldindata.org/faqs)) | "You can republish or reproduce our writing… for free and without permission", ghi nguồn, không sửa bài. Trang bài mẫu gắn CC BY 4.0. Dữ liệu bên thứ ba theo giấy phép riêng | **Phù hợp** | `/atom.xml`, `/atom-data-insights.xml` |
| **MIT News** ([điều khoản](https://news.mit.edu/terms-of-use)) | "offers RSS feeds for syndication purposes"; đăng lại phải kèm dòng ghi nguồn theo mẫu. Ảnh CC BY-NC-ND | Link: phù hợp. Điều khoản không nói rõ việc đăng lại chữ cho mục đích thương mại → **chưa kết luận**. Không dùng ảnh | `/rss/research`, `/rss/topic/economics`, `/rss/topic/business`, `/rss/topic/architecture` |
| **NASA** ([quy định](https://www.nasa.gov/nasa-brand-center/images-and-media/)) | Nội dung "generally are not subject to copyright in the United States"; ghi nguồn; không ngụ ý NASA bảo trợ. Phần của bên thứ ba thì không | **Phù hợp**, có điều kiện trên | `/technology/feed/` |
| **NIST** ([bản quyền](https://www.nist.gov/copyrights-disclaimers)) | "considered public information and may be distributed or copied", trừ phần có ghi bản quyền | **Phù hợp** | `/blogs/taking-measure/rss.xml` |

## 2. Nhóm B — Chọn tay vào bộ bền vững

Điều khoản đã đọc. Không có feed phù hợp, hoặc feed không còn bài mới.

| Nguồn | Điều khoản đã đọc (trích) | Sau này thương mại | Vì sao chọn tay |
|---|---|---|---|
| **VOA Learning English** ([yêu cầu nội dung](https://learningenglish.voanews.com/p/6861.html), [điều khoản](https://learningenglish.voanews.com/p/6021.html)) | "in the public domain… for educational and commercial purposes, with credit". Chỉ phần do VOA tự làm; AP, Reuters, AFP bị loại trừ | **Phù hợp** với bài do VOA viết. Bài mẫu có **ảnh AFP** → không lấy ảnh | Podcast **dừng từ 2025-03-31** |
| **CFPB** ([chính sách](https://www.consumerfinance.gov/privacy/website-privacy-policy/)) | "in the public domain and you may reproduce, publish, or otherwise use it" | **Phù hợp** | Feed blog rỗng; feed thông cáo khô khan |
| **Federal Reserve** ([điều khoản](https://www.federalreserve.gov/disclaimer.htm)) | "in the public domain and may be copied"; cho phép link, **cấm đặt trong khung** | **Phù hợp** | Feed là thông cáo và nghiên cứu, quá khó |
| **SBA** ([chính sách](https://www.sba.gov/about-sba/open-government/about-the-sba-gov-website/)) | "in the public domain… may be freely distributed and copied"; link không cần xin phép | **Phù hợp** | Feed 30 ngày chỉ có 1 bài, thiên về thông cáo |
| **Digital.gov** ([chính sách](https://digital.gov/policies)) | "Most material… is free of copyright and may be copied and distributed without permission" | **Phù hợp** | Không tìm thấy feed; 63 bài hướng dẫn |

## 3. Nhóm C — Chưa dùng, còn câu hỏi

| Nguồn | Vướng gì | Cần gì |
|---|---|---|
| **Interaction Design Foundation** | Feed công khai và rất đều (20 bài trong 8 ngày), **nhưng** [điều khoản](https://ixdf.org/about/terms-of-use) cấm "Copy, distribute, or disclose any part of the Services by automated or non-automated 'scraping'". Hai bài mới tôi mở **không ghi** giấy phép CC; bài cũ thì có | Hỏi bằng email (mẫu ở §7). Đây là nguồn mạnh nhất cho thiết kế nếu được đồng ý |
| **Smashing Magazine** | Feed mở, ghi "All rights reserved". Chưa tìm thấy trang nói về dùng feed hoặc link | Hỏi, hoặc bỏ |
| **YouTube** | `robots.txt` **cấm** lấy `/feeds/videos.xml` tự động. [Chính sách](https://developers.google.com/youtube/terms/developer-policies) cấm scraping, cấm tách âm thanh; dữ liệu API giữ tối đa 30 ngày | Chỉ **chọn tay** link video từ kênh chính thức. Không tự động |
| **St. Louis Fed** | Máy chủ không trả lời từ môi trường này (3 lần) | Đọc bằng trình duyệt thường nếu PO muốn |
| **BBC, Guardian** | Công cụ của tôi không được phép mở | **Chưa kết luận** |
| **HubSpot, Investopedia, Creative Bloq, ScienceDaily** | Không kiểm trong WP0 | **Chưa kết luận** |

## 4. Nhóm D — Loại

| Nguồn | Lý do |
|---|---|
| **TED** | [Chính sách](https://www.ted.com/about/our-organization/our-policies-terms/ted-talks-usage-policy): NC gồm cả app có quảng cáo; công ty muốn nhúng **hoặc đặt link** trong bối cảnh khác phải gửi yêu cầu. Không hợp D28 |
| **IBL News** | Ghi CC BY 4.0, nhưng feed gồm nhiều bản tin có vẻ tổng hợp từ báo khác (vd "'He's exploiting Trump': Analyst…"). Không rõ họ có quyền cấp phép phần đó hay không |
| Feed chính của NASA, NIST IT, Fed, CFPB | Nhiều ảnh thiên văn, thông báo sự kiện, thông cáo pháp quy; không hợp học tiếng Anh nhẹ nhàng |

## 5. Nguồn theo chủ đề

Số bài đếm trên các feed thử ngày 2026-12-26, đã bỏ trùng. Nhiều feed chỉ trả 10–50 bài nên con số là **mức tối thiểu**. Số này chưa lọc theo độ phù hợp.

| Chủ đề | Bài 7 ngày | Bài 30 ngày | Nguồn tự động | Bộ bền vững | Kết luận |
|---|---|---|---|---|---|
| Kinh tế | 11 | 91 | The Conversation, Global Voices, Our World in Data, MIT | Our World in Data, Fed | **Đủ** |
| Công nghệ | 7 | 64 | The Conversation, NIST, NASA, Global Voices | Digital.gov | **Đủ** |
| Khoa học | 16 | 98 | MIT, The Conversation, NASA, Our World in Data | Podcast NASA | **Đủ** |
| Marketing | 2 | 15 | **Chỉ The Conversation** | SBA, Digital.gov | **Đủ cho 3–4 bài mỗi tuần**; phụ thuộc một nguồn |
| Tài chính | 1 | 7 | The Conversation; phần còn lại là thông cáo CFPB | CFPB, Fed | **Yếu**: bộ bền vững là chính |
| Thiết kế | 1 | 7 | The Conversation (font chữ), MIT (kiến trúc) | Digital.gov, The Conversation | **Yếu nhất**: đọc tiêu đề thì chỉ 1–2 bài thật sự về thiết kế |

Các dòng 7 và 30 ngày của tài chính gồm cả thông cáo CFPB, dù nguồn này không nằm trong nhóm A.

## 6. Bộ bền vững khởi đầu

Mọi link dưới đây đều mở được ngày 2026-12-26, không thấy tường phí hay yêu cầu đăng nhập. Số từ và cấp lớp do máy tính (công thức Flesch–Kincaid, theo lớp học ở Mỹ, **không phải** CEFR). Người biên tập vẫn cần đọc trước khi dùng.

| Chủ đề | Bài | Số từ | Cấp lớp |
|---|---|---|---|
| Marketing | [Manage your business (mục Marketing and sales) — SBA](https://www.sba.gov/counseling/manage-your-business/#marketing-and-sales) | 7.091 cả trang | 10,5 |
| Marketing | [Start a small business (mục Market research) — SBA](https://www.sba.gov/counseling/plan-your-business/#market-research) | 4.638 cả trang | 9,9 |
| Marketing | [An introduction to content — Digital.gov](https://digital.gov/resources/an-introduction-to-content) | 329 | 10,2 |
| Tài chính | [Building an emergency fund — CFPB](https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/) | 1.290 | 10,3 |
| Tài chính | [What is a credit score? — CFPB](https://www.consumerfinance.gov/ask-cfpb/what-is-a-credit-score-en-315/) | 274 | 11,0 |
| Tài chính | [What is the purpose of the Federal Reserve System? — Fed](https://www.federalreserve.gov/faqs/about_12594.htm) | 140 | 12,3 |
| Thiết kế | [How to conduct a usability test — Digital.gov](https://digital.gov/resources/how-conduct-usability-test) | 1.113 | 8,3 |
| Thiết kế | [An introduction to design systems — Digital.gov](https://digital.gov/resources/introduction-to-design-systems) | 533 | 10,9 |
| Thiết kế | [Deceptive design — Digital.gov](https://digital.gov/resources/deceptive-design-how-to-identify-and-combat-consequence-design) | 419 | 11,3 |
| Thiết kế | [Kerning, spacing, leading — The Conversation](https://theconversation.com/kerning-spacing-leading-the-invisible-art-of-typography-19699) | 857 | 11,5 |

**Nghe và shadowing.** Trang có cả âm thanh lẫn chữ:

| Mức | Bài | Số từ | Cấp lớp |
|---|---|---|---|
| Dễ | [How to 'Dish Up' Something Good — VOA](https://learningenglish.voanews.com/a/how-to-dish-up-something-good/7980848.html) | 355 | 4,6 |
| Dễ | [Sometimes We 'Spread Ourself Too Thin' — VOA](https://learningenglish.voanews.com/a/sometimes-we-spread-ourself-too-thin-/7940837.html) | 341 | 5,9 |
| Dễ | ['Kicking Off' a New Year — VOA](https://learningenglish.voanews.com/a/kicking-off-a-new-year/7922042.html) | 784 | 6,6 |
| Vừa | [Knee Jerk and Gut Reactions — VOA](https://learningenglish.voanews.com/a/knee-jerk-when-you-are-not-in-control-/7937763.html) | 441 | 6,8 |
| Vừa | [The Importance of Being 'Dialed In' — VOA](https://learningenglish.voanews.com/a/the-importance-of-being-dialed-in-/7979814.html) | 461 | 8,3 |
| Khá | [Explore Roman's First Images — podcast NASA](https://www.nasa.gov/podcasts/curious-universe/explore-romans-first-images/) | 4.774 | 7,4 |
| Khá | [What Voyager Teaches Us — podcast NASA](https://www.nasa.gov/podcasts/curious-universe/voyager-one-light-day/) | 5.242 | 7,9 |
| Khá | [How Machine Learning Helps Build Moon Maps — podcast NASA](https://www.nasa.gov/podcasts/curious-universe/how-machine-learning-helps-build-moon-maps/) | 5.213 | 9,8 |

Nhạc hoặc đoạn trích của bên thứ ba trong podcast NASA có thể có bản quyền riêng. Mở trang gốc thì không vướng; muốn phát trong app phải kiểm từng tập.

## 7. Mẫu email hỏi quyền (PO gửi nếu đồng ý)

> Subject: Linking to your articles from a free English-learning site
>
> Hello, I run a small English-learning project for Vietnamese learners. I would like to read your public RSS feed once a day and show the article title, your name, the date and a link to the original page. We would not copy text or images. The project is free today and may become commercial later. Is this acceptable under your terms, and is there a credit format you prefer? Thank you.

Gửi cho: Interaction Design Foundation, Smashing Magazine. Khi muốn hiện đoạn trích thương mại: The Conversation.
