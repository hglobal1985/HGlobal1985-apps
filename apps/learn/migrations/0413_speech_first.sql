-- 會員問 AI 改用 Claude（杜杜龍 2026-12-27）：白天不用再替問 AI 留額度，Cloudflare 的免費額度一早就全部拿來把聲音轉成文字。
UPDATE settings SET value_json = json_remove(value_json, '$.dayShare'), ver = ver + 1 WHERE key = 'speech' AND json_extract(value_json, '$.dayShare') = 50;
UPDATE versions SET n = n + 1 WHERE k = 'settings';
