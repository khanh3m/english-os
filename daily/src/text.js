// Đếm từ, cấp lớp đọc và đoán ngôn ngữ — chạy trong bộ nhớ, không ghi văn bản ra ngoài.
const EN = new Set('the of and to in is that for it as was with be by on not he his but at are this have from or had an they which you were their one all we can has there been if more when will would who so no out up into than them its about what how why after over your new'.split(' '));
const OTHER = {
  fr: 'le la les des une dans est que qui pour pas sur avec sont par plus au aux du et il elle nous vous comment pourquoi'.split(' '),
  es: 'el los las una que para con por del es en como más su sus son pero qué cómo al y lo'.split(' '),
  id: 'yang dan di untuk dengan dari ini itu tidak pada adalah akan juga bagaimana mengapa'.split(' '),
  pt: 'os as uma que para com não por do da dos das em mais são como ao e o'.split(' '),
  de: 'der die das und ist nicht mit von den ein eine auf für dem im zu wie warum'.split(' ')
};
export const words = (t) => t.toLowerCase().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];

/** @returns {{lang:string|null, basis:'text'|'declared'|'unknown'}} — nội dung thắng nhãn khai báo (feed thật từng khai sai). */
export function detectLanguage(text, declared) {
  const w = words(text).slice(0, 400);
  const rate = (set) => w.filter((x) => set.has(x)).length / (w.length || 1);
  if (w.length >= 6) {
    const en = rate(EN);
    const best = Object.entries(OTHER).map(([l, s]) => [l, rate(new Set(s))]).sort((a, b) => b[1] - a[1])[0];
    const need = w.length >= 40 ? 0.15 : 0.1;
    if (best[1] > en && best[1] >= 0.12) return { lang: best[0], basis: 'text' };
    if (en >= need) return { lang: 'en', basis: 'text' };
    if (w.length >= 40) return { lang: null, basis: 'text' };
  }
  return declared ? { lang: declared.toLowerCase().split(/[-_]/)[0], basis: 'declared' } : { lang: null, basis: 'unknown' };
}
const syll = (w) => { const n = (w.match(/[aeiouy]+/g) || []).length; return Math.max(1, n - (n > 1 && /[^l]e$/.test(w) ? 1 : 0)); };
/** Flesch–Kincaid grade (cấp lớp Mỹ, KHÔNG phải CEFR). null khi quá ít chữ. */
export function gradeLevel(text) {
  const s = text.split(/[.!?]+["”’)]*\s|\n/).filter((x) => words(x).length >= 4);
  const w = s.flatMap(words);
  if (w.length < 100) return null;
  return Math.round((0.39 * w.length / s.length + 11.8 * w.reduce((a, x) => a + syll(x), 0) / w.length - 15.59) * 10) / 10;
}
