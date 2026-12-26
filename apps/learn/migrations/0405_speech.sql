-- 逐字稿：課程的影片、聲音檔和雲端檔案共用同一份；同一段聲音全站只轉一次（負責：4 編）

CREATE TABLE transcripts (               -- 一支影片或聲音一筆
  src TEXT PRIMARY KEY,                  -- 和 media.id 一樣：yt:編號、mux:編號、r2:檔案位置
  state TEXT NOT NULL DEFAULT 'queued',  -- packages/shared/src/speech.ts 的 SPEECH_STATE（none 不存）
  lane TEXT NOT NULL DEFAULT 'batch',    -- batch＝後台整批（看總開關）；file＝會員自己的檔案（用他今天的分鐘）
  prio INTEGER NOT NULL DEFAULT 0,       -- 大的先做
  parts INTEGER NOT NULL DEFAULT 0,      -- 要轉的一共幾分鐘（還沒量過是 0）
  have_json TEXT NOT NULL DEFAULT '[]',  -- 哪幾分鐘轉好了：[[0,59],[80,95]]
  stage TEXT NOT NULL DEFAULT '',        -- 正在做哪一步
  note TEXT NOT NULL DEFAULT '',         -- 為什麼沒做成、在等什麼
  audio_key TEXT,                        -- 只取出來的聲音，轉好就刪；YouTube 的在 yt_audio，永遠留著
  mux_json TEXT,                         -- 請 Mux 準備的聲音檔：哪一支、是不是我們請它做的（用完請它刪掉）
  tries INTEGER NOT NULL DEFAULT 0,
  wake_at TEXT NOT NULL DEFAULT '',      -- 這個時間以前先不用看
  held_until TEXT NOT NULL DEFAULT '',   -- 有人正在做
  pay_id TEXT NOT NULL DEFAULT '',       -- 用哪一位會員今天的分鐘（後台整批的是空白）
  by_id TEXT NOT NULL DEFAULT '',        -- 誰按的
  raw_view INTEGER NOT NULL DEFAULT 0,   -- 1＝給大家看原始聽稿，不用校過、改過的
  polish_tries INTEGER NOT NULL DEFAULT 0,
  polish_until TEXT NOT NULL DEFAULT '',
  polish_micro INTEGER NOT NULL DEFAULT 0, -- 校這一份花了多少（百萬分之一美元）
  summary TEXT NOT NULL DEFAULT '',      -- AI 寫的重點
  redo_at TEXT NOT NULL DEFAULT '',      -- 什麼時候按「從頭再轉一次」；那之前聽寫過的一模一樣的聲音不拿來用
  told INTEGER NOT NULL DEFAULT 0,       -- 1＝關鍵字、搜尋、重點都已經用這一版的文字做過了
  sum_at TEXT NOT NULL DEFAULT '',       -- 重點什麼時候再寫一次（沒寫成的六小時後；放棄的是 9999）
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  done_at TEXT
) WITHOUT ROWID;
CREATE INDEX transcripts_next ON transcripts (state, prio DESC, created_at);
CREATE INDEX transcripts_untold ON transcripts (src) WHERE told = 0 AND state = 'done';
CREATE INDEX transcripts_audio ON transcripts (audio_key) WHERE audio_key IS NOT NULL;

CREATE TABLE transcript_parts (          -- 一分鐘一筆
  src TEXT NOT NULL,
  part INTEGER NOT NULL,                 -- 第幾分鐘，從 0 開始
  lines_json TEXT NOT NULL DEFAULT '[]', -- [[開始,結束,文字]…]，秒數從這一分鐘開頭算
  raw_json TEXT,                         -- AI 剛聽寫出來的樣子，永遠留著；和上面一樣時是空的
  polished_at TEXT,                      -- Claude 校過；'-'＝不用校（會員自己的檔案、整分鐘沒有人講話）
  edited_at TEXT,                        -- 人改過：AI 不可以再動
  find_id INTEGER NOT NULL DEFAULT 0,    -- 在全文搜尋裡的編號；0＝還沒放進去
  PRIMARY KEY (src, part)
) WITHOUT ROWID;
CREATE INDEX transcript_parts_find ON transcript_parts (find_id);
CREATE INDEX transcript_parts_rough ON transcript_parts (src, part) WHERE polished_at IS NULL AND edited_at IS NULL;

-- Claude 每個月的花費裡，有多少是校稿用掉的：校稿有自己的每月上限。
ALTER TABLE ai_spend ADD COLUMN polish_micro INTEGER NOT NULL DEFAULT 0;
-- 「重做一次」要先忘掉這支影片以前轉過的紀錄，不然會直接拿舊的來用。
CREATE INDEX ai_speech_src ON ai_speech (src);

-- 影片裡講過哪些字。只存索引、不存文字；改過的那一分鐘換一個新編號，舊的對不到就自然沒有了。
CREATE VIRTUAL TABLE speech_find USING fts5(words, content = '', detail = none, tokenize = 'unicode61 remove_diacritics 0');

CREATE TABLE transcript_files (          -- 哪些雲端檔案開了逐字稿
  file_id TEXT PRIMARY KEY,
  src TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  shown INTEGER NOT NULL DEFAULT 1,      -- 0＝主人關掉，別人看不到
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX transcript_files_src ON transcript_files (src);

CREATE TABLE transcript_fixes (          -- 有人改錯字：改了什麼、有沒有審過、裡面有哪些專有名詞
  id TEXT PRIMARY KEY,
  src TEXT NOT NULL,
  part INTEGER NOT NULL,
  from_sec REAL NOT NULL,
  to_sec REAL NOT NULL,
  kind TEXT NOT NULL,                    -- admin 超級管理員（馬上生效）owner 檔案主人（馬上生效）member 幫忙改（要審）
  state TEXT NOT NULL,                   -- wait yes no auto
  before TEXT NOT NULL,
  after TEXT NOT NULL,
  ai TEXT NOT NULL DEFAULT 'wait',       -- AI 找專有名詞：wait done fail
  terms_json TEXT NOT NULL DEFAULT '[]',
  added_json TEXT NOT NULL DEFAULT '[]', -- 真的加進詞庫的
  at_kind TEXT NOT NULL,                 -- 從哪裡改的：lesson、file
  at_id TEXT NOT NULL,
  by_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
) WITHOUT ROWID;
CREATE INDEX transcript_fixes_state ON transcript_fixes (state, created_at);
CREATE INDEX transcript_fixes_by ON transcript_fixes (by_id, state);
CREATE INDEX transcript_fixes_src ON transcript_fixes (src);
CREATE INDEX transcript_fixes_ai ON transcript_fixes (created_at) WHERE ai = 'wait';

CREATE TABLE glossary (                  -- 專有名詞：正確寫法、常聽錯成什麼。只在顯示時換字，不改原本的逐字稿
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT '',     -- 空白＝全站；其他是會員自己的（只用在他自己的檔案）
  term TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  wrongs_json TEXT NOT NULL DEFAULT '[]',
  hint INTEGER NOT NULL DEFAULT 0,       -- 1＝聽寫以前先告訴 AI 有這個詞
  note TEXT NOT NULL DEFAULT '',
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE UNIQUE INDEX glossary_term ON glossary (owner_id, term);

CREATE TABLE yt_audio (                  -- 取回來的 YouTube 聲音：永遠不刪，一支影片一份
  video TEXT PRIMARY KEY,
  audio_key TEXT NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER NOT NULL DEFAULT 0,
  way TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE yt_audio_log (              -- 每一次請外面的服務取聲音
  id INTEGER PRIMARY KEY,
  video TEXT NOT NULL,
  way TEXT NOT NULL,
  ok INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  ms INTEGER NOT NULL DEFAULT 0,
  calls INTEGER NOT NULL DEFAULT 0,      -- 用掉幾次（YouTube MP3 是點數）
  bytes INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
);
CREATE INDEX yt_audio_log_way ON yt_audio_log (way, at);
CREATE TABLE yt_ways (                   -- 三款服務現在能不能用
  way TEXT PRIMARY KEY,
  rest_until TEXT NOT NULL DEFAULT '',   -- 休息到什麼時候
  why TEXT NOT NULL DEFAULT '',
  bad INTEGER NOT NULL DEFAULT 0,        -- 連續幾次不行
  since TEXT NOT NULL DEFAULT ''         -- 這一期的額度從什麼時候開始算
) WITHOUT ROWID;
