-- 群發：已經放進幾位會員的聊天室（放進去的那一刻加一）。以前發的照「拿到第幾號」回推，至少和看過的一樣多。
ALTER TABLE chat_broadcasts ADD COLUMN put_n INTEGER NOT NULL DEFAULT 0;
UPDATE chat_broadcasts SET put_n = MAX(read_n, (
  SELECT COUNT(*) FROM chat_people p WHERE p.bc_rev >= chat_broadcasts.rev AND p.sub <> chat_broadcasts.by_sub
    AND (chat_broadcasts.everyone = 1 OR EXISTS (SELECT 1 FROM chat_bc_to t WHERE t.bc = chat_broadcasts.id AND t.sub = p.sub))
)) WHERE state = 'live';
-- 總部信箱每一列要顯示最新的群發：直接找最近幾次已經發出的，不用整張表掃。
CREATE INDEX chat_broadcasts_live ON chat_broadcasts(sender, id DESC) WHERE state = 'live';
