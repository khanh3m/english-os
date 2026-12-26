// Thời lượng MP3 từ phần đầu file + tổng dung lượng. Không tải cả file.
const BR = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
export const id3Size = (b) => (b.toString('latin1', 0, 3) === 'ID3' ? 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)) : 0);
function frame(b, i) {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, br = b[i + 2] >> 4, sr = (b[i + 2] >> 2) & 3;
  if (ver === 1 || layer !== 1 || br === 0 || br === 15 || sr === 3) return null;
  const kbps = BR[ver === 3 ? 1 : 2][br], rate = SR[ver][sr], spf = ver === 3 ? 1152 : 576;
  return { ver, kbps, rate, spf, mono: (b[i + 3] >> 6) === 3, len: Math.floor(spf / 8 * kbps * 1000 / rate) + ((b[i + 2] >> 1) & 1) };
}
/** @param audio phần đầu tính từ sau thẻ ID3; @param audioBytes số byte âm thanh còn lại của cả file */
export function mp3Duration(audio, audioBytes) {
  for (let i = 0; i < Math.min(audio.length, 8192); i++) {
    const f = frame(audio, i); if (!f || !frame(audio, i + f.len)) continue;
    const x = i + 4 + (f.ver === 3 ? (f.mono ? 17 : 32) : (f.mono ? 9 : 17));
    const id = audio.toString('latin1', x, x + 4);
    if ((id === 'Xing' || id === 'Info') && audio.readUInt32BE(x + 4) & 1) return { sec: Math.round(audio.readUInt32BE(x + 8) * f.spf / f.rate), basis: 'mp3-frames' };
    // Không có đầu mục: chỉ tính khi mọi khung đọc được cùng bitrate (CBR).
    let j = i, n = 0; for (let g; (g = frame(audio, j)); j += g.len, n++) if (g.kbps !== f.kbps) return null;
    return n >= 20 ? { sec: Math.round((audioBytes - i) * 8 / (f.kbps * 1000)), basis: 'mp3-cbr' } : null;
  }
  return null;
}
export async function measureMp3(client, url, policy) {
  const head = async (from) => {
    const r = await client.get(url, policy, { headers: { range: `bytes=${from}-${from + 65535}` }, maxBytes: 70000 });
    const total = Number((r.headers.get('content-range') || '').split('/')[1]);
    if (r.status !== 206 || !total) return null; return { b: r.body, total };
  };
  let h = await head(0); if (!h) return null;
  const skip = id3Size(h.b);
  if (skip > h.b.length - 16384) { const n = await head(skip); if (!n) return null; h = n; return mp3Duration(h.b, h.total - skip); }
  return mp3Duration(h.b.subarray(skip), h.total - skip);
}
