// Một lượt chạy: lập kế hoạch → lấy từng việc → tính số liệu dưới RLS của đúng người đó → soạn → kiểm cổng cuối → gửi → ghi kết quả.
// Chế độ: off (không đụng DB) · dry-run (làm mọi thứ trừ gửi) · live (chỉ gửi cho user_id trong danh sách cho phép).
import { PROGRESS_SQL, shapeProgress, PROGRESS_LIMITS } from '../eos/knowledgeProgress.js';
import { compose } from './compose.js';
import { buildMime } from './smtp.js';

export const MODES = ['off', 'dry-run', 'live'];
const MAX_JOBS = 20;

const FACTS_SQL = `select
  coalesce((select status = 'granted' from eos.v_consent_current where user_id = (select auth.uid()) and consent_type = 'remote_sync_activity'), false) as activity,
  coalesce((select status = 'granted' from eos.v_consent_current where user_id = (select auth.uid()) and consent_type = 'remote_sync_knowledge'), false) as knowledge,
  (select visible_union_ms from eos.v_learning_time_daily where user_id = (select auth.uid()) and local_day = $1::date) as today_ms,
  (select count(*)::int from eos.learning_sessions s where s.user_id = (select auth.uid()) and not s.test_data
     and (coalesce(s.started_at, s.client_created_at) at time zone p.timezone)::date = $1::date) as sessions_today,
  (select sum(visible_union_ms)::bigint from eos.v_learning_time_daily where user_id = (select auth.uid()) and local_day between $1::date - 7 and $1::date - 1) as week_ms,
  (select count(*)::int from eos.v_learning_time_daily where user_id = (select auth.uid()) and local_day between $1::date - 7 and $1::date - 1 and visible_union_ms > 0) as week_days,
  (select count(*)::int from eos.knowledge_review_log r join eos.knowledge_entries k on k.user_id = r.user_id and k.knowledge_id = r.knowledge_id
     where r.user_id = (select auth.uid()) and r.kind = 'graded' and not r.test_data and not k.test_data
     and (r.effective_at at time zone p.timezone)::date between $1::date - 7 and $1::date - 1) as week_reviews,
  (select count(*)::int from eos.exam_results x where x.user_id = (select auth.uid()) and not x.test_data
     and (x.first_seen_at at time zone p.timezone)::date between $1::date - 7 and $1::date - 1) as week_results
from eos.profiles p where p.user_id = (select auth.uid())`;

/** Số liệu của đúng một người, đọc bằng RLS trong giao dịch chỉ đọc. Số thẻ dùng CÙNG câu SQL với trang web. */
export async function loadFacts(db, userId, today) {
  return db.withUser({ sub: userId, role: 'authenticated' }, async (q) => {
    await q('set transaction read only');
    const r = (await q(FACTS_SQL, [today])).rows[0];
    const L = PROGRESS_LIMITS;
    const pr = shapeProgress((await q(PROGRESS_SQL, [1 - L.historyWeeks * 7, L.upcomingDays + 1])).rows[0]);
    const num = (x) => (x == null ? null : Number(x));
    return { counts: pr.counts, activitySynced: r.activity, knowledgeSynced: r.knowledge, todayMs: num(r.today_ms), sessionsToday: r.sessions_today,
      week: { ms: num(r.week_ms), activeDays: r.week_days, reviews: r.week_reviews, results: r.week_results } };
  });
}

export function createRunner({ db, mode, send, from, fromName = 'LAC · ENGLISH OS', appUrl, allowUsers = [], unsubscribeUrl = async () => null, log = () => {}, maxMs = 100_000 }) {
  if (!MODES.includes(mode)) throw new Error('notify: EOS_NOTIFY_MODE phải là off, dry-run hoặc live');
  const fn = async (name, args) => (await db.pool.query(`select eos.${name}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args)).rows[0].r;
  const allowed = new Set(allowUsers);

  /** now: chỉ test truyền vào. Bản chạy thật để null → máy chủ DB tự lấy giờ. */
  return async function run({ now = null } = {}) {
    const out = { mode, planned: 0, sent: 0, retry: 0, failed: 0, unknown: 0, skipped: 0, deferred: 0 };
    if (mode === 'off') return out;
    const started = Date.now();
    out.planned = await fn('notify_plan', [now]);
    for (let i = 0; i < MAX_JOBS && Date.now() - started < maxMs; i++) {
      const [job] = await fn('notify_claim', [1, now]);   // từng việc một: hết giờ giữa chừng thì không giữ chỗ việc chưa làm
      if (!job) break;
      const finish = (outcome, reason) => fn('notify_finish', [job.jobId, job.token, outcome, reason, now]);
      const note = (outcome, reason) => { out[outcome] += 1; log({ job: job.jobId, kind: job.kind, outcome, reason }); };
      if (mode === 'live' && !allowed.has(job.userId)) { await finish('skipped', 'not_allowed'); note('skipped', 'not_allowed'); continue; }
      const mail = job.kinds.length ? compose(job, await loadFacts(db, job.userId, job.today), { appUrl }) : null;
      if (!mail) {
        const why = job.kinds.length ? 'nothing_to_say' : 'turned_off';
        await finish('skipped', why); note('skipped', why); continue;
      }
      const gate = await fn('notify_begin_send', [job.jobId, job.token, mail.kinds, now]);
      if (!gate.ok) { note(gate.deferred ? 'deferred' : 'skipped', gate.reason); continue; }
      if (mode === 'dry-run') { await finish('skipped', 'dry_run'); note('skipped', 'dry_run'); continue; }
      let r;
      try {
        const mime = await buildMime({ ...mail, from, fromName, to: gate.email, messageId: job.jobId, unsubscribeUrl: await unsubscribeUrl(job.userId, mail.kinds) });
        r = await send({ from, to: gate.email, mime });
      } catch { r = { outcome: 'failed', reason: 'compose_error' }; }
      const st = await finish(r.outcome, r.reason);
      note(st === 'queued' ? 'retry' : st === 'lease_lost' ? 'unknown' : st, r.reason);
      // Máy chủ thư không nhận kết nối hay sai mật khẩu: dừng lượt này, đừng thử dồn dập (Gmail khoá tài khoản là mất cả OTP).
      if (r.reason === 'smtp_auth' || r.reason === 'smtp_unreachable') break;
    }
    return out;
  };
}
