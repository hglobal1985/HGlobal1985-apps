-- 操作紀錄照種類看（負責：3 後台）：每一種都從最新的往前讀，不用整張表掃過去。
CREATE INDEX audit_kind ON audit(kind, id);
