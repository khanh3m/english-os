import test from 'node:test';
import assert from 'node:assert/strict';
import { id3Size, measureMp3, mp3Duration } from '../src/mp3.js';
import { bestMode, studyModes } from '../src/study.js';
import { level } from '../src/pipeline.js';
import { config, net } from './helpers.js';

const { rules } = config();
test('bài đọc: 5/10/20 phút theo số từ đo được', () => {
  const m = studyModes({ kind: 'article', words: 900 }, rules);
  assert.deepEqual(m, { 5: { fit: 'part', words: 600 }, 10: { fit: 'full', words: 900 }, 20: { fit: 'full', words: 900 } });
  assert.equal(bestMode(m), 10); assert.equal(bestMode(studyModes({ kind: 'article', words: 600 }, rules)), 5); assert.equal(bestMode(studyModes({ kind: 'article', words: 601 }, rules)), 10);
});
test('bài nghe: theo thời lượng đo được, bài dài chỉ gợi ý một đoạn', () => {
  assert.equal(bestMode(studyModes({ kind: 'audio', durationSec: 240 }, rules)), 5);
  assert.equal(bestMode(studyModes({ kind: 'audio', durationSec: 241 }, rules)), 10);
  const long = studyModes({ kind: 'audio', durationSec: 2670 }, rules);
  assert.deepEqual(long[20], { fit: 'part', seconds: 960 }); assert.equal(bestMode(long), null);
});
test('không có số đo thì không đoán phút', () => {
  for (const i of [{ kind: 'article', words: null }, { kind: 'audio', durationSec: null, words: 900 }]) {
    const m = studyModes(i, rules); assert.ok(Object.values(m).every((x) => x.fit === 'unknown' && Object.keys(x).length === 1)); assert.equal(bestMode(m), null);
  }
});
test('độ khó: bài nghe nói nhanh là khó dù chữ dễ', () => {
  assert.equal(level({ kind: 'audio', grade: 5, words: 450, durationSec: 220 }), 'easy');
  assert.equal(level({ kind: 'audio', grade: 5, words: 5000, durationSec: 1800 }), 'hard');
  assert.equal(level({ kind: 'article', grade: null }), null); assert.equal(level({ kind: 'article', grade: 12 }), 'hard');
});
// MP3 tổng hợp: MPEG1 Layer III, 64 kbps, 44.1 kHz, đơn kênh → khung 208 byte, 1152 mẫu.
const fr = (kb = 5) => { const len = Math.floor(144 * [0, 32, 40, 48, 56, 64, 80][kb] * 1000 / 44100); const b = Buffer.alloc(len); b.set([0xff, 0xfb, kb << 4, 0xc0]); return b; };
test('MP3: đọc số khung ở đầu mục Info, hoặc tính CBR; VBR không đầu mục thì từ chối', () => {
  const info = fr(); info.write('Info', 21, 'latin1'); info.writeUInt32BE(1, 25); info.writeUInt32BE(10000, 29);
  assert.deepEqual(mp3Duration(Buffer.concat([info, fr(), fr()]), 1e6), { sec: 261, basis: 'mp3-frames' });
  assert.deepEqual(mp3Duration(Buffer.concat(Array(40).fill(0).map(() => fr())), 800000), { sec: 100, basis: 'mp3-cbr' });
  assert.equal(mp3Duration(Buffer.concat(Array(40).fill(0).map((_, i) => fr(5 + i % 2))), 800000), null);
  assert.equal(mp3Duration(Buffer.from('<html>not audio</html>'.repeat(99)), 1e6), null);
});
test('MP3: chỉ tải phần đầu file, bỏ qua thẻ ID3 lớn', async () => {
  const id3 = Buffer.alloc(10 + 100000); id3.write('ID3'); id3.set([3, 0, 0, 0, 6, 13, 32], 3); assert.equal(id3Size(id3), 100010);
  const file = Buffer.concat([id3, ...Array(2000).fill(0).map(() => fr())]);
  const n = net({ 'https://a.test/x.mp3': (o) => { const [a, b] = o.headers.range.slice(6).split('-').map(Number); return { status: 206, body: file.subarray(a, b + 1), headers: { 'content-range': `bytes ${a}-${b}/${file.length}` } }; } });
  const d = await measureMp3(n.client, 'https://a.test/x.mp3', { domains: ['a.test'], minDelaySec: 3 });
  assert.deepEqual(d, { sec: 52, basis: 'mp3-cbr' }); assert.ok(n.client.stats.bytes <= 131072);
});
