-- 舊的 7 位數分享者臨時網址永久撤銷（杜杜龍 2026-12-07），不保留轉址；之後用 speaker＋2 位數起跳的新編號，名字下次出現時重新配發。
DELETE FROM sharer_codes WHERE length(code) = 14;
