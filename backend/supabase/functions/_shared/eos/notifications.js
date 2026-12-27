// Tuỳ chọn email thông báo (/v1/notifications). Cần DB 0.4.0. Không đọc, không nhận và không trả địa chỉ email.
import { ApiError } from './errors.js';
import * as v from './validate.js';

const MAP = { studyOn: 'study_on', studyTime: 'study_time', reviewOn: 'review_on', reviewTime: 'review_time', weeklyOn: 'weekly_on', weeklyDow: 'weekly_dow',
  weeklyTime: 'weekly_time', coachOn: 'coach_on', quietStart: 'quiet_start', quietEnd: 'quiet_end' };
export const PREF_FIELDS = { studyOn: 'boolean', studyTime: 'HH:MM', reviewOn: 'boolean', reviewTime: 'HH:MM', weeklyOn: 'boolean', weeklyDow: '0 (Chủ nhật) … 6',
  weeklyTime: 'HH:MM', coachOn: 'boolean', quietStart: 'HH:MM', quietEnd: 'HH:MM' };
// Khi chưa có dòng nào trong DB. Phải khớp giá trị mặc định của bảng (test NA-1).
export const DEFAULTS = { studyOn: true, studyTime: '19:30', reviewOn: true, reviewTime: '19:30', weeklyOn: true, weeklyDow: 0, weeklyTime: '09:00', coachOn: true, quietStart: '22:00', quietEnd: '07:00' };

const shape = (r) => Object.fromEntries(Object.entries(MAP).map(([k, col]) => [k, k.endsWith('Time') || k.startsWith('quiet') ? String(r[col]).slice(0, 5) : r[col]]));

export async function getNotifications(q) {
  const row = (await q('select * from eos.notification_prefs where user_id = (select auth.uid())')).rows[0];
  const me = (await q(`select p.timezone, coalesce((select status = 'granted' from eos.v_consent_current c
      where c.user_id = p.user_id and c.consent_type = 'email_notifications'), false) as granted
    from eos.profiles p where p.user_id = (select auth.uid())`)).rows[0];
  const log = (await q(`select kind, includes, status, reason, created_at as "createdAt", sent_at as "sentAt" from eos.notification_outbox
    where user_id = (select auth.uid()) and status <> 'merged' order by created_at desc, job_id limit 20`)).rows;
  // Đã đồng ý nhưng chưa có tuỳ chọn (vd. sau khi xoá toàn bộ dữ liệu) thì không thư nào được lập lịch → coi là đang tắt.
  return { enabled: Boolean(row && me?.granted), prefs: row ? shape(row) : { ...DEFAULTS }, timezone: me?.timezone ?? null, log };
}

export async function patchNotifications(q, body) {
  v.obj(body, 'body');
  const patch = {};
  for (const [k, val] of Object.entries(body)) {
    if (k === 'timezone') continue;
    if (!Object.hasOwn(MAP, k)) throw v.bad(/^[A-Za-z]{1,30}$/.test(k) ? k : 'body', 'unknown_field');
    if (k.endsWith('On')) patch[MAP[k]] = v.bool(val, k);
    else if (k === 'weeklyDow') { if (!Number.isInteger(val) || val < 0 || val > 6) throw v.bad(k, 'range'); patch[MAP[k]] = val; }
    else { if (typeof val !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) throw v.bad(k, 'time'); patch[MAP[k]] = val; }
  }
  if (body.timezone != null) await q('select eos.upsert_my_profile(null, $1, null)', [v.text(body.timezone, 'timezone', { max: 64, pattern: /^[A-Za-z0-9_+\/-]+$/ })]);
  try { await q('select eos.save_my_notification_prefs($1::jsonb)', [JSON.stringify(patch)]); }
  catch (e) { if (e?.constraint === 'notification_time_in_quiet') throw new ApiError(400, 'time_in_quiet', { retry: 'never', field: 'quietStart' }); throw e; }
  return getNotifications(q);
}
