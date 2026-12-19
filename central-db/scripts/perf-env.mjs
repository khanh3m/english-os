/*
 * CODEX-QA-04: môi trường đo của scripts/perf.mjs chỉ ghi tên image khi XÁC MINH được, không ghi cứng.
 * Xác minh = container Docker được chỉ định rõ (EOS_DOCKER_CONTAINER) có cùng system_identifier với cụm PostgreSQL mà
 * phép đo đang kết nối. Không xác minh được (chạy trên máy chủ, container khác, không có docker) → image = null.
 */
import { spawnSync } from 'node:child_process';

const defaultRunDocker = (args) => {
  const r = spawnSync('docker', args, { encoding: 'utf8', timeout: 15000 });
  return r.status === 0 ? String(r.stdout).trim() : null;
};

/**
 * @param {object} o
 * @param {string|undefined} o.container     tên container do người chạy chỉ định (không đoán mặc định)
 * @param {string|null} o.connectedSystemId  system_identifier của cụm đang đo (null nếu không đọc được)
 * @param {(args:string[])=>string|null} [o.runDocker]
 * @returns {{image: string|null, imageSource: 'docker_verified'|'unverified'|'unknown', note: string}}
 */
export function detectImage({ container, connectedSystemId, runDocker = defaultRunDocker }) {
  if (!container) return { image: null, imageSource: 'unknown', note: 'Không chỉ định EOS_DOCKER_CONTAINER — không ghi tên image.' };
  if (!connectedSystemId) return { image: null, imageSource: 'unverified', note: 'Không đọc được system_identifier của cụm đang đo.' };
  const image = runDocker(['inspect', '--format', '{{.Config.Image}}', container]);
  if (!image) return { image: null, imageSource: 'unverified', note: `Không đọc được image của container ${container}.` };
  const inner = runDocker(['exec', container, 'psql', '-X', '-U', 'postgres', '-Atc', 'select system_identifier from pg_control_system()']);
  if (!inner || inner !== String(connectedSystemId)) {
    return { image: null, imageSource: 'unverified', note: `Container ${container} không phải cụm đang đo (system_identifier khác).` };
  }
  return { image, imageSource: 'docker_verified', note: `Đã xác minh: container ${container} cùng system_identifier với cụm đang đo.` };
}

export async function readSystemId(client) {
  try { return String((await client.query('select system_identifier from pg_control_system()')).rows[0].system_identifier); }
  catch { return null; }
}
