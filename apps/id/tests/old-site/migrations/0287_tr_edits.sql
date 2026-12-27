-- 逐字稿改錯字紀錄（杜杜龍 2026-12-18）：
-- kind：auto＝超級管理員自己改（文字直接生效、AI 找出的詞自動進詞庫）；owner＝上傳者改自己的（文字已生效、詞要杜杜龍審核）；
--       member＝其他會員幫忙改（文字與詞都要杜杜龍審核通過才生效）。
-- status：pending 待審核｜approved 已採用｜rejected 不採用｜auto 自動處理完。ai：wait 還沒分析｜run 分析中｜done｜fail。
CREATE TABLE IF NOT EXISTS tr_edits (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  kind TEXT NOT NULL,
  before TEXT NOT NULL,
  after TEXT NOT NULL,
  by_sub TEXT NOT NULL,
  by_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  ai TEXT NOT NULL DEFAULT 'wait',
  terms TEXT NOT NULL DEFAULT '[]',
  added TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_tr_edits_status ON tr_edits(status, created_at);
CREATE INDEX IF NOT EXISTS idx_tr_edits_by ON tr_edits(by_sub, status);
-- 有新的待審核時要通知誰：開過審核頁、或自己改過逐字稿的超級管理員。
CREATE TABLE IF NOT EXISTS tr_edit_watchers (sub TEXT PRIMARY KEY);
