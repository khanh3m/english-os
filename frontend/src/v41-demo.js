/* V4.1 BẢN DEMO: phần thông báo giả lập trong bộ nhớ. Không gọi mạng, không gửi thư. Không có trong bản connected. */
(() => {
  const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const S = { enabled: true, timezone: 'Asia/Ho_Chi_Minh', prefs: { studyOn: true, studyTime: '19:30', reviewOn: true, reviewTime: '19:30', weeklyOn: true, weeklyDow: 0, weeklyTime: '09:00', coachOn: true, quietStart: '22:00', quietEnd: '07:00' },
    log: [{ kind: 'study', includes: ['study', 'review'], status: 'sent', reason: null, createdAt: at(15), sentAt: at(15) }, { kind: 'study', includes: ['study', 'review'], status: 'skipped', reason: 'nothing_to_say', createdAt: at(39), sentAt: null },
      { kind: 'weekly', includes: ['weekly'], status: 'sent', reason: null, createdAt: at(74), sentAt: at(74) }] };
  const prev = EOSC.api, copy = () => JSON.parse(JSON.stringify(S));
  EOSC.api = async (m, p, b) => {
    if (p === '/v1/consent' && m === 'POST' && b.type === 'email_notifications') { S.enabled = b.granted; return {}; }
    if (!p.startsWith('/v1/notifications')) return prev(m, p, b);
    if (p.endsWith('/test')) S.log.unshift({ kind: 'test', includes: ['test'], status: 'queued', reason: null, createdAt: at(0), sentAt: null });
    if (m === 'PATCH') { const { timezone, ...rest } = b; Object.assign(S.prefs, rest); S.timezone = timezone; }
    return copy();
  };
})();
