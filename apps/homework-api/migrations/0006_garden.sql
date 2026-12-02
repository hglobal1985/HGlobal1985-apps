-- 後花園（杜杜龍 2026-12-02）：同一份作業的同學花園地圖，依總分由中央往外排。
-- garden_ranks：每天結算一次的位置（第一個打開後花園的人觸發，當天不再跳動；隔天重算，並與前一天比較顯示上升／下降）。
-- 只存位置編號，不存分數、不存姓名。
CREATE TABLE garden_ranks (
  activity_id TEXT NOT NULL,
  day TEXT NOT NULL,        -- YYYY-MM-DD（台灣時間）
  member_id TEXT NOT NULL,
  pos INTEGER NOT NULL,     -- 1＝最靠近中央
  PRIMARY KEY (activity_id, day, member_id)
);
CREATE INDEX garden_ranks_day ON garden_ranks (activity_id, day);

-- 後花園顯示本名（杜杜龍 2026-12-02 決定）：從中央「本名」欄位讀來的副本，和顯示名稱一樣由本人使用時更新。
ALTER TABLE people ADD COLUMN legal_name TEXT NOT NULL DEFAULT '';
