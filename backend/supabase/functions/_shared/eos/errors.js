// Ánh xạ lỗi an toàn: không bao giờ trả thông điệp/chi tiết/SQL/stack của Postgres cho client.
// Mỗi lỗi công khai có: HTTP status, mã ổn định (code), lớp retry (gợi ý cho client) và thông điệp tiếng Việt.

export class ApiError extends Error {
  constructor(status, code, { retry = 'never', field, headers, extra } = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.retry = retry;
    this.field = field;
    this.headers = headers || {};
    this.extra = extra;
  }
}

export const MESSAGES = {
  auth_required: 'Cần đăng nhập để dùng chức năng này.',
  auth_invalid: 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.',
  auth_expired: 'Phiên đăng nhập đã hết hạn. Đang làm mới hoặc cần đăng nhập lại.',
  consent_required: 'Chưa có đồng ý đồng bộ cho loại dữ liệu này. Dữ liệu vẫn được giữ trên thiết bị.',
  device_revoked: 'Thiết bị này đã bị thu hồi quyền đồng bộ. Dữ liệu trên máy vẫn được giữ nguyên.',
  device_not_registered: 'Thiết bị chưa được đăng ký với tài khoản này.',
  resync_required: 'Dữ liệu trên máy chủ đã được xoá toàn bộ. Cần xác nhận trước khi đồng bộ tiếp.',
  batch_id_conflict: 'Mã lô đã được dùng cho nội dung khác. Cần kiểm tra lại hàng đợi đồng bộ.',
  too_many_devices: 'Tài khoản đã có tối đa 20 thiết bị. Hãy thu hồi thiết bị cũ.',
  export_restart_required: 'Dữ liệu đã thay đổi thế hệ trong lúc xuất. Hãy bắt đầu xuất lại.',
  payload_too_large: 'Dữ liệu gửi lên quá lớn. Hãy chia nhỏ lô.',
  invalid_request: 'Yêu cầu không hợp lệ.',
  invalid_json: 'Nội dung gửi lên không phải JSON hợp lệ.',
  unsupported_media_type: 'Chỉ chấp nhận application/json.',
  not_found: 'Không tìm thấy.',
  gone: 'Bản ghi đã bị xoá trên máy chủ.',
  method_not_allowed: 'Phương thức không được hỗ trợ.',
  rate_limited: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.',
  service_unavailable: 'Máy chủ tạm thời không phản hồi. Dữ liệu được giữ lại để thử lại sau.',
  not_enabled: 'Chức năng này chưa được bật trên máy chủ.',
  internal_error: 'Đã xảy ra lỗi máy chủ. Dữ liệu được giữ lại để thử lại sau.',
};

// eos:<mã> (message của exception trong hàm DB) → lỗi công khai.
const EOS_MAP = {
  'eos:not_authenticated': [401, 'auth_required', 'reauth'],
  'eos:consent_required': [403, 'consent_required', 'consent'],
  'eos:device_revoked': [403, 'device_revoked', 'never'],
  'eos:device_not_registered': [403, 'device_not_registered', 'register_device'],
  'eos:resync_required': [409, 'resync_required', 'resync'],
  'eos:batch_id_conflict': [409, 'batch_id_conflict', 'diagnose'],
  'eos:too_many_devices': [409, 'too_many_devices', 'user_action'],
  'eos:export_generation_changed': [409, 'export_restart_required', 'restart_export'],
  'eos:test_email_limit': [429, 'test_email_limit', 'never'],
  'eos:batch_too_large': [413, 'payload_too_large', 'split'],
};

// Theo SQLSTATE, KHÔNG theo câu thông báo (phụ thuộc lc_messages của máy chủ). 55P03 = hết thời gian chờ khoá (CX-FS-03 / G1-FINAL-F02);
// 57P05 / 25P03 / 25P04 = máy chủ đóng phiên/giao dịch vì quá hạn. Giao dịch đã rollback → gửi lại cùng batchId là an toàn.
const TRANSIENT_SQLSTATE = new Set(['57014', '40001', '40P01', '55P03', '57P01', '57P02', '57P03', '57P05', '25P03', '25P04', '53300', '08000', '08003', '08006', '08001', '08004']);
const TRANSIENT_NODE = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);

// Chuyển lỗi bất kỳ (pg, mạng, ApiError) thành ApiError an toàn. Không giữ message gốc.
export function toApiError(err) {
  if (err instanceof ApiError) return err;
  const msg = typeof err?.message === 'string' ? err.message : '';
  const eosCode = /^eos:[a-z_]+/.exec(msg)?.[0];
  if (eosCode && EOS_MAP[eosCode]) {
    const [status, code, retry] = EOS_MAP[eosCode];
    return new ApiError(status, code, { retry, extra: { sqlstate: err.code } });
  }
  const st = err?.code;
  if (st === '22023' || st === '22P02' || st === '23514' || st === '23502' || st === '22007' || st === '22008' || st === '22001') {
    return new ApiError(400, 'invalid_request', { retry: 'never', extra: { sqlstate: st, reason: eosCode ? eosCode.slice(4) : undefined } });
  }
  if (st === '42501') return new ApiError(403, 'forbidden_operation', { retry: 'never', extra: { sqlstate: st } });
  if (TRANSIENT_SQLSTATE.has(st) || TRANSIENT_NODE.has(st) || /timeout|terminat|Connection/i.test(msg)) {
    return new ApiError(503, 'service_unavailable', { retry: 'backoff', headers: { 'Retry-After': '30' }, extra: { sqlstate: st } });
  }
  return new ApiError(500, 'internal_error', { retry: 'backoff', extra: { sqlstate: typeof st === 'string' && /^[0-9A-Z]{5}$/.test(st) ? st : undefined } });
}

MESSAGES.forbidden_operation = 'Không có quyền thực hiện thao tác này.';
MESSAGES.test_email_limit = 'Bạn đã gửi thử 3 lần trong 24 giờ. Mai thử lại nhé.';
MESSAGES.time_in_quiet = 'Có giờ gửi rơi vào giờ yên lặng. Hãy đổi một trong hai rồi lưu lại.';
