// Sinh docs/phase5/OPENAPI.json từ bảng route (nguồn duy nhất). Chạy: npm run openapi
import fs from 'node:fs';
import path from 'node:path';
import { ROUTES } from '../supabase/functions/_shared/eos/routes.js';
import { VERSION } from '../supabase/functions/_shared/eos/app.js';
import { MESSAGES } from '../supabase/functions/_shared/eos/errors.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.resolve(ROOT, '..', 'docs', 'phase5', 'OPENAPI.json');

const err = (desc) => ({ description: desc, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } });
const paths = {};
for (const r of ROUTES) {
  const p = (paths[r.path] ||= {});
  const params = [...r.path.matchAll(/\{(\w+)\}/g)].map(([, n]) => ({ name: n, in: 'path', required: true, schema: { type: 'string' } }));
  for (const [n, d] of Object.entries(r.query || {})) params.push({ name: n, in: 'query', required: /bắt buộc/.test(d), description: d, schema: { type: 'string' } });
  const op = {
    operationId: `${r.method.toLowerCase()}${r.path.replace(/[{}]/g, '').replace(/[/-](\w)/g, (_, c) => c.toUpperCase())}`,
    summary: r.summary, tags: [r.tag],
    ...(params.length ? { parameters: params } : {}),
    ...(r.auth === false ? { security: [] } : {}),
    responses: {
      [String(r.status || 200)]: { description: 'Thành công', content: { 'application/json': { schema: { type: 'object' } } } },
      ...(r.auth === false ? {} : { 401: err('Thiếu/sai/hết hạn JWT'), 403: err('Thiếu đồng ý / thiết bị bị thu hồi'), 429: err('Quá giới hạn (có Retry-After)') }),
      400: err('Yêu cầu không hợp lệ'), 503: err('Tạm thời không phục vụ (retry với backoff)'),
    },
  };
  if (r.body) {
    op.requestBody = {
      required: r.method !== 'POST' || !/revoke/.test(r.path),
      content: { 'application/json': { schema: { type: 'object', properties: Object.fromEntries(Object.entries(r.body).map(([k, d]) => [k, { description: d }])) } } },
    };
    op.responses[413] = err(`Body vượt ${r.maxBody} byte`);
    op['x-eos-max-body-bytes'] = r.maxBody;
  }
  if (r.scope) op['x-eos-rate-scope'] = r.scope;
  p[r.method.toLowerCase()] = op;
}
const doc = {
  openapi: '3.1.0',
  info: {
    title: 'ENGLISH OS API (eos-api)', version: VERSION,
    description: 'Supabase Edge Function eos-api. Sinh tự động từ backend/supabase/functions/_shared/eos/routes.js — không sửa tay. '
      + 'Trạng thái: kiểm thử cục bộ; CHƯA deploy. Base URL cloud: https://<ref>.supabase.co/functions/v1/eos-api',
  },
  servers: [{ url: 'http://127.0.0.1:54321/functions/v1/eos-api', description: 'stack cục bộ' }, { url: 'https://{ref}.supabase.co/functions/v1/eos-api', variables: { ref: { default: 'project-ref' } } }],
  security: [{ bearer: [] }],
  paths,
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT (Supabase Auth, ES256/RS256)' } },
    schemas: {
      Error: {
        type: 'object', required: ['error'],
        properties: { error: { type: 'object', required: ['code', 'message', 'retry', 'requestId'], properties: {
          code: { type: 'string', enum: Object.keys(MESSAGES).sort() }, message: { type: 'string', description: 'Tiếng Việt, không chứa lỗi DB' },
          retry: { type: 'string', enum: ['never', 'reauth', 'consent', 'register_device', 'resync', 'diagnose', 'user_action', 'restart_export', 'split', 'backoff'] },
          requestId: { type: 'string' }, field: { type: 'string' }, reason: { type: 'string' }, retryAfterSeconds: { type: 'integer' } } } },
      },
    },
  },
};
fs.writeFileSync(OUT, JSON.stringify(doc, null, 2) + '\n');
console.log(`Đã ghi ${path.relative(path.resolve(ROOT, '..'), OUT)} (${ROUTES.length} route).`);
