import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkConfig } from './config.js';
import { buildList } from './pipeline.js';
import { publish, readHistory, validateList } from './store.js';
import { addDays, vnDate } from './util.js';

/** Một lượt chạy. status: published | exists | rejected. "rejected" luôn giữ nguyên danh sách cũ. */
export async function run({ cfg, client, dir, now = new Date(), force = false }) {
  const today = vnDate(now), check = checkConfig(cfg, today);
  if (check.errors.length) throw new Error('Cấu hình sai:\n' + check.errors.join('\n'));
  // Gỡ nguồn đã tắt trước tiên, để việc gỡ không phụ thuộc lượt lấy bài có thành công hay không.
  const pre = publish(dir, cfg, null, today), history = readHistory(dir), mine = history.find((l) => l.date === today);
  if (mine && !force && !validateList(mine, cfg).length) return { status: 'exists', date: today, purged: pre.purged, warnings: check.warnings };
  const { list, report } = await buildList(cfg, client, now, history);
  const errors = validateList(list, cfg), status = errors.length ? 'rejected' : 'published';
  if (!errors.length) publish(dir, cfg, list, today);
  const out = { status, date: today, startedAt: now.toISOString(), purged: pre.purged, warnings: check.warnings, errors, items: list.items.length, ...report, requests: client.stats };
  mkdirSync(join(dir, 'reports'), { recursive: true });
  for (const f of readdirSync(join(dir, 'reports'))) if (/^\d{4}-\d\d-\d\dT.*\.json$/.test(f) && f.slice(0, 10) < addDays(today, -cfg.rules.keepDays)) rmSync(join(dir, 'reports', f));
  writeFileSync(join(dir, 'reports', `${now.toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(out, null, 1) + '\n');
  return { ...out, list };
}
