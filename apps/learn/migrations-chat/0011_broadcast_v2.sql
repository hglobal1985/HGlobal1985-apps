-- 群發新架構（杜杜龍 2026-12-22「135 人就要 5 分鐘，2 萬人要好幾小時」）：廣播只記一筆，會員打開 App 時才放進他的對話（core/chat-broadcast.ts）。
-- v＝1 舊做法（已經一位一位複製進每個人的對話）；2 新做法。
-- state＝sched 預約中、live 已發出、erased 已收回。status 是舊欄位（新資料一律寫 done，舊版程式的排程才不會去碰）。
-- rev＝全部群發共用的流水號：發出、修改、收回都會拿到新的號碼；每位會員記自己處理到哪一號（chat_people.bc_rev）。
ALTER TABLE chat_broadcasts ADD COLUMN v INTEGER NOT NULL DEFAULT 1;
ALTER TABLE chat_broadcasts ADD COLUMN state TEXT NOT NULL DEFAULT 'live';
ALTER TABLE chat_broadcasts ADD COLUMN rev INTEGER NOT NULL DEFAULT 0;
-- 附件（照片、影片、檔案、課程教材連結、好友名片）：JSON 陣列 [{kind, body, ref}]，接在文字後面一則一則送。
ALTER TABLE chat_broadcasts ADD COLUMN parts TEXT NOT NULL DEFAULT '[]';
-- 預約發送的時間（空字串＝馬上發）；live_at＝實際發出的時間（訊息顯示的時間）。
ALTER TABLE chat_broadcasts ADD COLUMN send_at TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_broadcasts ADD COLUMN live_at TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_broadcasts ADD COLUMN edited_at TEXT NOT NULL DEFAULT '';
-- 已讀人數、推播送到幾台裝置。
ALTER TABLE chat_broadcasts ADD COLUMN read_n INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_broadcasts ADD COLUMN push_n INTEGER NOT NULL DEFAULT 0;
-- all＝1：全體會員（之後才註冊的新會員也看得到）；0＝發出當下符合條件的名單（chat_bc_to）。
ALTER TABLE chat_broadcasts ADD COLUMN all_members INTEGER NOT NULL DEFAULT 0;
UPDATE chat_broadcasts SET rev = id, live_at = created_at;
CREATE INDEX IF NOT EXISTS idx_chat_bc_rev ON chat_broadcasts(rev);

-- 有篩選條件（或夥伴用自己身分發）的群發：發出當下符合條件的會員名單。
CREATE TABLE IF NOT EXISTS chat_bc_to (
  bc INTEGER NOT NULL,
  sub TEXT NOT NULL,
  PRIMARY KEY (bc, sub)
) WITHOUT ROWID;

-- 每位會員處理到第幾號群發（發出、修改、收回）。現有會員：舊的三則已經在對話裡了，從目前最大號開始。
ALTER TABLE chat_people ADD COLUMN bc_rev INTEGER NOT NULL DEFAULT 0;
UPDATE chat_people SET bc_rev = (SELECT COALESCE(MAX(rev), 0) FROM chat_broadcasts);

-- 篩選多兩類（杜杜龍 2026-12-22）：duties＝App 管理員職務（超級管理員、總部秘書、審核員、會長…）、idents＝三種身份（安麗事業經營者／安麗會員消費者／非安麗會員）。
-- 每一類的「全部」存成 ["*"]＝這一類有任何一個值的人。
ALTER TABLE chat_broadcasts ADD COLUMN duties TEXT NOT NULL DEFAULT '[]';
ALTER TABLE chat_broadcasts ADD COLUMN idents TEXT NOT NULL DEFAULT '[]';
