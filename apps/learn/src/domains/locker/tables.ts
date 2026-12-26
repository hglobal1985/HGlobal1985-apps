/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  lockers: { what: "雲端檔案：每一位的設定、個別指定的容量", members: { member_id: move("delete") }, both: { slug: "COALESCE(t.slug, f.slug)", code_ok: "MAX(t.code_ok, f.code_ok)", terms: "MAX(t.terms, f.terms)", quota_gb: "COALESCE(t.quota_gb, f.quota_gb)" }, backup: true },
  locker_folders: { what: "雲端檔案的資料夾", members: { owner_id: move("delete"), by_id: move("blank") }, backup: true },
  locker_files: { what: "雲端檔案", members: { owner_id: move("delete"), by_id: move("blank"), deleted_by: stay() }, files: ["file_key", "thumb_key"], backup: true },
  locker_codes: { what: "雲端檔案發出去過的分享編號", members: { owner_id: move("delete") }, backup: true },
  channel_seen: { what: "Line雲端頻道：每一位看過哪些", db: "events", members: { member_id: move("delete") }, backup: { skip: "推薦用的，九十天就清掉" } },
};
