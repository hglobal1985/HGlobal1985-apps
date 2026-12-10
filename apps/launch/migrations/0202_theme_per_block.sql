-- 杜杜龍 2026-12-10：影片教材（章節）的「主題」改成「同一個區塊只能一個」（原本整門課一個），
-- 拿掉「每門課只能一個主題章節」的唯一索引；單選改由伺服器 clearThemeInBlock 處理。
DROP INDEX IF EXISTS lessons_one_speaker;
