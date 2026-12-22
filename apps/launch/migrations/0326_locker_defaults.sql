-- 儲存櫃設定「新檔案預設誰看得到」（杜杜龍 2026-12-22）：LINE 傳來的、手動上傳的各一個；空＝沒設定（LINE＝公開、手動上傳＝每次都問）。
-- 內容是 JSON：{"level":"team"} 或 {"level":"custom","rule":{…}}
ALTER TABLE lockers ADD COLUMN def_line TEXT;
ALTER TABLE lockers ADD COLUMN def_upload TEXT;
