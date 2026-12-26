-- 中心一起種的樹：每個月結算一次，看課時數夠多就算種成一棵。
CREATE TABLE grove_months (
  unit_id TEXT NOT NULL,
  ym TEXT NOT NULL,
  seconds INTEGER NOT NULL DEFAULT 0,
  people INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (unit_id, ym)
) WITHOUT ROWID;
