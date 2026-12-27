// Gửi một thư qua SMTP và nói CHẮC kết quả: sent | retry (chưa gửi, thử lại được) | failed (chưa gửi, đừng thử lại) | unknown (có thể đã gửi).
// Gmail không có khoá chống trùng, nên phải biết thư đã đi tới đâu khi lỗi: dùng SMTPConnection của nodemailer và tự theo dõi lúc nội dung
// bắt đầu truyền. Không bao giờ trả hay ghi thông điệp lỗi gốc của máy chủ (có thể chứa địa chỉ email).
import SMTPConnection from 'nodemailer/lib/smtp-connection';
import MailComposer from 'nodemailer/lib/mail-composer';
import { Readable } from 'node:stream';
import { Buffer } from 'node:buffer';
import { LAC_PNG_BASE64 } from './lac.js';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

/** Kiểm cấu hình lúc khởi động, không đợi tới lần gửi đầu. */
export function smtpConfig({ host, port, user, pass, ca }) {
  const p = Number(port);
  if (!host || !Number.isInteger(p)) throw new Error('notify: thiếu EOS_NOTIFY_SMTP_HOST / EOS_NOTIFY_SMTP_PORT');
  if (LOOPBACK.has(host)) return { host, port: p, secure: p === 465 || Boolean(ca), tls: ca ? { ca } : undefined, auth: user ? { user, pass } : null };
  // Supabase Edge Functions chặn cổng ra 25 và 587; ngoài ra chỉ chấp nhận TLS ngay từ đầu, luôn kiểm chứng chỉ.
  if (p !== 465) throw new Error('notify: máy chủ SMTP từ xa phải dùng cổng 465 (TLS)');
  if (!user || !pass) throw new Error('notify: thiếu EOS_NOTIFY_SMTP_USER / EOS_NOTIFY_SMTP_PASS');
  return { host, port: p, secure: true, auth: { user, pass } };
}

export function buildMime({ from, fromName, to, subject, text, html, messageId, unsubscribeUrl, date }) {
  return new Promise((resolve, reject) => new MailComposer({
    from: { name: fromName, address: from }, to, subject, text, html, messageId: `<${messageId}@eos-notify.invalid>`, date,
    headers: { 'Auto-Submitted': 'auto-generated', ...(unsubscribeUrl ? { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {}) },
    attachments: [{ filename: 'lac.png', cid: 'lac', content: Buffer.from(LAC_PNG_BASE64, 'base64'), contentType: 'image/png', contentDisposition: 'inline' }],
    disableFileAccess: true, disableUrlAccess: true,
  }).compile().build((e, buf) => (e ? reject(e) : resolve(buf))));
}

export function createSmtp(cfg, { timeoutMs = 15000 } = {}) {
  return function send({ from, to, mime }) {
    return new Promise((resolve) => {
      let bodyStarted = false, settled = false, timer;
      const conn = new SMTPConnection({ host: cfg.host, port: cfg.port, secure: cfg.secure, tls: cfg.tls, ignoreTLS: !cfg.secure,
        name: 'eos-notify', connectionTimeout: timeoutMs, greetingTimeout: timeoutMs, socketTimeout: timeoutMs, logger: false });
      const done = (outcome, reason) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { outcome === 'sent' ? conn.quit() : conn.close(); } catch { /* đã đóng */ }
        resolve({ outcome, reason });
      };
      const fail = (err) => {
        const code = Number(err?.responseCode) || 0;
        // Máy chủ đã trả lời rõ là không nhận → chắc chắn chưa gửi, kể cả khi đã truyền nội dung.
        if (err?.code === 'EAUTH') return done(code >= 400 && code < 500 ? 'retry' : 'failed', 'smtp_auth');
        if (code >= 500) return done('failed', 'smtp_rejected');
        if (code >= 400) return done('retry', 'smtp_busy');
        if (bodyStarted) return done('unknown', 'smtp_no_reply');
        return done('retry', 'smtp_unreachable');
      };
      timer = setTimeout(() => fail({ code: 'ETIMEDOUT' }), timeoutMs * 2);
      conn.on('error', fail);
      conn.on('end', () => fail({ code: 'ECONNECTION' }));
      const deliver = () => {
        const body = new Readable({ read() { bodyStarted = true; this.push(mime); this.push(null); } });
        conn.send({ from, to: [to], size: mime.length }, body, (e) => (e ? fail(e) : done('sent', null)));
      };
      conn.connect(() => (cfg.auth ? conn.login({ user: cfg.auth.user, pass: cfg.auth.pass }, (e) => (e ? fail(e) : deliver())) : deliver()));
    });
  };
}
