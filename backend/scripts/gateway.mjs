// Cổng cục bộ mô phỏng MỘT origin kiểu Supabase (http://127.0.0.1:54321):
//   /auth/v1/*              → GoTrue thật (127.0.0.1:9999), kiểm header apikey như cổng Supabase
//   /functions/v1/eos-api/* → eos-api (cùng mã với Edge Function) chạy trong tiến trình Node này
// Chỉ dùng cục bộ. Trên cloud, Supabase cung cấp cổng này.
import http from 'node:http';
import { buildFromEnv } from '../supabase/functions/_shared/eos/config.js';

export const LOCAL_PUBLISHABLE_KEY = 'sb_publishable_eos_local_only_not_a_secret';

// build: thay buildFromEnv (test ma trận WP4 chạy mã eos-api 0.1.0 lấy từ git — tests/helpers.js legacyBuild010).
export async function startGateway({ env = process.env, port = 54321, host = '127.0.0.1', gotrue = 'http://127.0.0.1:9999', log = () => {}, apikey = LOCAL_PUBLISHABLE_KEY, fetchImpl, build = buildFromEnv } = {}) {
  const { app, db } = build((k) => env[k], { log, fetchImpl });
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${host}:${port}`);
      const hasBody = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      if (url.pathname.startsWith('/auth/v1/')) {
        // Cổng Supabase yêu cầu header apikey (publishable/secret key); JWKS là endpoint công khai (tài liệu signing-keys).
        const isPublic = url.pathname === '/auth/v1/.well-known/jwks.json' || url.pathname === '/auth/v1/health';
        if (req.method !== 'OPTIONS' && !isPublic && !req.headers.apikey) {
          res.writeHead(401, { 'content-type': 'application/json' });
          return res.end('{"message":"No API key found in request"}');
        }
        const headers = { ...req.headers };
        delete headers.host;
        delete headers['content-length'];
        const body = hasBody ? Buffer.concat(await collect(req)) : undefined;
        const r = await fetch(gotrue + url.pathname.slice('/auth/v1'.length) + url.search, { method: req.method, headers, body });
        const out = Buffer.from(await r.arrayBuffer());
        const h = Object.fromEntries(r.headers);
        delete h['content-encoding'];
        delete h['content-length'];
        const origin = req.headers.origin;
        if (origin && (env.EOS_ALLOWED_ORIGINS || '').split(',').includes(origin)) {
          h['access-control-allow-origin'] = origin;
          h['access-control-allow-headers'] = 'authorization, content-type, apikey, x-client-info';
          h['access-control-allow-methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
        }
        if (req.method === 'OPTIONS') { res.writeHead(204, h); return res.end(); }
        res.writeHead(r.status, h);
        return res.end(out);
      }
      if (url.pathname.startsWith('/functions/v1/eos-api')) {
        const request = new Request(url, { method: req.method, headers: req.headers, body: hasBody ? req : undefined, duplex: hasBody ? 'half' : undefined });
        const response = await app.handle(request);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        return res.end(Buffer.from(await response.arrayBuffer()));
      }
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{"message":"not found"}');
    } catch {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
      res.end('{"message":"gateway error"}');
    }
  });
  server.keepAliveTimeout = 1000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  return { server, app, db, url: `http://${host}:${port}`, close: async () => { await new Promise((r) => server.close(r)); server.closeAllConnections?.(); await db.end(); } };
}

function collect(req) {
  return new Promise((resolve, reject) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => resolve(c)); req.on('error', reject); });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { readStackEnv } = await import('./stack.mjs');
  const g = await startGateway({ env: { ...readStackEnv(), ...process.env }, log: (e) => console.log(JSON.stringify(e)) });
  console.log(`Cổng cục bộ: ${g.url}  (auth: ${g.url}/auth/v1, api: ${g.url}/functions/v1/eos-api)`);
}
