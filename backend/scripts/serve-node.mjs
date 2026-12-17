// Chạy eos-api bằng Node (phát triển/test cục bộ). Cấu hình qua biến môi trường như trên Edge Function.
import http from 'node:http';
import { buildFromEnv } from '../supabase/functions/_shared/eos/config.js';

export function startServer({ env = process.env, port = Number(env.EOS_PORT || 8790), host = '127.0.0.1', log } = {}) {
  const { app, db } = buildFromEnv((k) => env[k], { log });
  const server = http.createServer(async (req, res) => {
    try {
      const url = `http://${host}:${port}${req.url}`;
      const hasBody = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      const request = new Request(url, {
        method: req.method, headers: req.headers,
        body: hasBody ? req : undefined, duplex: hasBody ? 'half' : undefined,
      });
      const response = await app.handle(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end('{"error":{"code":"internal_error"}}');
    }
  });
  return new Promise((resolve) => server.listen(port, host, () => resolve({ server, app, db, port, close: async () => { server.close(); await db.end(); } })));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = await startServer();
  console.log(`eos-api (Node) lắng nghe http://127.0.0.1:${s.port}`);
}
