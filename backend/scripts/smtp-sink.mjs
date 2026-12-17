// SMTP giả CHỈ cho stack cục bộ: nhận thư GoTrue gửi, rút MÃ OTP 6 số + địa chỉ nhận, ghi .local/mail/*.json. Không chuyển tiếp thư.
// Đồng thời phục vụ template email (HTTP 127.0.0.1:2501) chứa {{ .Token }} — giống cấu hình cần làm trên cloud (SETUP_GUIDE §3).
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const MAIL_DIR = path.join(ROOT, '.local', 'mail');
const TEMPLATE = '<h2>ENGLISH OS</h2><p>Ma dang nhap: EOSCODE:{{ .Token }}:END</p><p>Ma co hieu luc trong thoi gian gioi han.</p>';

export function startSink({ smtpPort = 2500, httpPort = 2501, host = '127.0.0.1' } = {}) {
  fs.mkdirSync(MAIL_DIR, { recursive: true });
  const smtp = net.createServer((sock) => {
    let buf = '';
    let inData = false;
    let data = '';
    const rcpt = [];
    sock.write('220 eos-local-sink ESMTP\r\n');
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            const flat = data.replace(/=\r\n/g, '').replace(/=3D/g, '=');
            const code = /EOSCODE:(\d{6}):END/.exec(flat)?.[1] || null;
            const rec = { to: rcpt.map((r) => r.toLowerCase()), code, receivedAt: Date.now() };
            fs.writeFileSync(path.join(MAIL_DIR, `${Date.now()}-${crypto.randomUUID()}.json`), JSON.stringify(rec));
            data = '';
            rcpt.length = 0;
            sock.write('250 OK\r\n');
          } else data += (line.startsWith('..') ? line.slice(1) : line) + '\r\n';
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO' || cmd === 'HELO') sock.write('250 eos-local-sink\r\n');
        else if (cmd === 'MAIL') sock.write('250 OK\r\n');
        else if (cmd === 'RCPT') { const m = /<([^>]+)>/.exec(line); if (m) rcpt.push(m[1]); sock.write('250 OK\r\n'); }
        else if (cmd === 'DATA') { inData = true; sock.write('354 End data with <CR><LF>.<CR><LF>\r\n'); }
        else if (cmd === 'QUIT') { sock.write('221 Bye\r\n'); sock.end(); }
        else if (cmd === 'RSET' || cmd === 'NOOP') sock.write('250 OK\r\n');
        else sock.write('502 Not implemented\r\n');
      }
    });
    sock.on('error', () => {});
  });
  const web = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(TEMPLATE);
  });
  return new Promise((resolve) => smtp.listen(smtpPort, host, () => web.listen(httpPort, host, () => resolve({ smtp, web }))));
}

// Đọc mã OTP mới nhất gửi tới địa chỉ, nhận sau mốc `since` (ms).
export async function waitForCode(email, since, { timeoutMs = 10_000 } = {}) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (fs.existsSync(MAIL_DIR)) {
      const recs = fs.readdirSync(MAIL_DIR).filter((f) => f.endsWith('.json')).sort().reverse()
        .map((f) => { try { return JSON.parse(fs.readFileSync(path.join(MAIL_DIR, f), 'utf8')); } catch { return null; } })
        .filter((r) => r && r.receivedAt >= since && r.to.includes(email.toLowerCase()) && r.code);
      if (recs.length) return recs[0].code;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Không nhận được mã OTP cho ${email}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await startSink();
  console.log('SMTP giả: 127.0.0.1:2500, template: http://127.0.0.1:2501/');
}
