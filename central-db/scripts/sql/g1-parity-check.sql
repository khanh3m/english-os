-- G1 — kiểm parity CHỈ ĐỌC trên remote sau khi áp 0011: chuẩn hoá khoá ở SQL phải khớp JS (phụ thuộc collation/locale của dự án).
-- Sinh từ lac-copilot/tests/fixtures/knowledge-v13-vectors.json (chạy lại lệnh sinh nếu vector đổi). Kết quả mong đợi: mismatches = 0.
select (select count(*) from (values
  ('vocabulary', 'take over', 'take over'),
  ('vocabulary', '  Take   Over.  ', 'take over'),
  ('vocabulary', 'To take over', 'take over'),
  ('vocabulary', 'to', 'to'),
  ('vocabulary', 'The invoice', 'invoice'),
  ('vocabulary', 'an apple!', 'apple'),
  ('vocabulary', 'a', 'a'),
  ('vocabulary', 'Theory', 'theory'),
  ('vocabulary', 'Address', 'address'),
  ('vocabulary', 'ĐỊA CHỈ', 'địa chỉ'),
  ('vocabulary', 're‐schedule', 're-schedule'),
  ('vocabulary', 'it’s', 'it''s'),
  ('vocabulary', 'Café', 'café'),
  ('phrasalVerb', 'To Put Off', 'put off'),
  ('phrasalVerb', 'the put off', 'the put off'),
  ('grammar', 'To + V', 'to + v'),
  ('collocation', 'Make Something Clear', 'make sth clear'),
  ('collocation', 'give someone a hand', 'give sb a hand'),
  ('idiom', 'Keep Somebody Posted…', 'keep sb posted'),
  ('idiom', 'smb''s cup of tea', 'smb''s cup of tea'),
  ('idiom', 'break the ice', 'break the ice'),
  ('paraphrase', 'The Deadline — due date', 'the deadline - due date'),
  ('tip', '  ', ''),
  ('personalNote', 'Ghi chú: “Part 5”', 'ghi chú: "part 5"'),
  ('insight', 'Tôi hay nhầm thì?', 'tôi hay nhầm thì')) v(t, i, w) where eos.knowledge_normalized_key(t, i) is distinct from w)
  + (select count(*) from (values ('  N.  Địa   chỉ ', 'n. địa chỉ'), ('V. Giải quyết', 'v. giải quyết'), ('', '')) s(i, w) where eos.knowledge_sense_key(i) is distinct from w) as mismatches;
