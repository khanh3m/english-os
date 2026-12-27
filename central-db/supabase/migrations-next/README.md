# Migration chờ, chưa thuộc gói phát hành nào

`remote.mjs`, `db.mjs` và gói G1 chỉ đọc `../migrations/`. File ở đây **không bao giờ** được áp cùng G1.

Sau khi G1-B đạt và PO duyệt EM1: chuyển file sang `../migrations/`, cập nhật bảng trạng thái DB trong `remote.mjs`, `remote-deploy.mjs` và các test đang ghim 17 migration.

Thử ở local: `node scripts/db.mjs reset --db eos_x`, rồi áp thư mục này như `backend/tests/notify-helpers.js`.
