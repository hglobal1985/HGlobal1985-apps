-- 短影音分享網址的密碼（杜杜龍 2026-12-23）：同一個網路 10 分鐘內猜錯 20 次就暫停 10 分鐘。只增加新表。
-- net＝網路位置的比對碼（不存 IP）；at＝這一輪從什麼時候開始算、until＝暫停到什麼時候（毫秒）。一天前的紀錄會自動清掉。
CREATE TABLE IF NOT EXISTS reel_pass_tries (
  net TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL DEFAULT 0,
  until INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
