// Trình tải lịch sự: tên công cụ rõ ràng, mỗi tên miền một hàng đợi, theo robots.txt và khoảng nghỉ,
// giới hạn dung lượng/thời gian, chỉ https và chỉ tên miền đã duyệt (kiểm ở TỪNG bước chuyển hướng).
import { parseRobots } from './robots.js';

export const USER_AGENT = 'english-os-daily/0.1';
const MAX_DELAY_SEC = 30;
export class FetchError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

export function createClient({ fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), clock = Date.now, timeoutMs = 30000 } = {}) {
  const hosts = new Map();
  const stats = { requests: 0, bytes: 0, byHost: {} };
  const host = (h) => { if (!hosts.has(h)) hosts.set(h, { tail: Promise.resolve(), last: -Infinity, robots: null, stop: null }); return hosts.get(h); };

  async function raw(url, { headers = {}, maxBytes, headOnly = false, method = 'GET' }) {
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const h = new URL(url).hostname;
      stats.requests++; stats.byHost[h] = (stats.byHost[h] || 0) + 1;
      const res = await fetchImpl(url, { method, redirect: 'manual', signal: ac.signal, headers: { 'user-agent': USER_AGENT, accept: '*/*', ...headers } });
      const out = { status: res.status, headers: res.headers, body: null };
      if (headOnly || method === 'HEAD' || res.status >= 300) { await res.body?.cancel().catch(() => {}); return out; }
      const chunks = []; let n = 0;
      if (res.body) for await (const c of res.body) {
        n += c.length; stats.bytes += c.length;
        if (n > maxBytes) { ac.abort(); throw new FetchError('too_large', `quá ${maxBytes} byte`); }
        chunks.push(c);
      }
      out.body = Buffer.concat(chunks); return out;
    } catch (e) {
      if (e instanceof FetchError) throw e;
      throw new FetchError(ac.signal.aborted ? 'timeout' : 'network', e.cause?.code || e.message);
    } finally { clearTimeout(timer); }
  }
  /** Xếp hàng theo tên miền: không bao giờ hai yêu cầu song song hay cách nhau dưới khoảng nghỉ. */
  function queued(h, delaySec, fn) {
    const s = host(h);
    const run = s.tail.then(async () => {
      if (s.stop) throw new FetchError('host_stopped', s.stop);
      const wait = s.last + Math.min(MAX_DELAY_SEC, Math.max(delaySec, s.robots?.delaySec || 0)) * 1000 - clock();
      if (wait > 0) await sleep(wait);
      try { return await fn(); } finally { s.last = clock(); }
    });
    s.tail = run.catch(() => {}); return run;
  }
  async function robotsFor(h, delaySec) {
    const s = host(h);
    s.robotsLoading ||= queued(h, delaySec, async () => {
      let r; try { r = await raw(`https://${h}/robots.txt`, { maxBytes: 512 * 1024 }); } catch (e) { s.stop = `không đọc được robots.txt (${e.code})`; return; }
      // 4xx = không có luật; 5xx hoặc chuyển hướng lạ = coi như cấm (thận trọng).
      if (r.status === 200) s.robots = parseRobots(r.body.toString('utf8'), USER_AGENT);
      else if (r.status >= 400 && r.status < 500 && r.status !== 429) s.robots = parseRobots('', USER_AGENT);
      else s.stop = `robots.txt trả ${r.status}`;
    });
    await s.robotsLoading;
    if (s.stop) throw new FetchError('host_stopped', s.stop);
    return s.robots;
  }
  /** @param {{domains:string[], minDelaySec:number}} policy */
  async function get(url, policy, opt = {}) {
    let cur = url;
    for (let hop = 0; hop <= 3; hop++) {
      let u; try { u = new URL(cur); } catch { throw new FetchError('bad_url', cur); }
      if (u.protocol !== 'https:' || u.port || u.username) throw new FetchError('bad_url', 'chỉ nhận https');
      if (!policy.domains.includes(u.hostname)) throw new FetchError('domain', `ngoài danh sách: ${u.hostname}`);
      const robots = await robotsFor(u.hostname, policy.minDelaySec);
      if (!robots.allowed(cur)) throw new FetchError('robots', `robots.txt cấm ${u.pathname}`);
      const r = await queued(u.hostname, policy.minDelaySec, () => raw(cur, { maxBytes: 5 * 1024 * 1024, ...opt }));
      if (r.status === 429 || r.status === 503) { host(u.hostname).stop = `máy chủ yêu cầu dừng (${r.status})`; throw new FetchError('busy', String(r.status)); }
      if ([301, 302, 303, 307, 308].includes(r.status)) {
        const loc = r.headers.get('location'); if (!loc) throw new FetchError('http', `${r.status} thiếu location`);
        cur = new URL(loc, cur).href; continue;
      }
      if (r.status !== 200 && r.status !== 206) throw new FetchError('http', String(r.status));
      return { ...r, url: cur };
    }
    throw new FetchError('redirects', 'quá 3 lần chuyển hướng');
  }
  return { get, stats };
}
