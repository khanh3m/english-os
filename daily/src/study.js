// Chế độ học 5/10/20 phút. Chỉ hứa thời gian khi có số đo; không có thì "unknown", không đoán.
/**
 * fit: 'full'    — trọn bài vừa trong chế độ
 *      'part'    — chỉ đọc/nghe phần đầu; target = số từ hoặc số giây nên dừng
 *      'unknown' — không có số đo, giao diện không được ghi phút
 */
export function studyModes(item, rules) {
  const out = {};
  for (const min of rules.modes) {
    if (item.kind === 'audio') {
      if (!item.durationSec) { out[min] = { fit: 'unknown' }; continue; }
      // Dành 20% cho nghe lại hoặc shadowing đoạn 30–60 giây.
      const budget = Math.floor(min * 60 * 0.8);
      out[min] = item.durationSec <= budget ? { fit: 'full', seconds: item.durationSec } : { fit: 'part', seconds: budget };
    } else {
      if (!item.words) { out[min] = { fit: 'unknown' }; continue; }
      const budget = Math.floor(min * rules.reading.wordsPerMinute * 0.8 / 10) * 10; // 20% để chọn từ và tóm ý
      out[min] = item.words <= budget ? { fit: 'full', words: item.words } : { fit: 'part', words: budget };
    }
  }
  return out;
}
/** Chế độ nhỏ nhất chứa trọn bài; null nếu không có hoặc không đo được. */
export const bestMode = (modes) => Number(Object.keys(modes).map(Number).sort((a, b) => a - b).find((m) => modes[m].fit === 'full')) || null;
