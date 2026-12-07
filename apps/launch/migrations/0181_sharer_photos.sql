-- 分享者的正式人物封面照（杜杜龍 2026-12-07：在「分享者與會員綁定」設定頁可以直接修改人物封面照片）。
-- 一位分享者（名字鍵）一張：photo_key＝原始照片（保留原始尺寸，畫質依「設定 › 儲存空間管理」的一般圖片壓縮）、
-- photo_crop＝手動指定的正方形裁切範圍（原圖像素 JSON）、cover_key＝裁切後的封面（長邊與畫質依一般圖片設定）。
-- 顯示順序：音檔教材自己的封面 → 這裡的正式人物照 → 這位分享者最近一堂音檔的封面 → 已綁定會員的頭像。
CREATE TABLE sharer_photos (
  name_key TEXT PRIMARY KEY,
  sharer_name TEXT NOT NULL,
  photo_key TEXT,
  photo_crop TEXT,
  cover_key TEXT,
  art_version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
