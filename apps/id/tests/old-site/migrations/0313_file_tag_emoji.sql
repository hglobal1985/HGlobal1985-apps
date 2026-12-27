-- 杜杜龍 2026-12-21：①「事業」改名「事業opp」時沒同步，自動同步又多長出一個新標籤；併回原本的標籤（編號 15、網址不變）。
INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at) SELECT item_id, 'ce2278ad1c', sort_at FROM file_brands WHERE brand_id = 'c8436d27da';
DELETE FROM file_brands WHERE brand_id = 'c8436d27da';
DELETE FROM file_cats WHERE id = 'c8436d27da' AND EXISTS (SELECT 1 FROM file_cats WHERE id = 'ce2278ad1c');
UPDATE file_cats SET name = '事業opp' WHERE id = 'ce2278ad1c';
-- ② 品牌與分類先自動補上合適的代表圖示（只補還沒設定的；之後可在「設定 › 標籤網址」改）。
UPDATE file_tag_links SET emoji = CASE id
  WHEN 'bew7qjy8' THEN '💇' WHEN 'bd884u6q' THEN '🌿' WHEN 'b26uchsx' THEN '💄' WHEN 'bgcbhead' THEN '💧'
  WHEN 'brb6uv89' THEN '🌬️' WHEN 'bs2pa2x5' THEN '⚡' WHEN 'b5q6btc5' THEN '🧴' WHEN 'bwy9wrpu' THEN '🧽'
  WHEN 'b6k7zky3' THEN '🤝' WHEN 'b79hw54q' THEN '🥗' WHEN 'bu4dvt6n' THEN '🍳' WHEN 'bd6bpk4q' THEN '🦷'
  WHEN 'bcqhzfq6' THEN '💼'
  WHEN 'c7fe1e59eb' THEN '🌱' WHEN 'ce2278ad1c' THEN '💰' WHEN 'c2742ffd6c' THEN '🩺' WHEN 'c078205f68' THEN '💎'
  WHEN 'c514ff52aa' THEN '❤️' WHEN 'ca30194249' THEN '🏓' WHEN 'c5d974bb6c' THEN '🚨' WHEN 'c57c76bc14' THEN '🎬'
  WHEN 'c949cd882d' THEN '💬' WHEN 'c57ad86448' THEN '🎓' WHEN 'c21e36a629' THEN '🏢' WHEN 'c4b65ce02b' THEN '🌏'
  WHEN 'c5fc0488d2' THEN '🔥' WHEN 'c4d71a56ba' THEN '🐣' WHEN 'c8b5d2330d' THEN '📰' WHEN 'ce2306ff69' THEN '🥦'
  WHEN 'c71bd03487' THEN '💵' WHEN 'c4eff09d08' THEN '🛍️' WHEN 'ca3d460788' THEN '🧪' WHEN 'ce4d246cad' THEN '🚰'
  WHEN 'c585fd861e' THEN '👥' WHEN 'c4654dea80' THEN '✨' WHEN 'c34f21f5a5' THEN '📸' WHEN 'c4976fe7cf' THEN '🧩'
  WHEN 'cfadf5c287' THEN '☕' WHEN 'c51d4f0603' THEN '🙋' WHEN 'c630abf780' THEN '💪' WHEN 'c7b4dfe6b0' THEN '👑'
  ELSE emoji END
WHERE emoji IS NULL OR emoji = '';
