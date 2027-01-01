-- 第十一批（杜杜龍 2027-01-02）。只新增，舊的程式照常能跑。

-- 指定必播：1＝中心最上面的封面每一輪都先播到；和「中心封面不顯示」只能選一個。
ALTER TABLE photos ADD COLUMN must_cover INTEGER NOT NULL DEFAULT 0;

-- 扭蛋排行榜獎勵：哪一週、誰、第幾名、送了幾次問 AI。同一週同一個人只有一列，所以不會送兩次。
CREATE TABLE ask_tap_prizes (
  week TEXT NOT NULL,
  member_id TEXT NOT NULL,
  place INTEGER NOT NULL,
  n INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (week, member_id)
) WITHOUT ROWID;
