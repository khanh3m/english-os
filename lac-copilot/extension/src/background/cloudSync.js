/*
 * LAC AI Copilot — CloudSync (v0.3.0): điều phối đồng bộ với ENGLISH OS backend (eos-api trên Supabase Edge Functions).
 *
 * Mặc định TẮT: chưa cấu hình / chưa đăng nhập / chưa bật đồng ý → không có bất kỳ yêu cầu mạng nào, dữ liệu chỉ ở trên máy.
 * Một lượt chạy (run):
 *   1. kiểm tra điều kiện (cấu hình, quyền host, phiên đăng nhập, thiết bị, không tạm dừng, có đồng ý);
 *   2. GET /v1/sync/status → phát hiện thiết bị bị thu hồi, đồng ý bị thu hồi ở nơi khác, xoá toàn bộ (EOS10);
 *   3. đẩy event theo lô BỀN (SyncEngine.syncDurable);
 *   4. đẩy ảnh chụp thực thể (session/result cần đồng ý hoạt động; note/review_item/knowledge cần đồng ý kiến thức) kèm baseRevision;
 *   5. kéo thay đổi note/review_item/knowledge + bia mộ theo con trỏ tăng dần → áp dụng KHÔNG ghi đè thay đổi cục bộ (xung đột → người dùng chọn).
 * Không last-write-wins. Không tự xoá dữ liệu cục bộ. Không gửi bản ghi của cửa sổ tài khoản khác.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('../shared/constants.js');
  const U = LAC.Util || require('../shared/util.js');
  const P = LAC.SyncPolicy || require('./syncPolicy.js');
  const KM = LAC.KnowledgeModel || require('../shared/knowledgeModel.js');

  const POLICY_VERSION = 'lac-sync-2026-12';
  const PULL_TYPES = Object.freeze(['note', 'review_item', 'knowledge']);
  const PUSH_ORDER = Object.freeze(['session', 'result', 'note', 'review_item', 'knowledge']);
  const CONFLICT_REASONS = Object.freeze([
    'revision_required', 'revision_conflict', 'stale_snapshot', 'deleted_on_server', 'status_regression', 'duplicate_knowledge', 'remote_changed',
  ]);
  const CONSENT_TYPE = Object.freeze({ activity: 'remote_sync_activity', knowledge: 'remote_sync_knowledge' });
  const MAX_EVENT_BATCHES_PER_RUN = 20;
  const MAX_ENTITY_BATCHES_PER_RUN = 10;
  const MAX_PULL_PAGES_PER_RUN = 20;

  // Nhãn trạng thái (side panel + trang ENGLISH OS) — tiếng Việt, không hiện "xanh" chỉ vì đã đăng nhập.
  const STATE_LABELS = Object.freeze({
    local_only: 'Chỉ lưu trên thiết bị',
    signed_out: 'Chưa đăng nhập',
    connecting: 'Đang kết nối',
    syncing: 'Đang đồng bộ',
    synced: 'Đã đồng bộ',
    offline: 'Đang ngoại tuyến',
    pending: 'Có dữ liệu chờ đồng bộ',
    conflict: 'Cần xử lý xung đột',
    paused: 'Đã tạm dừng đồng bộ',
    reauth: 'Cần đăng nhập lại',
  });

  // Thông điệp lỗi an toàn (không chứa token, không chứa nội dung học tập).
  const ERROR_MESSAGES = Object.freeze({
    network: 'Không kết nối được máy chủ. Dữ liệu vẫn được giữ trên máy và sẽ gửi lại sau.',
    offline: 'Đang ngoại tuyến. Dữ liệu vẫn được giữ trên máy.',
    rate_limited: 'Máy chủ yêu cầu chờ một lúc trước khi gửi tiếp.',
    service_unavailable: 'Máy chủ tạm thời không phản hồi. Sẽ thử lại sau.',
    internal_error: 'Máy chủ gặp lỗi. Dữ liệu được giữ lại để thử lại sau.',
    auth_required: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
    auth_invalid: 'Phiên đăng nhập không hợp lệ. Hãy đăng nhập lại.',
    consent_required: 'Chưa bật đồng ý đồng bộ cho loại dữ liệu này.',
    device_revoked: 'Thiết bị này đã bị thu hồi quyền đồng bộ. Dữ liệu trên máy vẫn được giữ nguyên.',
    device_not_registered: 'Thiết bị chưa được đăng ký với tài khoản.',
    too_many_devices: 'Tài khoản đã có tối đa 20 thiết bị. Hãy thu hồi một thiết bị cũ.',
    resync_required: 'Dữ liệu trên máy chủ đã được xoá toàn bộ.',
    batch_id_conflict: 'Phát hiện mã lô trùng; lô đã được tạo lại.',
    payload_too_large: 'Lô dữ liệu quá lớn; đã chia nhỏ để gửi lại.',
    not_configured: 'Chưa cấu hình máy chủ đồng bộ.',
    permission_missing: 'Chưa cấp quyền truy cập máy chủ đồng bộ cho extension.',
    invalid_url: 'Địa chỉ máy chủ không hợp lệ (chỉ chấp nhận https://<mã-dự-án>.supabase.co hoặc máy chủ thử nghiệm cục bộ).',
    invalid_key: 'Khoá publishable không hợp lệ.',
    secret_key_rejected: 'Đây là khoá BÍ MẬT. Không bao giờ dán khoá bí mật/service-role vào extension.',
    invalid_email: 'Email không hợp lệ.',
    invalid_code: 'Mã xác nhận gồm 6 chữ số.',
    otp_expired: 'Mã đã hết hạn hoặc không đúng. Hãy yêu cầu mã mới.',
    account_mismatch: 'Phiên làm mới thuộc tài khoản khác. Đã đăng xuất để an toàn.',
    export_restart_required: 'Dữ liệu trên máy chủ thay đổi trong lúc xuất; đang xuất lại từ đầu.',
    not_enabled: 'Chức năng này chưa được bật trên máy chủ.',
  });

  function errInfo(e) {
    const code = (e && e.code) || 'error';
    return { code, retry: (e && e.retry) || null, message: ERROR_MESSAGES[code] || 'Đã xảy ra lỗi khi đồng bộ. Dữ liệu vẫn được giữ trên máy.' };
  }

  /** RemoteAdapter: hợp đồng giống LocalOnlyAdapter, gửi lô event tới /v1/sync/events. */
  class RemoteAdapter {
    constructor(api) {
      this.id = 'remote';
      this.api = api;
    }
    async isAvailable() {
      return true;
    }
    push({ batchId, deviceId, events }) {
      return this.api.request('POST', '/v1/sync/events', { deviceId, batchId, events });
    }
  }

  class CloudSync {
    constructor({ db, storage, queue, store, auth, api, engine, batches, exclusive, now, random, onChange } = {}) {
      this.db = db;
      this.storage = storage;
      this.queue = queue;
      this.store = store;
      this.auth = auth;
      this.api = api;
      this.engine = engine;
      this.batches = batches;
      this.exclusive = exclusive || ((fn) => fn());
      this.now = now || (() => Date.now());
      this.random = random || Math.random;
      this.onChange = onChange || (() => {});
      this.adapter = new RemoteAdapter(api);
      this.running = null;
      this.phase = null; // 'connecting' | 'syncing' | null
      this.entitySplit = {};
    }

    // ================================================================ trạng thái
    async _session() {
      return (await this.auth.session()) || null;
    }

    async _account(userId) {
      return (await this.store.account(userId)) || null;
    }

    async _windows() {
      return (await this.store.get('windows')) || [];
    }

    async windowCtx(userId, account) {
      const a = account || (await this._account(userId)) || {};
      return {
        accountId: userId,
        windows: await this._windows(),
        includeHistory: a.includeHistory === true,
        generationCutoff: Number.isFinite(a.generationCutoff) ? a.generationCutoff : null,
        consent: { activity: !!(a.consent && a.consent.activity), knowledge: !!(a.consent && a.consent.knowledge) },
        // v0.4.0: phiên bản Knowledge máy chủ lưu được (GET /v1/sync/status → capabilities, DB ≥ 0011). Không có → coi là 1.2.0.
        serverKnowledgeSchema: (a.serverCaps && a.serverCaps.knowledgeSchema) || '1.2.0',
      };
    }

    /**
     * Có được kéo knowledge không (v0.4.0). DB ≥ 0011 lưu trường 1.3 nhưng đường kéo 3 tham số (backend 0.1) chỉ trả phép chiếu
     * 1.2 cho client cũ → client 1.3 KHÔNG kéo knowledge cho tới khi backend báo knowledgePull = 'client_schema' (WP4), tránh
     * chèn bản ghi thiếu origin/provenance thật. Máy chủ DB < 0011 chỉ có dữ liệu 1.2 → kéo như cũ (mergePulled giữ trường 1.3).
     */
    static knowledgePullAllowed(caps) {
      const c = caps || {};
      if (KM.compareVersion(c.knowledgeSchema || '1.2.0', KM.SCHEMA_V13) < 0) return true;
      return c.knowledgePull === 'client_schema';
    }

    async _openWindow(userId, scope) {
      await this.store.update('windows', (ws) => {
        const list = Array.isArray(ws) ? ws.slice() : [];
        if (!list.some((w) => w.accountId === userId && w.scope === scope && w.to == null)) list.push({ accountId: userId, scope, from: this.now(), to: null });
        return list;
      }, () => []);
    }

    async _closeWindows(userId, scope) {
      await this.store.update('windows', (ws) => (Array.isArray(ws) ? ws : []).map((w) => (
        w.accountId === userId && w.to == null && (!scope || w.scope === scope) ? { ...w, to: this.now() } : w
      )), () => []);
    }

    /** Ảnh trạng thái cho UI (không chứa token; email chỉ ở dạng che). */
    async status() {
      const cfg = await this.auth.config();
      const s = await this._session();
      const reauth = await this.store.get('reauthRequired');
      const permission = cfg ? await this.auth.hasPermission(cfg.supabaseUrl).catch(() => false) : false;
      const out = {
        configured: !!cfg, supabaseUrl: cfg ? cfg.supabaseUrl : null, permission, signedIn: !!s, emailMasked: s ? s.emailMasked : null,
        userId: s ? s.userId : null, account: null, pending: null, conflicts: 0, lastRun: null, notice: null, exportJob: null,
      };
      const exp = await this.store.get('export');
      if (exp) out.exportJob = { status: exp.status, startedAt: exp.startedAt, finishedAt: exp.finishedAt || null, progress: exp.progress || null, error: exp.error || null };
      if (s) {
        const a = (await this._account(s.userId)) || {};
        out.account = {
          deviceId: a.deviceId || null, deviceLabel: a.deviceLabel || null, consent: { activity: !!(a.consent && a.consent.activity), knowledge: !!(a.consent && a.consent.knowledge) },
          includeHistory: !!a.includeHistory, paused: !!a.paused, deviceRevoked: !!a.deviceRevoked, generationCutoff: a.generationCutoff || null,
        };
        out.lastRun = a.lastRun || null;
        out.notice = a.notice || null;
        out.conflicts = (await this.db.getAllByIndex('conflicts', 'byAccount', s.userId)).length;
        out.pending = await this.pendingCounts(s.userId, a);
      }
      out.state = this._state(out, reauth);
      out.label = STATE_LABELS[out.state];
      return out;
    }

    _state(st, reauth) {
      if (!st.configured) return 'local_only';
      if (!st.signedIn) return reauth ? 'reauth' : 'signed_out';
      const a = st.account || {};
      if (this.phase === 'connecting') return 'connecting';
      if (a.deviceRevoked || a.paused) return 'paused';
      if (!a.consent.activity && !a.consent.knowledge) return 'local_only';
      if (!st.permission) return 'paused';
      if (this.phase === 'syncing') return 'syncing';
      const lr = st.lastRun || {};
      if (lr.state === 'reauth') return 'reauth';
      if (lr.state === 'offline') return 'offline';
      if (st.conflicts > 0) return 'conflict';
      if (st.pending && st.pending.total > 0) return 'pending';
      if (lr.state === 'ok') return 'synced';
      return 'pending';
    }

    /** Đếm bản ghi ĐỦ ĐIỀU KIỆN nhưng chưa có biên nhận (event + thực thể); bản ghi chỉ-trên-máy được đếm riêng. */
    async pendingCounts(userId, account) {
      const ctx = await this.windowCtx(userId, account);
      const any = ctx.consent.activity || ctx.consent.knowledge;
      const out = { events: 0, entities: 0, localOnly: 0, dead: 0, total: 0 };
      if (!any) return out;
      const SS = C.SyncStatus;
      for (const st of [SS.PENDING, SS.FAILED, SS.INFLIGHT]) {
        for (const e of await this.db.getAllByIndex('events', 'bySyncStatus', st)) {
          if (P.eventDecision(ctx, e).eligible) out.events++;
          else if (e.eventType !== 'HEARTBEAT') out.localOnly++;
        }
      }
      out.dead = await this.db.count('events', 'bySyncStatus', SS.DEAD);
      for (const type of PUSH_ORDER) out.entities += (await this._dirtyEntities(type, ctx, { countOnly: true })).length;
      out.total = out.events + out.entities;
      return out;
    }

    async _setRun(userId, run) {
      await this.store.updateAccount(userId, (a) => ({ ...a, lastRun: run }));
      this.onChange();
    }

    // ================================================================ cấu hình + đăng nhập
    async configure(cfg) {
      const c = await this.auth.setConfig(cfg);
      this.onChange();
      return { supabaseUrl: c.supabaseUrl, origin: c.supabaseUrl + '/*' };
    }

    async requestOtp(email) {
      return this.auth.requestOtp(email);
    }

    async verifyOtp(email, code, { deviceLabel } = {}) {
      const prev = await this._session();
      this.phase = 'connecting';
      this.onChange();
      try {
        if (prev) await this.signOut(); // không bao giờ để hai tài khoản chồng lên nhau
        const r = await this.auth.verifyOtp(email, code);
        await this.store.remove('reauthRequired');
        await this.store.updateAccount(r.userId, (a) => ({ ...a, lastRun: null }));
        const a = await this._account(r.userId);
        if (!a.deviceId || a.deviceRevoked) await this.registerDevice(deviceLabel || a.deviceLabel || defaultDeviceLabel(), r.userId);
        await this.refreshRemoteConsent(r.userId);
        return { ...r, firstSignInOnDevice: !prev };
      } finally {
        this.phase = null;
        this.onChange();
      }
    }

    /** Đăng xuất: dừng đồng bộ, xoá token; GIỮ dữ liệu cục bộ; lô đang mở giữ nguyên gắn với tài khoản cũ (không bao giờ gửi bằng tài khoản khác). */
    async signOut() {
      const s = await this._session();
      if (s) await this._closeWindows(s.userId);
      if (this.running) await this.running.catch(() => {});
      const r = await this.auth.signOut();
      this.onChange();
      return r;
    }

    // ================================================================ thiết bị
    async registerDevice(label, userId) {
      const uid = userId || (await this._requireSession()).userId;
      const clean = String(label || '').trim().slice(0, 60) || defaultDeviceLabel();
      const d = await this.api.request('POST', '/v1/devices', { label: clean, extensionVersion: C.EXTENSION_VERSION, schemaVersion: C.SCHEMA_VERSION });
      await this.store.updateAccount(uid, (a) => ({
        ...a, deviceId: d.deviceId, deviceLabel: d.label, deviceRevoked: false,
        dataGeneration: Number.isFinite(Number(d.dataGeneration)) ? Number(d.dataGeneration) : a.dataGeneration,
      }));
      this.onChange();
      return { deviceId: d.deviceId, label: d.label };
    }

    async devices() {
      await this._requireSession();
      return (await this.api.request('GET', '/v1/devices')).items || [];
    }

    async revokeDevice(deviceId) {
      const s = await this._requireSession();
      if (!U.isUuid(deviceId)) throw Object.assign(new Error('invalid'), { code: 'invalid_request' });
      const r = await this.api.request('POST', `/v1/devices/${deviceId}/revoke`, { reason: 'user_request' });
      const a = await this._account(s.userId);
      if (a && a.deviceId === deviceId) await this._markRevoked(s.userId);
      this.onChange();
      return r;
    }

    async _markRevoked(userId) {
      await this._closeWindows(userId);
      await this.store.updateAccount(userId, (a) => ({ ...a, deviceRevoked: true, notice: { kind: 'device_revoked', at: this.now() } }));
    }

    // ================================================================ đồng ý + tuỳ chọn
    async refreshRemoteConsent(userId) {
      const r = await this.api.request('GET', '/v1/consent');
      const granted = new Set((r.items || []).filter((c) => c.status === 'granted').map((c) => c.type));
      // Đồng ý ở máy chủ bị thu hồi (từ thiết bị khác) → tắt ở đây. Đồng ý được cấp ở thiết bị khác KHÔNG tự bật ở thiết bị này.
      for (const scope of ['activity', 'knowledge']) {
        if (!granted.has(CONSENT_TYPE[scope])) {
          const a = await this._account(userId);
          if (a && a.consent && a.consent[scope]) await this._applyConsentOff(userId, scope);
        }
      }
      return { activity: granted.has(CONSENT_TYPE.activity), knowledge: granted.has(CONSENT_TYPE.knowledge) };
    }

    async setConsent(scope, granted) {
      if (!CONSENT_TYPE[scope]) throw Object.assign(new Error('invalid'), { code: 'invalid_request' });
      const s = await this._requireSession();
      const a = await this._account(s.userId);
      await this.api.request('POST', '/v1/consent', {
        type: CONSENT_TYPE[scope], granted: !!granted, policyVersion: POLICY_VERSION, scope: { client: 'lac-copilot', extensionVersion: C.EXTENSION_VERSION },
        deviceId: a && a.deviceId ? a.deviceId : undefined,
      });
      if (granted) {
        await this.store.updateAccount(s.userId, (x) => ({ ...x, consent: { ...x.consent, [scope]: true } }));
        await this._openWindow(s.userId, scope);
      } else {
        await this._applyConsentOff(s.userId, scope);
      }
      this.onChange();
      return (await this._account(s.userId)).consent;
    }

    async _applyConsentOff(userId, scope) {
      await this.store.updateAccount(userId, (x) => ({ ...x, consent: { ...x.consent, [scope]: false } }));
      await this._closeWindows(userId, scope);
    }

    async setIncludeHistory(on) {
      const s = await this._requireSession();
      await this.store.updateAccount(s.userId, (a) => ({ ...a, includeHistory: !!on }));
      this.onChange();
    }

    async setPaused(on) {
      const s = await this._requireSession();
      await this.store.updateAccount(s.userId, (a) => ({ ...a, paused: !!on }));
      this.onChange();
    }

    /** Người dùng chủ động thử lại các event đã thành "dead" (sau 20 lần hoặc bị từ chối). */
    async retryDead() {
      const dead = await this.db.getAllByIndex('events', 'bySyncStatus', C.SyncStatus.DEAD);
      await this.db.write(dead.map((e) => ({ store: 'events', type: 'put', value: { ...e, syncStatus: C.SyncStatus.PENDING, syncAttempts: 0, nextAttemptAt: null } })));
      this.onChange();
      return dead.length;
    }

    async _requireSession() {
      const s = await this._session();
      if (!s) throw Object.assign(new Error('auth_required'), { code: 'auth_required', retry: 'reauth' });
      return s;
    }

    // ================================================================ một lượt đồng bộ
    run(reason) {
      if (!this.running) {
        this.running = this._run(reason).finally(() => {
          this.running = null;
          this.phase = null;
          this.onChange();
        });
      }
      return this.running;
    }

    async _run(reason) {
      const started = this.now();
      const cfg = await this.auth.config();
      if (!cfg) return { state: 'local_only', reason: 'not_configured' };
      const s = await this._session();
      if (!s) return { state: 'signed_out' };
      let a = await this._account(s.userId);
      if (!a || !a.consent || (!a.consent.activity && !a.consent.knowledge)) return { state: 'local_only', reason: 'no_consent' };
      if (a.paused) return { state: 'paused', reason: 'paused' };
      if (a.deviceRevoked) return { state: 'paused', reason: 'device_revoked' };
      if (!(await this.auth.hasPermission(cfg.supabaseUrl).catch(() => false))) return { state: 'paused', reason: 'permission_missing' };
      if (root.navigator && root.navigator.onLine === false) {
        const run = { at: started, state: 'offline', reason };
        await this._setRun(s.userId, run);
        return run;
      }
      this.phase = 'syncing';
      this.onChange();
      const run = { at: started, reason, state: 'ok', events: null, entities: {}, pulled: {}, tombstones: 0, error: null };
      try {
        if (!a.deviceId) await this.registerDevice(a.deviceLabel || defaultDeviceLabel(), s.userId);
        a = await this._account(s.userId);
        const st = await this.api.request('GET', `/v1/sync/status?deviceId=${a.deviceId}`);
        if (!st.device) {
          // Thiết bị không còn trên máy chủ (vd. tài khoản bị xoá rồi tạo lại) → đăng ký lại một lần.
          await this.registerDevice(a.deviceLabel || defaultDeviceLabel(), s.userId);
          a = await this._account(s.userId);
        } else if (st.device.revoked) {
          await this._markRevoked(s.userId);
          return this._finish(s.userId, { ...run, state: 'paused', error: errInfo({ code: 'device_revoked' }) });
        }
        if (st.resyncRequired) await this._handleResync(s.userId, st);
        {
          const caps = st.capabilities && typeof st.capabilities === 'object' ? st.capabilities : {};
          const serverCaps = {
            knowledgeSchema: typeof caps.knowledgeSchema === 'string' ? caps.knowledgeSchema.slice(0, 11) : '1.2.0',
            knowledgePull: typeof caps.knowledgePull === 'string' ? caps.knowledgePull.slice(0, 30) : null,
            reviewLog: caps.reviewLog === true,
          };
          await this.store.updateAccount(s.userId, (x) => ({ ...x, serverCaps }));
        }
        for (const scope of ['activity', 'knowledge']) {
          if (a.consent[scope] && st.consent && st.consent[CONSENT_TYPE[scope]] === false) await this._applyConsentOff(s.userId, scope);
        }
        a = await this._account(s.userId);
        const ctx = await this.windowCtx(s.userId, a);
        const epoch = await this.storage.getEpoch();

        if (ctx.consent.activity) {
          let total = 0;
          for (let i = 0; i < MAX_EVENT_BATCHES_PER_RUN; i++) {
            const r = await this.engine.syncDurable({ accountId: s.userId, deviceId: a.deviceId, epoch, window: ctx, adapter: this.adapter });
            run.events = r;
            if (r.status === 'ok' || r.status === 'split' || r.status === 'conflict_diagnosed') {
              total += r.acked || 0;
              continue;
            }
            break;
          }
          if (run.events) run.events = { ...run.events, ackedThisRun: total };
          const stop = this._stopFrom(run.events);
          if (stop) return this._handleStop(s.userId, run, stop);
        }
        for (const type of PUSH_ORDER) {
          if (!ctx.consent[P.CONSENT_FOR[type]]) continue;
          const r = await this._pushEntities(type, s.userId, a.deviceId, epoch, ctx);
          run.entities[type] = r;
          const stop = this._stopFrom(r);
          if (stop) return this._handleStop(s.userId, run, stop);
        }
        if (ctx.consent.knowledge) {
          // Tiết kiệm lượt gọi: changeCursor (bộ đếm thay đổi đơn điệu theo người dùng trên máy chủ) không đổi kể từ lượt kéo
          // HOÀN CHỈNH trước → không có gì mới để kéo, bỏ qua 4 yêu cầu. Dùng giá trị đọc ở ĐẦU lượt (bảo thủ: thay đổi trong lượt,
          // kể cả do chính máy này đẩy, làm bộ đếm lớn hơn → lượt sau kéo lại).
          const seen = (await this._account(s.userId)).pullSeenCursor;
          const cc = Number(st.changeCursor);
          if (Number.isFinite(cc) && seen === cc) {
            run.pullSkipped = true;
          } else {
            let complete = true;
            const caps = (await this._account(s.userId)).serverCaps;
            for (const type of PULL_TYPES) {
              if (type === 'knowledge' && !CloudSync.knowledgePullAllowed(caps)) {
                run.pulled[type] = { skipped: 'legacy_projection', complete: false };
                continue;
              }
              run.pulled[type] = await this._pull(type, s.userId);
              complete = complete && run.pulled[type].complete;
            }
            const t = await this._pullTombstones(s.userId);
            run.tombstones = t.count;
            complete = complete && t.complete;
            if (complete && Number.isFinite(cc)) await this.store.updateAccount(s.userId, (x) => ({ ...x, pullSeenCursor: cc }));
          }
        }
        await this.batches.prune(7).catch(() => 0);
        const backoff = [run.events, ...Object.values(run.entities)].find((r) => r && ['offline', 'rate_limited', 'error', 'waiting'].includes(r.status));
        if (backoff && backoff.status !== 'waiting') {
          run.state = backoff.status === 'offline' ? 'offline' : 'ok';
          run.error = errInfo({ code: backoff.error || backoff.status });
          run.nextAttemptAt = backoff.nextAttemptAt || null;
        }
        return this._finish(s.userId, run);
      } catch (e) {
        const info = errInfo(e);
        const stop = this._stopFrom({ status: 'error', error: info.code, retry: info.retry });
        if (stop) return this._handleStop(s.userId, run, stop);
        return this._finish(s.userId, { ...run, state: info.code === 'network' ? 'offline' : 'error', error: info });
      }
    }

    _stopFrom(r) {
      if (!r) return null;
      if (r.status === 'reauth_required' || r.retry === 'reauth') return 'reauth';
      if (r.status === 'consent_required' || r.retry === 'consent') return 'consent';
      if (r.status === 'resync_required' || r.retry === 'resync') return 'resync';
      if (r.status === 'device_missing' || r.retry === 'register_device') return 'device_missing';
      if (r.status === 'stopped' || (r.retry === 'never' && ['device_revoked', 'not_configured', 'permission_missing'].includes(r.error))) return r.error === 'device_revoked' ? 'revoked' : 'stopped';
      return null;
    }

    async _handleStop(userId, run, stop) {
      const code = (run.events && run.events.error) || Object.values(run.entities).map((r) => r && r.error).find(Boolean) || stop;
      switch (stop) {
        case 'reauth':
          return this._finish(userId, { ...run, state: 'reauth', error: errInfo({ code: 'auth_required' }) });
        case 'consent':
          await this.refreshRemoteConsent(userId).catch(() => null);
          return this._finish(userId, { ...run, state: 'paused', error: errInfo({ code: 'consent_required' }) });
        case 'resync': {
          const st = await this.api.request('GET', `/v1/sync/status?deviceId=${(await this._account(userId)).deviceId}`);
          await this._handleResync(userId, st);
          return this._finish(userId, { ...run, state: 'ok', error: errInfo({ code: 'resync_required' }) });
        }
        case 'device_missing':
          await this.store.updateAccount(userId, (a) => ({ ...a, deviceId: null }));
          return this._finish(userId, { ...run, state: 'error', error: errInfo({ code: 'device_not_registered' }) });
        case 'revoked':
          await this._markRevoked(userId);
          return this._finish(userId, { ...run, state: 'paused', error: errInfo({ code: 'device_revoked' }) });
        default:
          return this._finish(userId, { ...run, state: 'paused', error: errInfo({ code }) });
      }
    }

    async _finish(userId, run) {
      const out = { ...run, finishedAt: this.now() };
      await this._setRun(userId, out);
      return out;
    }

    /**
     * EOS10 — máy chủ đã xoá toàn bộ dữ liệu học tập (từ thiết bị này hoặc thiết bị khác):
     *   tạm dừng → bỏ mọi lô mở của tài khoản (không gửi lại thế hệ cũ) → đặt mốc chặn generationCutoff = thời điểm xoá
     *   → xoá sổ revision/xung đột của tài khoản → đặt lại con trỏ kéo → CHỈ SAU ĐÓ mới xác nhận với máy chủ.
     * Dữ liệu cục bộ giữ nguyên, nhưng bản ghi tạo trước mốc xoá không bao giờ tự gửi lại → dữ liệu đã xoá không tự quay lại máy chủ.
     */
    async _handleResync(userId, st) {
      const t0 = this.now();
      const me = await this.api.request('GET', '/v1/me');
      const t1 = this.now();
      const clearedAt = me && me.profile && me.profile.dataClearedAt ? Date.parse(me.profile.dataClearedAt) : NaN;
      const serverTime = me && me.serverTime ? Date.parse(me.serverTime) : NaN;
      // IDA-05-002: mốc theo đồng hồ thiết bị (hiệu chỉnh lệch) hoặc bảo thủ; không bao giờ trộn hai đồng hồ.
      const { cutoff, mode: cutoffMode, skewMs } = P.resyncCutoff({ clearedAt, serverTime, t0, t1 });
      await this.exclusive(async () => {
        for (const b of await this.batches.open()) {
          if (b.accountId !== userId) continue;
          await this.batches.update(b.batchId, { status: 'abandoned', lastError: 'resync_required' });
          if (b.kind === 'events') await this.queue.markPending(b.itemIds);
        }
        const ops = [];
        for (const r of await this.db.getAllByIndex('entitySync', 'byAccount', userId)) {
          // Bản ghi ĐÃ lên máy chủ ở thế hệ cũ (có revision) chắc chắn thuộc dữ liệu đã xoá → đánh dấu chỉ-trên-máy, độc lập với đồng hồ.
          if (r.revision != null && !r.serverDeleted) {
            ops.push({ store: 'entitySync', type: 'put', value: { id: r.id, accountId: r.accountId, type: r.type, key: r.key, revision: null, hash: null,
              localOnly: true, localOnlyReason: 'before_server_deletion', localOnlyAt: t1 } });
          } else ops.push({ store: 'entitySync', type: 'delete', key: r.id });
        }
        for (const r of await this.db.getAllByIndex('conflicts', 'byAccount', userId)) ops.push({ store: 'conflicts', type: 'delete', key: r.id });
        if (ops.length) await this.db.write(ops);
      });
      await this.store.updateAccount(userId, (a) => ({
        ...a, generationCutoff: Math.max(cutoff, a.generationCutoff || 0), dataGeneration: st && Number.isFinite(Number(st.dataGeneration)) ? Number(st.dataGeneration) : a.dataGeneration,
        pull: {}, tombstoneCursor: 0, pullSeenCursor: null,
        notice: { kind: 'server_data_deleted', at: this.now(), clearedAt: Number.isFinite(clearedAt) ? clearedAt : null, cutoff, cutoffMode, skewMs: skewMs == null ? null : skewMs },
      }));
      const a = await this._account(userId);
      await this.api.request('POST', '/v1/sync/acknowledge-generation', { deviceId: a.deviceId });
      this.onChange();
    }

    // ================================================================ thực thể: đẩy
    _esId(userId, type, key) {
      return userId + '|' + type + '|' + key;
    }

    async _syncRows(userId, type) {
      const m = new Map();
      for (const r of await this.db.getAllByIndex('entitySync', 'byAccount', userId)) if (r.type === type) m.set(r.key, r);
      return m;
    }

    /** Thực thể đủ điều kiện mà nội dung khác lần đồng bộ gần nhất (hoặc chưa từng gửi). */
    async _dirtyEntities(type, ctx, { exclude = new Set(), countOnly = false } = {}) {
      const rows = await this._syncRows(ctx.accountId, type);
      const conflicts = new Set((await this.db.getAllByIndex('conflicts', 'byAccount', ctx.accountId)).filter((c) => c.type === type).map((c) => c.key));
      const now = this.now();
      const out = [];
      for (const rec of await this.db.getAll(P.STORE_FOR[type])) {
        const key = rec[P.KEY_FOR[type]];
        if (key == null || exclude.has(String(key)) || conflicts.has(String(key))) continue;
        const es = rows.get(String(key));
        if (es && (es.serverDeleted || es.localOnly)) continue;
        if (!P.entityDecision(ctx, type, rec, now, { knownToAccount: !!(es && es.revision != null) }).eligible) continue;
        const wire = P.toWire(type, rec);
        const h = P.hash(wire);
        if (es && (es.hash === h || es.rejectedHash === h)) continue;
        if (!countOnly && es && Number.isFinite(es.nextAttemptAt) && es.nextAttemptAt > now) continue;
        out.push({ key: String(key), wire, hash: h, baseRevision: es && es.revision != null ? es.revision : undefined, createdAt: rec.createdAt || 0 });
      }
      return out.sort((x, y) => x.createdAt - y.createdAt);
    }

    async _pushEntities(type, userId, deviceId, epoch, ctx) {
      const kind = 'entity:' + type;
      let last = { status: 'idle', pushed: 0 };
      for (let i = 0; i < MAX_ENTITY_BATCHES_PER_RUN; i++) {
        const open = await this.batches.open(kind);
        for (const b of open) {
          if (b.accountId === userId && (b.deviceId !== deviceId || b.epoch !== epoch)) await this.batches.update(b.batchId, { status: 'abandoned', lastError: 'context_changed' });
        }
        const live = (await this.batches.open(kind));
        const reserved = new Set(live.flatMap((b) => b.itemIds));
        const mine = live.filter((b) => b.accountId === userId);
        const now = this.now();
        let batch = mine.find((b) => b.nextAttemptAt == null || b.nextAttemptAt <= now) || null;
        if (!batch && mine.length) return { status: 'waiting', nextAttemptAt: Math.min(...mine.map((b) => b.nextAttemptAt)) };
        if (!batch) {
          const dirty = await this._dirtyEntities(type, ctx, { exclude: reserved });
          if (!dirty.length) return last;
          const items = dirty.map((d) => ({ record: d.wire, baseRevision: d.baseRevision, _d: d }));
          const packed = P.packBatch(items, {
            maxItems: this.entitySplit[type] || P.LIMITS.maxItems, maxItemBytes: P.LIMITS.maxEntityBytes,
            serialize: (x) => JSON.stringify({ record: x.record, baseRevision: x.baseRevision }),
          });
          if (packed.oversized.length) {
            await this._esPut(userId, type, packed.oversized.map((x) => ({ key: x._d.key, patch: { rejectedHash: x._d.hash, rejectReason: 'entity_too_large' } })));
          }
          if (!packed.batch.length) return last;
          const hashes = {};
          for (const x of packed.batch) hashes[x._d.key] = x._d.hash;
          batch = await this.batches.create({
            batchId: U.uuid(), kind, itemIds: packed.batch.map((x) => x._d.key),
            payload: { records: packed.batch.map((x) => (x.baseRevision != null ? { record: x.record, baseRevision: x.baseRevision } : { record: x.record })), hashes },
            accountId: userId, deviceId, epoch,
          });
        }
        let res;
        try {
          res = await this.api.request('POST', `/v1/sync/entities/${type}`, { deviceId: batch.deviceId, batchId: batch.batchId, records: batch.payload.records });
        } catch (e) {
          return this._entityBatchError(type, batch, e);
        }
        last = await this._applyEntityReceipt(type, userId, batch, res);
        delete this.entitySplit[type];
      }
      return last;
    }

    async _applyEntityReceipt(type, userId, batch, res) {
      const ids = batch.itemIds;
      const acked = new Set(((res && res.acked) || []).map(String).filter((k) => ids.includes(k)));
      const revisions = (res && res.revisions) || {};
      const patches = [];
      const conflicts = [];
      for (const key of acked) {
        patches.push({ key, patch: { hash: batch.payload.hashes[key], revision: Number.isFinite(revisions[key]) ? revisions[key] : undefined, syncedAt: this.now(), rejectedHash: null, rejectReason: null, failAttempts: 0, nextAttemptAt: null } });
      }
      let failed = 0;
      for (const r of (res && res.rejected) || []) {
        const key = String(r.eventId);
        if (!ids.includes(key) || acked.has(key)) continue;
        failed++;
        if (CONFLICT_REASONS.includes(r.reason)) {
          conflicts.push({ key, reason: r.reason, currentRevision: Number.isFinite(r.currentRevision) ? r.currentRevision : null });
        } else if (r.retryable === false) {
          patches.push({ key, patch: { rejectedHash: batch.payload.hashes[key], rejectReason: String(r.reason || 'rejected').slice(0, 80) } });
        } else {
          const es = await this.db.get('entitySync', this._esId(userId, type, key));
          const n = ((es && es.failAttempts) || 0) + 1;
          patches.push({ key, patch: { failAttempts: n, nextAttemptAt: this.now() + this.engine.backoff(n), rejectReason: String(r.reason || 'retry').slice(0, 80) } });
        }
      }
      await this._esPut(userId, type, patches);
      for (const c of conflicts) await this._addConflict(userId, type, c.key, c.reason, { serverRevision: c.currentRevision });
      await this.batches.update(batch.batchId, {
        status: 'done', attempts: batch.attempts + 1, lastError: null,
        receipt: { acked: acked.size, rejected: failed, replayed: !!(res && res.replayed), serverReceivedAt: (res && res.serverReceivedAt) || null },
      });
      return { status: 'ok', pushed: ids.length, acked: acked.size, failed, conflicts: conflicts.length, batchId: batch.batchId, replayed: !!(res && res.replayed) };
    }

    async _entityBatchError(type, batch, e) {
      const code = (e && e.code) || 'error';
      const retry = (e && e.retry) || 'backoff';
      const base = { pushed: 0, batchId: batch.batchId, error: code, retry };
      if (['reauth', 'consent', 'register_device'].includes(retry)) return { ...base, status: retry === 'reauth' ? 'reauth_required' : retry === 'consent' ? 'consent_required' : 'device_missing' };
      if (retry === 'never' && ['device_revoked', 'not_configured', 'permission_missing'].includes(code)) return { ...base, status: 'stopped' };
      if (retry === 'resync' || retry === 'diagnose' || retry === 'split' || retry === 'never') {
        await this.batches.update(batch.batchId, { status: 'abandoned', lastError: code });
        if (retry === 'split') this.entitySplit[type] = Math.max(1, Math.floor(batch.itemIds.length / 2));
        if (retry === 'never') {
          await this._esPut(batch.accountId, type, batch.itemIds.map((key) => ({ key, patch: { rejectedHash: batch.payload.hashes[key], rejectReason: code } })));
        }
        return { ...base, status: retry === 'resync' ? 'resync_required' : retry === 'split' ? 'split' : retry === 'diagnose' ? 'conflict_diagnosed' : 'error' };
      }
      const attempts = batch.attempts + 1;
      if (attempts >= this.engine.policy.maxAttempts) {
        await this.batches.update(batch.batchId, { status: 'abandoned', attempts, lastError: code });
        const later = this.now() + this.engine.policy.maxDelayMs;
        await this._esPut(batch.accountId, type, batch.itemIds.map((key) => ({ key, patch: { nextAttemptAt: later, rejectReason: 'max_attempts:' + code } })));
        return { ...base, status: 'error', attempts };
      }
      const wait = Math.max(this.engine.backoff(attempts), Number.isFinite(e && e.retryAfter) ? e.retryAfter * 1000 : 0);
      const nextAttemptAt = this.now() + wait;
      await this.batches.update(batch.batchId, { attempts, nextAttemptAt, lastError: code });
      return { ...base, status: code === 'network' ? 'offline' : code === 'rate_limited' ? 'rate_limited' : 'error', attempts, nextAttemptAt };
    }

    async _esPut(userId, type, patches) {
      if (!patches.length) return;
      const ops = [];
      for (const { key, patch } of patches) {
        const id = this._esId(userId, type, key);
        const cur = (await this.db.get('entitySync', id)) || { id, accountId: userId, type, key, revision: null, hash: null };
        const next = { ...cur };
        for (const [k, v] of Object.entries(patch)) if (v !== undefined) next[k] = v;
        ops.push({ store: 'entitySync', type: 'put', value: next });
      }
      await this.db.write(ops);
    }

    async _addConflict(userId, type, key, reason, extra = {}) {
      const id = this._esId(userId, type, key);
      const prev = await this.db.get('conflicts', id);
      // Đã có xung đột (vd. revision_conflict khi đẩy) → giữ lý do gốc, chỉ bổ sung bản máy chủ mới nhất khi kéo về.
      const why = prev && reason === 'remote_changed' ? prev.reason : reason;
      await this.db.write([{ store: 'conflicts', type: 'put', value: { ...(prev || {}), id, accountId: userId, type, key, reason: why, ...extra, detectedAt: (prev && prev.detectedAt) || this.now() } }]);
    }

    // ================================================================ thực thể: kéo
    async _pull(type, userId) {
      let a = await this._account(userId);
      let cursor = (a.pull && Number.isFinite(a.pull[type]) && a.pull[type]) || 0;
      let applied = 0;
      let conflicts = 0;
      let complete = false;
      for (let page = 0; page < MAX_PULL_PAGES_PER_RUN; page++) {
        // WP4: khai báo schema client cho knowledge → backend 0.2 trả hình dạng 1.3 đủ trường (origin/provenance/senseKey/context)
        // và mọi loại; không khai báo thì máy chủ trả phép chiếu 1.2 (dành cho client 0.3.x). Backend 0.1 bỏ qua tham số này, nhưng
        // với backend 0.1 knowledge không được kéo (knowledgePullAllowed).
        const cs = type === 'knowledge' ? `&clientSchema=${KM.SCHEMA_V13}` : '';
        const r = await this.api.request('GET', `/v1/sync/changes/${type}?after=${cursor}&limit=100${cs}`);
        const res = await this.exclusive(() => this._applyPulled(type, userId, a.deviceId, r.items || []));
        applied += res.applied;
        conflicts += res.conflicts;
        cursor = Number.isFinite(Number(r.nextCursor)) ? Number(r.nextCursor) : cursor;
        await this.store.updateAccount(userId, (x) => ({ ...x, pull: { ...(x.pull || {}), [type]: cursor } }));
        if (!r.hasMore) { complete = true; break; }
        a = await this._account(userId);
      }
      return { applied, conflicts, cursor, complete };
    }

    /**
     * Quy tắc áp dụng (không ghi đè thay đổi cục bộ):
     *   chưa có trên máy + chưa từng đồng bộ → chèn;  đã từng đồng bộ nhưng máy không còn (người dùng xoá trên máy) → KHÔNG chèn lại;
     *   bản trên máy chưa sửa kể từ lần đồng bộ (băm == băm đã đồng bộ) → nhận bản máy chủ;  bản trên máy đã sửa → xung đột.
     */
    async _applyPulled(type, userId, deviceId, items) {
      const store = P.STORE_FOR[type];
      const keyField = P.KEY_FOR[type];
      let applied = 0;
      let conflicts = 0;
      for (const it of items) {
        if (!it || !it.record || it.key == null) continue;
        const key = String(it.key);
        const id = this._esId(userId, type, key);
        const es = await this.db.get('entitySync', id);
        const local = await this.db.get(store, it.record[keyField] != null ? it.record[keyField] : key);
        const serverRec = type === 'knowledge' ? KM.mergePulled(local, it.record) : { ...it.record };
        const serverHash = P.hash(P.toWire(type, serverRec));
        if (es && es.revision != null && it.revision <= es.revision) continue; // đã có (vd. chính máy này vừa gửi)
        if (!local) {
          if (es) {
            await this._esPut(userId, type, [{ key, patch: { localDeleted: true, serverRevision: it.revision } }]);
            continue;
          }
          await this.db.write([
            { store, type: 'put', value: serverRec },
            { store: 'entitySync', type: 'put', value: { id, accountId: userId, type, key, revision: it.revision, hash: serverHash, syncedAt: this.now(), pulled: true } },
          ]);
          applied++;
          continue;
        }
        const localHash = P.hash(P.toWire(type, local));
        if (localHash === serverHash) {
          await this._esPut(userId, type, [{ key, patch: { revision: it.revision, hash: serverHash, syncedAt: this.now() } }]);
          continue;
        }
        if (es && es.hash === localHash) {
          const next = type === 'knowledge' ? serverRec : { ...local, ...serverRec }; // knowledge: đã gộp an toàn bằng mergePulled
          await this.db.write([
            { store, type: 'put', value: next },
            { store: 'entitySync', type: 'put', value: { ...es, revision: it.revision, hash: P.hash(P.toWire(type, next)), syncedAt: this.now() } },
          ]);
          applied++;
          continue;
        }
        await this._addConflict(userId, type, key, 'remote_changed', { serverRevision: it.revision, server: serverRec, serverUpdatedAt: it.serverUpdatedAt || null });
        conflicts++;
      }
      return { applied, conflicts };
    }

    async _pullTombstones(userId) {
      let a = await this._account(userId);
      let cursor = Number.isFinite(a.tombstoneCursor) ? a.tombstoneCursor : 0;
      let n = 0;
      let complete = false;
      for (let page = 0; page < MAX_PULL_PAGES_PER_RUN; page++) {
        const r = await this.api.request('GET', `/v1/sync/tombstones?after=${cursor}&limit=200`);
        for (const t of r.items || []) {
          const type = t.entityType;
          if (!P.STORE_FOR[type]) continue;
          const key = String(t.entityKey);
          await this._esPut(userId, type, [{ key, patch: { serverDeleted: true } }]);
          const local = await this.db.get(P.STORE_FOR[type], key);
          // Bia mộ → KHÔNG tự xoá trên máy: hỏi người dùng (xoá trên máy này / giữ chỉ trên máy).
          if (local) {
            await this._addConflict(userId, type, key, 'deleted_on_server', { deletedAt: t.deletedAt || null });
            n++;
          }
        }
        cursor = Number.isFinite(Number(r.nextCursor)) ? Number(r.nextCursor) : cursor;
        await this.store.updateAccount(userId, (x) => ({ ...x, tombstoneCursor: cursor }));
        if (!r.hasMore) { complete = true; break; }
        a = await this._account(userId);
      }
      return { count: n, complete };
    }

    // ================================================================ xung đột
    async conflicts() {
      const s = await this._session();
      if (!s) return [];
      const list = await this.db.getAllByIndex('conflicts', 'byAccount', s.userId);
      const out = [];
      for (const c of list) {
        const local = await this.db.get(P.STORE_FOR[c.type], c.key);
        out.push({ ...c, local: local || null });
      }
      return out.sort((x, y) => x.detectedAt - y.detectedAt);
    }

    /**
     * Giải quyết xung đột theo lựa chọn của người dùng:
     *   local      — giữ bản trên máy, gửi đè có chủ đích (baseRevision = revision hiện tại của máy chủ)
     *   server     — dùng bản máy chủ (thay bản trên máy)
     *   merge      — dùng bản gộp do người dùng xác nhận (record), rồi gửi với baseRevision hiện tại
     *   delete_local — (bản đã xoá trên máy chủ) xoá bản trên máy này
     *   keep_local — (bản đã xoá trên máy chủ) giữ CHỈ trên máy này, không gửi lại
     */
    async resolveConflict(id, choice, merged) {
      const s = await this._requireSession();
      const c = await this.db.get('conflicts', id);
      if (!c || c.accountId !== s.userId) throw Object.assign(new Error('not_found'), { code: 'not_found' });
      const store = P.STORE_FOR[c.type];
      const keyField = P.KEY_FOR[c.type];
      let server = c.server || null;
      let serverRevision = c.serverRevision;
      if ((choice === 'local' || choice === 'server' || choice === 'merge') && c.reason !== 'deleted_on_server' && PULL_TYPES.includes(c.type)) {
        try {
          const cs = c.type === 'knowledge' ? `?clientSchema=${KM.SCHEMA_V13}` : '';
          const cur = await this.api.request('GET', `/v1/entities/${c.type}/${encodeURIComponent(c.key)}${cs}`);
          server = cur.record;
          serverRevision = cur.revision;
        } catch (e) {
          if (e && e.code === 'gone') {
            await this._addConflict(s.userId, c.type, c.key, 'deleted_on_server', {});
            return { resolved: false, reason: 'deleted_on_server' };
          }
          if (e && e.code !== 'not_found') throw e;
        }
      }
      await this.exclusive(async () => {
        const ops = [{ store: 'conflicts', type: 'delete', key: id }];
        const local = await this.db.get(store, c.key);
        const esId = this._esId(s.userId, c.type, c.key);
        const es = (await this.db.get('entitySync', esId)) || { id: esId, accountId: s.userId, type: c.type, key: c.key };
        if (choice === 'local') {
          ops.push({ store: 'entitySync', type: 'put', value: { ...es, revision: serverRevision != null ? serverRevision : es.revision, hash: null, rejectedHash: null } });
        } else if (choice === 'server') {
          if (!server) throw Object.assign(new Error('no_server_copy'), { code: 'not_found' });
          const rec = c.type === 'knowledge' ? KM.mergePulled(local, server) : { ...(local || {}), ...server };
          ops.push({ store, type: 'put', value: rec });
          ops.push({ store: 'entitySync', type: 'put', value: { ...es, revision: serverRevision, hash: P.hash(P.toWire(c.type, rec)), rejectedHash: null } });
        } else if (choice === 'merge') {
          if (!merged || typeof merged !== 'object' || String(merged[keyField]) !== String(c.key)) throw Object.assign(new Error('invalid_merge'), { code: 'invalid_request' });
          const m = { ...(local || {}), ...merged, updatedAt: this.now() };
          if (c.type === 'knowledge') {
            const up = KM.upgrade(m);
            if (KM.validate(up).length) throw Object.assign(new Error('invalid_merge'), { code: 'invalid_request' });
            ops.push({ store, type: 'put', value: up });
          } else ops.push({ store, type: 'put', value: m });
          ops.push({ store: 'entitySync', type: 'put', value: { ...es, revision: serverRevision != null ? serverRevision : es.revision, hash: null, rejectedHash: null } });
        } else if (choice === 'delete_local') {
          if (c.reason !== 'deleted_on_server') throw Object.assign(new Error('invalid_choice'), { code: 'invalid_request' });
          ops.push({ store, type: 'delete', key: c.key });
          ops.push({ store: 'entitySync', type: 'put', value: { ...es, serverDeleted: true, localDeleted: true } });
        } else if (choice === 'keep_local') {
          ops.push({ store: 'entitySync', type: 'put', value: { ...es, localOnly: true } });
        } else {
          throw Object.assign(new Error('invalid_choice'), { code: 'invalid_request' });
        }
        await this.db.write(ops);
      });
      this.onChange();
      return { resolved: true, choice };
    }

    /** Gợi ý bản gộp (người dùng xem và xác nhận trước khi dùng): nối văn bản, hợp nhất thẻ. */
    static suggestMerge(type, local, server) {
      if (!local || !server) return local || server || null;
      const join = (a, b) => (a && b && a !== b ? `${a}\n---\n${b}` : a || b || '');
      if (type === 'note') return { ...server, ...local, text: join(local.text, server.text) };
      if (type === 'review_item') return { ...server, ...local, note: join(local.note, server.note) || null };
      if (type === 'knowledge') {
        const tags = [...new Set([...(local.tags || []), ...(server.tags || [])])].slice(0, 20);
        return { ...server, ...local, note: join(local.note, server.note) || null, tags };
      }
      return { ...server, ...local };
    }

    // ================================================================ xoá / xuất trên máy chủ
    async deleteServerRecord(type, key) {
      await this._requireSession();
      const r = await this.api.request('DELETE', `/v1/entities/${type}/${encodeURIComponent(key)}`);
      this.onChange();
      return r;
    }

    /** Xoá TOÀN BỘ dữ liệu học tập trên máy chủ (không xoá dữ liệu trên máy). Sau đó xử lý như EOS10 ngay. */
    async deleteServerAll(confirm) {
      const s = await this._requireSession();
      if (confirm !== 'DELETE_ALL_MY_LEARNING_DATA') throw Object.assign(new Error('confirm'), { code: 'invalid_request' });
      const r = await this.api.request('POST', '/v1/privacy/delete-all', { confirm });
      const a = await this._account(s.userId);
      if (a && a.deviceId) {
        const st = await this.api.request('GET', `/v1/sync/status?deviceId=${a.deviceId}`);
        if (st.resyncRequired) await this._handleResync(s.userId, st);
      }
      this.onChange();
      return r;
    }

    /**
     * Xuất dữ liệu đám mây (quyền truy cập dữ liệu): manifest + từng trang theo mục; lưu từng trang vào lac-auth.exportChunks
     * nên tiếp tục được sau khi service worker bị dừng. Dữ liệu đổi thế hệ giữa chừng → bắt đầu lại.
     */
    async startExport() {
      await this._requireSession();
      await this.store.clearChunks();
      const manifest = await this.api.request('GET', '/v1/privacy/export');
      const job = { jobId: U.uuid(), status: 'running', startedAt: this.now(), manifest, section: 0, cursor: null, n: 0, restarts: 0, progress: { sections: manifest.sections.length, done: 0, rows: 0 } };
      await this.store.set('export', job);
      return this.continueExport();
    }

    async continueExport() {
      let job = await this.store.get('export');
      if (!job || job.status !== 'running') return job || null;
      const m = job.manifest;
      try {
        while (job.section < m.sections.length) {
          const name = m.sections[job.section];
          const qs = `?limit=500&asOf=${encodeURIComponent(m.asOf)}&generation=${m.dataGeneration}` + (job.cursor ? `&after=${encodeURIComponent(job.cursor)}` : '');
          const page = await this.api.request('GET', `/v1/privacy/export/${name}${qs}`);
          await this.store.putChunk(`${job.jobId}:${String(job.n).padStart(6, '0')}`, { n: job.n, section: name, items: page.items || [] });
          job.n++;
          job.progress.rows += (page.items || []).length;
          if (page.hasMore && page.nextCursor) job.cursor = page.nextCursor;
          else {
            job.section++;
            job.cursor = null;
            job.progress.done = job.section;
          }
          await this.store.set('export', job);
          this.onChange();
        }
        job.status = 'done';
        job.finishedAt = this.now();
        await this.store.set('export', job);
        return job;
      } catch (e) {
        if (e && e.code === 'export_restart_required' && job.restarts < 3) {
          const restarts = job.restarts + 1;
          await this.startExport();
          job = await this.store.get('export');
          job.restarts = restarts;
          await this.store.set('export', job);
          return this.continueExport();
        }
        job.error = errInfo(e);
        await this.store.set('export', job);
        throw e;
      }
    }

    async exportBundle() {
      const job = await this.store.get('export');
      if (!job || job.status !== 'done') return null;
      const sections = {};
      for (const name of job.manifest.sections) sections[name] = [];
      for (const c of await this.store.chunks(job.jobId)) (sections[c.section] = sections[c.section] || []).push(...c.items);
      return { format: job.manifest.format, formatVersion: job.manifest.formatVersion, manifest: job.manifest, exportedAt: new Date(job.finishedAt).toISOString(), sections };
    }

    async clearExport() {
      await this.store.clearChunks();
      await this.store.remove('export');
      this.onChange();
    }

    async dismissNotice() {
      const s = await this._requireSession();
      await this.store.updateAccount(s.userId, (a) => ({ ...a, notice: null }));
      this.onChange();
    }
  }

  function defaultDeviceLabel() {
    return 'Chrome – LAC Copilot';
  }

  CloudSync.RemoteAdapter = RemoteAdapter;
  CloudSync.STATE_LABELS = STATE_LABELS;
  CloudSync.ERROR_MESSAGES = ERROR_MESSAGES;
  CloudSync.CONFLICT_REASONS = CONFLICT_REASONS;
  CloudSync.POLICY_VERSION = POLICY_VERSION;
  CloudSync.errInfo = errInfo;
  LAC.CloudSync = CloudSync;
  if (typeof module !== 'undefined' && module.exports) module.exports = CloudSync;
})(typeof globalThis !== 'undefined' ? globalThis : self);
