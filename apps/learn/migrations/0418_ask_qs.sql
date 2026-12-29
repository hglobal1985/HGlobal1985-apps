-- 「問 AI 某某」的題目：一題一列，後台可以找、改、加、刪（杜杜龍 2026-12-29：每一堂課的逐字稿至少 10 題，放進扭蛋和「全部題目」）。
CREATE TABLE ask_qs (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,                 -- 上台的人（同一個人有好幾個編號時，用排最前面的那一個）
  play TEXT NOT NULL DEFAULT '',           -- 出自哪一段影片；空白＝不分哪一堂（自己加的才有）
  q TEXT NOT NULL,
  word TEXT NOT NULL,                      -- 拿掉空格、標點，看是不是同一題
  ai INTEGER NOT NULL DEFAULT 1,           -- 1＝AI 出的，0＝後台自己加的
  edit_id TEXT,                            -- 誰改過、誰加的
  off INTEGER NOT NULL DEFAULT 0,          -- 1＝刪掉了；留著一列，AI 才不會又出一樣的
  size INTEGER NOT NULL DEFAULT 0,         -- 這件事講了多少字：講得多的排前面
  at TEXT NOT NULL
) WITHOUT ROWID;
CREATE UNIQUE INDEX ask_qs_word ON ask_qs (person_id, word);
-- 每一位的每一堂，AI 出題做到哪裡。
CREATE TABLE ask_made (
  person_id TEXT NOT NULL,
  play TEXT NOT NULL,
  want INTEGER NOT NULL,                   -- 那時候設定至少幾題；設定調高了重新算次數
  tries INTEGER NOT NULL DEFAULT 0,        -- 出過幾次了還不夠：太短的課試幾次就停
  at TEXT NOT NULL,
  PRIMARY KEY (person_id, play)
) WITHOUT ROWID;
-- 以前整理好的建議問題搬過來，不用再請 AI 出一次。ask_starts 不再使用，留著當底。
INSERT OR IGNORE INTO ask_qs (id, person_id, play, q, word, size, at)
SELECT 'aq_' || lower(hex(randomblob(9))), s.person_id, json_extract(x.value, '$.play'), json_extract(x.value, '$.q'), lower(rtrim(replace(json_extract(x.value, '$.q'), ' ', ''), '?？。!！')), 1000 - x.key, s.at
FROM ask_starts s, json_each(s.list_json) x WHERE json_extract(x.value, '$.q') IS NOT NULL AND json_extract(x.value, '$.play') IS NOT NULL;
