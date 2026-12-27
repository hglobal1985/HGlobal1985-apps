-- 夫妻共用一個會員編號時，誰是 -1（杜杜龍 2026-12-27：單方改就生效，另一位自動變 -2）。空的＝沒有人改過，照原本給的。
ALTER TABLE dists ADD COLUMN code_first TEXT;
CREATE INDEX dists_code_first ON dists (code_first) WHERE code_first IS NOT NULL;
