-- 全站統計每天要數「這一天有幾個讚、幾筆訂閱、幾則留言」：照時間找得到，不用整張表掃過去（負責：3 後台）。
CREATE INDEX likes_at ON likes(at);
CREATE INDEX follows_at ON follows(at);
CREATE INDEX comments_at ON comments(created_at);
