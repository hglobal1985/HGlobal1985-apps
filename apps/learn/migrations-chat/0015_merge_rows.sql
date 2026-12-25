-- 兩個帳號合併時的留底（和 hg-learn 的一樣；七天內可以拆回，三十天後清掉）。
CREATE TABLE merge_rows (
  id INTEGER PRIMARY KEY,
  merge_key TEXT NOT NULL,
  tbl TEXT NOT NULL,
  col TEXT NOT NULL,
  moved INTEGER NOT NULL,
  row_json TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX merge_rows_key ON merge_rows(merge_key, tbl, col);
CREATE INDEX merge_rows_at ON merge_rows(at);
