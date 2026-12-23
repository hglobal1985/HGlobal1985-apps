-- AI 每日用量上限（杜杜龍 2026-12-24）：所有 Cloudflare AI 都先從 ai_usage 預扣額度，扣成功才呼叫。規則見 docs/rules/ai-center.md「每日用量上限」。
-- neurons＝每天免費額度那一份用掉多少；paid＝杜杜龍按「需付費」同意後另外用掉的；warn_at／full_at＝今天 80%、用完各通知過了沒。
ALTER TABLE ai_usage ADD COLUMN paid REAL NOT NULL DEFAULT 0;
ALTER TABLE ai_usage ADD COLUMN warn_at TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_usage ADD COLUMN full_at TEXT NOT NULL DEFAULT '';
-- 以前付費的點數只記在逐字稿批次自己的表，搬過來才算得出「這個月多花多少」
INSERT OR IGNORE INTO ai_usage (day, neurons) SELECT day, 0 FROM media_tr_usage WHERE paid_neurons > 0;
UPDATE ai_usage SET paid = COALESCE((SELECT u.paid_neurons FROM media_tr_usage u WHERE u.day = ai_usage.day), 0);
-- 每日上限自己一筆，不和別的 AI 設定放在一起（別的程式存設定時才不會把它蓋回舊的數字）
INSERT OR IGNORE INTO ui_settings (key, value, updated_at)
  SELECT 'ai_quota', json_object('dailyCap', COALESCE(json_extract(value, '$.dailyCap'), 9000)), strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM ui_settings WHERE key = 'ai_settings' AND json_valid(value);
-- 付費同意書：一次一筆，最多只能用到 max_neurons；status：quoted 報價中、active 已同意、spent 用完、done 結束
CREATE TABLE ai_grants (
  id TEXT PRIMARY KEY,
  by_sub TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'quoted',
  files INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  max_neurons INTEGER NOT NULL,
  used REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  approved_at TEXT NOT NULL DEFAULT '',
  until_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_ai_grants_status ON ai_grants(status, until_at);
-- 這份同意書包含哪些檔案（item＝tr:來源）；不在裡面的不能用這筆錢
CREATE TABLE ai_grant_items (
  item TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  PRIMARY KEY (item, grant_id)
) WITHOUT ROWID;
CREATE INDEX idx_ai_grant_items_grant ON ai_grant_items(grant_id);
-- 聲音內容的雜湊值 → 文字放在哪裡（kind：tr 課程教材、locker 雲端頻道、lesson 舊的單章節；ref＋part＝哪一筆的第幾段）
CREATE TABLE ai_speech (
  hash TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'busy',
  kind TEXT NOT NULL DEFAULT '',
  ref TEXT NOT NULL DEFAULT '',
  part INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
) WITHOUT ROWID;
-- 失敗次數：同一件工作最多重試 3 次（成功就刪掉）
CREATE TABLE ai_tries (
  item TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
) WITHOUT ROWID;
-- 以前轉好的還沒算過雜湊值：背景慢慢補（core/ai-speech.ts 的 backfillHashes）
ALTER TABLE media_tr ADD COLUMN hashed INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_media_tr_unhashed ON media_tr(src) WHERE status = 'done' AND hashed = 0;
-- 後台頁每 15 秒看一次「正在做、排隊中、最近做好的」：照這兩個索引直接拿前幾筆，不用整張表讀過再排序
CREATE INDEX idx_media_tr_wait ON media_tr(status, prio DESC, created_at, src);
CREATE INDEX idx_media_tr_done ON media_tr(done_at) WHERE status = 'done';
