-- 切頭尾（杜杜龍 2027-01-02）：AI 找到的開頭、結尾先放在這裡當草稿，他看過按「發布」才改教材的起訖；原始影片不動。
CREATE TABLE trims (
  lesson_id TEXT PRIMARY KEY,
  src TEXT NOT NULL,                     -- 看的是哪一份逐字稿（影片換過就不算數）
  state TEXT NOT NULL,                   -- draft 等他看、ask AI 沒把握、none 不用切、done 發布了、keep 他說不切（後兩種 AI 不可以再動）
  from_sec REAL,                         -- AI 建議從第幾秒開始；空白＝開頭不用切
  to_sec REAL,                           -- AI 建議到第幾秒結束；空白＝結尾不用切
  from_found TEXT NOT NULL DEFAULT '',   -- found 找到了、away 看過的地方都沒有、unsure 沒把握
  to_found TEXT NOT NULL DEFAULT '',
  from_why TEXT NOT NULL DEFAULT '',     -- AI 說的理由
  to_why TEXT NOT NULL DEFAULT '',
  set_from REAL,                         -- 他最後用的；和上面的差幾秒＝AI 差多少
  set_to REAL,
  why TEXT NOT NULL DEFAULT '',          -- 他改的原因（TRIM_WHY）
  made_by TEXT NOT NULL DEFAULT 'old',   -- AI 看的是哪一種稿子：old 舊的逐字稿、new 新主機的
  sound INTEGER NOT NULL DEFAULT 0,      -- 1＝連音樂、廣告的聲音都檢查過（舊的逐字稿聽不出來）
  by_id TEXT NOT NULL DEFAULT '',        -- 誰決定的
  at TEXT NOT NULL                       -- 草稿做好、或決定的時間
) WITHOUT ROWID;
CREATE INDEX trims_state ON trims (state, at);
