-- 自建相簿（杜杜龍 2026-12-09）：超級管理員在相簿任何畫面按右下角＋「新增相簿」建立；可以多層（相簿裡再建相簿）。
-- 中心底下的相簿（中心 EDM、中心封面照片、中心課表資料夾，或它們底下的自建相簿）：該中心有「中心相片」權限的人也能建、能上傳。
-- parent：''＝相簿首頁的獨立相簿；'group:類別代碼'＝某個類別裡；'center:edm'／'center:cover'／'schedule'＝中心資料夾（中心看 center_key，中心改名時由 center-reconcile 一起換）；
--         'album:編號'＝另一本自建相簿裡；其他（series:…、course:…、block:…、person:…）＝那個資料夾裡。
-- 照片沿用 cover_media（owner_kind='course'、owner_key＝'alb:'＋相簿編號，和食譜照片 rcp: 同一個做法）。
CREATE TABLE IF NOT EXISTS custom_albums (
  id TEXT PRIMARY KEY,
  parent TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  center_key TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS custom_albums_parent ON custom_albums (parent, center_key);
