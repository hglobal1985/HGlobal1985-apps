-- 系列、課程的海報是直的還是橫的：短影音中間的四格是直的，要先放直的那一種。同一張圖只量一次（centers/schedules.ts 每十分鐘看有沒有新的）。
CREATE TABLE art_shapes (
  image TEXT PRIMARY KEY,                -- 圖的 R2 位置
  shape REAL NOT NULL                    -- 寬÷高；-1＝量不出來
) WITHOUT ROWID;
