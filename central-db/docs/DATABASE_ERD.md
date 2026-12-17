# DATABASE ERD — ENGLISH OS Central Database v0.1.0

Sơ đồ quan hệ (Mermaid). Đường liền = khoá ngoại thật trong DB. Đường đứt `..` = **liên kết mềm** (tham chiếu do client sinh, không FK — dữ liệu
offline-first có thể đến lệch thứ tự). Mọi khoá chính bắt đầu bằng `user_id`.

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "id = user_id (cascade)"
  PROFILES ||--o{ DEVICES : "user_id"
  PROFILES ||--o{ CONSENT_RECORDS : "user_id (chỉ-thêm)"
  DEVICES |o--o{ CONSENT_RECORDS : "device_id (set null)"
  PROFILES ||--o{ LEARNING_SESSIONS : "user_id"
  DEVICES |o--o{ LEARNING_SESSIONS : "source_device_id"
  LEARNING_SESSIONS ||--o{ LEARNING_SESSION_INSTANCES : "(user_id, session_id) cascade"
  LEARNING_SESSION_INSTANCES ||--o{ LEARNING_TIME_INTERVALS : "(user_id, session_id, instance_id) cascade"
  PROFILES ||--o{ LEARNING_EVENTS : "user_id"
  DEVICES ||--o{ LEARNING_EVENTS : "(user_id, device_id)"
  LEARNING_SESSIONS |o..o{ LEARNING_EVENTS : "session_id (mềm)"
  PROFILES ||--o{ EXAM_RESULTS : "user_id"
  LEARNING_SESSIONS |o..o| EXAM_RESULTS : "result_id ↔ external_result_id (mềm)"
  PROFILES ||--o{ LEARNING_NOTES : "user_id"
  LEARNING_SESSIONS |o..o{ LEARNING_NOTES : "session_id (mềm)"
  PROFILES ||--o{ REVIEW_ITEMS : "user_id"
  LEARNING_SESSIONS |o..o{ REVIEW_ITEMS : "session_id (mềm)"
  PROFILES ||--o{ KNOWLEDGE_ENTRIES : "user_id"
  PROFILES ||--o{ KNOWLEDGE_TAGS : "user_id"
  KNOWLEDGE_ENTRIES ||--o{ KNOWLEDGE_ENTRY_TAGS : "(user_id, knowledge_id) cascade"
  KNOWLEDGE_TAGS ||--o{ KNOWLEDGE_ENTRY_TAGS : "(user_id, tag_id) cascade"
  PROFILES ||--o{ SYNC_BATCHES : "user_id"
  DEVICES ||--o{ SYNC_BATCHES : "(user_id, device_id) cascade"
  SYNC_BATCHES ||--o{ SYNC_RECEIPTS : "(user_id, batch_id) cascade"
  PROFILES ||--o{ DATA_TOMBSTONES : "user_id"
  PROFILES |o--o{ PRIVACY_REQUESTS : "user_id (set null khi xoá tài khoản)"

  PROFILES {
    uuid user_id PK
    text timezone "IANA, mặc định Asia/Ho_Chi_Minh"
    int data_generation "tăng khi xoá toàn bộ"
  }
  DEVICES {
    uuid device_id PK "máy chủ sinh"
    uuid user_id FK
    text extension_version
    timestamptz revoked_at
  }
  CONSENT_RECORDS {
    uuid consent_id PK
    text consent_type "5 loại"
    text status "granted|revoked"
    text policy_version
    bigint record_seq
  }
  LEARNING_SESSIONS {
    uuid user_id PK
    uuid session_id PK
    text kind
    text status
    text result_id "STUDY4, chuỗi"
    bigint visible_ms
    int revision
  }
  LEARNING_SESSION_INSTANCES {
    uuid user_id PK
    uuid session_id PK
    uuid instance_id PK
    bool has_intervals
  }
  LEARNING_TIME_INTERVALS {
    text interval_kind PK "visible|focus"
    timestamptz starts_at PK
    timestamptz ends_at
  }
  LEARNING_EVENTS {
    uuid user_id PK
    uuid event_id PK "= idempotency_key"
    uuid session_id
    int sequence
    text event_type
    jsonb payload "kiểm tra, có giới hạn"
    text content_hash
    timestamptz client_ts
    timestamptz received_at
  }
  EXAM_RESULTS {
    uuid user_id PK
    uuid result_uid PK
    text source_namespace "study4|manual"
    text external_result_id "unique / người dùng"
    text origin
    jsonb summary
  }
  KNOWLEDGE_ENTRIES {
    uuid user_id PK
    uuid knowledge_id PK
    text type
    text title_key "cột sinh"
    text origin "chỉ user"
  }
  SYNC_BATCHES {
    uuid user_id PK
    uuid batch_id PK
    text request_hash
    timestamptz expires_at
  }
  SYNC_RECEIPTS {
    int item_index PK
    text outcome
    text reason
  }
  DATA_TOMBSTONES {
    text entity_type PK
    text entity_key PK
  }
```

View thống kê (security_invoker, đọc các bảng trên theo quyền người gọi): `v_consent_current`, `v_time_intervals_by_day`, `v_time_union_by_day`,
`v_learning_time_daily/weekly/monthly`, `v_time_completeness`, `v_completed_exam_sessions`, `v_practice_accuracy`, `v_practice_accuracy_summary`,
`v_review_activity_daily`, `v_knowledge_added_daily`, `v_error_category_frequency`, `v_knowledge_duplicates`.

Bảng hệ thống không có quan hệ: `db_meta`. Schema đầy đủ máy-đọc-được: `schema/eos_schema.json`, DDL: `schema/eos_schema.sql`.
