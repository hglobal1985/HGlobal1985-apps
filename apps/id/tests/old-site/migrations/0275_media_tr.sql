-- 教材逐字稿批次（杜杜龍 2026-12-17）：全站影片／音檔教材的逐字稿。
-- 以「聲音來源」為單位（src＝種類:編號；同一支影片切成好幾個章節只轉一次），教材用自己的起訖秒數取出對應的段落。
CREATE TABLE IF NOT EXISTS media_tr (
  src TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'queued',
  stage TEXT NOT NULL DEFAULT '',
  pct INTEGER NOT NULL DEFAULT 0,
  parts_total INTEGER NOT NULL DEFAULT 0,
  parts_done INTEGER NOT NULL DEFAULT 0,
  model TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  tries INTEGER NOT NULL DEFAULT 0,
  prio INTEGER NOT NULL DEFAULT 0,
  by_sub TEXT NOT NULL DEFAULT '',
  file_key TEXT NOT NULL DEFAULT '',
  file_tmp INTEGER NOT NULL DEFAULT 0,
  mux_asset TEXT NOT NULL DEFAULT '',
  mux_rend TEXT NOT NULL DEFAULT '',
  mux_made INTEGER NOT NULL DEFAULT 0,
  wake_at TEXT NOT NULL DEFAULT '',
  claimed_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  done_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_media_tr_status ON media_tr(status, prio, created_at);
CREATE TABLE IF NOT EXISTS media_tr_parts (
  src TEXT NOT NULL,
  part INTEGER NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (src, part)
);
-- 每天（UTC 日期，和 AI 免費額度同一天）用掉多少：minutes＝轉了幾分鐘；paid_neurons＝超過免費額度、要付費的點數
CREATE TABLE IF NOT EXISTS media_tr_usage (
  day TEXT PRIMARY KEY,
  minutes REAL NOT NULL DEFAULT 0,
  paid_neurons REAL NOT NULL DEFAULT 0
);
