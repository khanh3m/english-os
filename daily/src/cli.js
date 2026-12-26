import { fileURLToPath } from 'node:url';
import { checkConfig, loadConfig } from './config.js';
import { createClient } from './client.js';
import { checkEvergreen } from './pipeline.js';
import { run } from './run.js';
import { vnDate } from './util.js';

const [cmd, ...args] = process.argv.slice(2);
const cfg = loadConfig();
if (cmd === 'check') {
  const r = checkConfig(cfg, vnDate(new Date()));
  for (const w of r.warnings) console.log('CẢNH BÁO', w);
  for (const e of r.errors) console.error('LỖI', e);
  console.log(r.errors.length ? 'Cấu hình KHÔNG đạt' : `Cấu hình đạt: ${cfg.sources.length} nguồn, ${cfg.evergreen.length} bài bền vững`);
  process.exitCode = r.errors.length ? 1 : 0;
} else if (cmd === 'build') {
  const i = args.indexOf('--out'), dir = i >= 0 ? args[i + 1] : fileURLToPath(new URL('../out', import.meta.url));
  const r = await run({ cfg, client: createClient(), dir, force: args.includes('--force') });
  const { list, ...rest } = r;
  console.log(JSON.stringify(rest, null, 1));
  process.exitCode = r.status === 'rejected' ? 1 : 0;
} else if (cmd === 'links') {
  const r = await checkEvergreen(cfg, createClient());
  console.log(JSON.stringify(r, null, 1));
  process.exitCode = r.dead.length ? 1 : 0;
} else { console.error('Dùng: node src/cli.js check | links | build [--out thư_mục] [--force]'); process.exitCode = 2; }
