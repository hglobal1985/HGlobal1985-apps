-- 系列底下子課程頁網址最末端的編號方式（杜杜龍 2026-12-07）：number＝依序數字（1、2、3…）、year＝活動年份（2026）。同系列全體一致。
ALTER TABLE series_settings ADD COLUMN child_url_mode TEXT NOT NULL DEFAULT 'number';
