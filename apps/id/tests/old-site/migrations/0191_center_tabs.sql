-- 【已不使用】杜杜龍 2026-12-09 當天改回「全部中心卡共用」（畫面設定 centerTabs），這個欄位留著不用（已套用到正式資料庫，不刪檔以免編號錯亂）。
-- 中心卡分類標籤改成各中心獨立設定（杜杜龍 2026-12-09）：課表／EDM／重播／相簿的顯示名稱、順序、隱藏。
-- 存 JSON（CenterTabSetting[]）；空字串＝還沒設定，沿用預設。
ALTER TABLE center_cover_cfg ADD COLUMN tabs TEXT NOT NULL DEFAULT '';
