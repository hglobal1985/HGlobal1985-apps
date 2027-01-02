-- NAS 上的微信影片在短影音放哪一類：管理員自己選的才有一列，沒有的照標籤自動分（杜杜龍 2027-01-02）。只新增，舊的程式照常能跑。
CREATE TABLE reel_films (
  file_id TEXT PRIMARY KEY,            -- locker_files.id
  topics TEXT NOT NULL,                -- food,beauty…；空白＝只在推薦出現；off＝不放進短影音
  by_id TEXT NOT NULL,
  at TEXT NOT NULL
) WITHOUT ROWID;
