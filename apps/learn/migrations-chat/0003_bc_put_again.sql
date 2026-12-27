-- 群發：預覽版那幾個小時，正式版還不會在「放進聊天室」時加一，上線時照同樣的算法再補算一次（只會變多，不會變少）。
UPDATE chat_broadcasts SET put_n = MAX(put_n, read_n, (
  SELECT COUNT(*) FROM chat_people p WHERE p.bc_rev >= chat_broadcasts.rev AND p.sub <> chat_broadcasts.by_sub
    AND (chat_broadcasts.everyone = 1 OR EXISTS (SELECT 1 FROM chat_bc_to t WHERE t.bc = chat_broadcasts.id AND t.sub = p.sub))
)) WHERE state = 'live';
