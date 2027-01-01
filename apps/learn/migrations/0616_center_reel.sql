-- 中心的封面和相簿（杜杜龍 2027-01-01）：自己挑相簿封面、照片和相簿可以設「中心封面不顯示」、每個中心可以改自己的封面怎麼放。
ALTER TABLE center_albums ADD COLUMN cover_id TEXT;                         -- 自己挑的封面（photos.id）；NULL、照片不在這一本了＝最前面那一張
ALTER TABLE center_albums ADD COLUMN off_cover INTEGER NOT NULL DEFAULT 0;  -- 1＝整本不放進中心封面，之後放進來的也一樣
ALTER TABLE photos ADD COLUMN off_cover INTEGER NOT NULL DEFAULT 0;         -- 1＝不放進中心封面；相簿裡照樣看得到
ALTER TABLE center_info ADD COLUMN reel_json TEXT NOT NULL DEFAULT '{}';    -- 這個中心自己改的封面設定（ReelShow 的一部分）；沒改的跟著後台
INSERT INTO versions (k, n) VALUES ('centers', 1) ON CONFLICT(k) DO UPDATE SET n = n + 1;
