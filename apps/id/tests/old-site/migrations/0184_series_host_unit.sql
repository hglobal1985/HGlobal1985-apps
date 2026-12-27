-- 系列卡的主辦單位（杜杜龍 2026-12-08）：設定後，整個系列新舊教材卡的主辦單位一律跟系列，教材卡改不掉；空字串＝不管（教材卡各自設定）。
ALTER TABLE series_settings ADD COLUMN host_unit TEXT NOT NULL DEFAULT '';
