/**
 * 行動大學每週備份（生態系統功能 4 weekly_backup，杜杜龍 2026-11-27；共用模組 packages/server-shared/src/weekly-backup.ts）。
 * 排程（每 10 分鐘）呼叫；中央設定的星期、台北 03:00 把永久資料匯出到 R2（bucket `learn`）的 backups/<日期>/，同一天只做一次。
 * 資料表與欄位明確列在 LAUNCH_BACKUP_TABLES；新資料表預設不備份，要備份就加進來並更新測試（tests/weekly-backup.test.ts 會檢查欄位真的存在、沒有敏感欄位）。
 * 不含：登入與暫存（sessions、各種 ticket、驗證用資料）、Google 雲端授權（drive_link）、課程邀請碼、推播訂閱、
 *   中央快取（member_profiles、member_contacts、central_snapshots）、統計與用量、搜尋向量與逐字稿、Amway 資料；圖檔與附件本體本來就在 R2。
 * 失敗時寫日誌並發站內通知給每位總部管理員（notifications，type = system；推播照既有流程）。
 */
import { runWeeklyBackup, taipeiNow, type BackupBucket, type BackupConfig, type BackupDb } from "../../../packages/server-shared/src/weekly-backup.ts";
import { APP_ID, fetchEcoBackupConfig } from "./central.ts";
import type { Env } from "./d1.ts";

export const LAUNCH_BACKUP_TABLES: Readonly<Record<string, readonly string[]>> = {
  courses: ["id", "title", "subtitle", "category", "price_twd", "min_rank_code", "theme", "status", "sort_order", "created_at", "updated_at", "description", "guidance_unit", "host_unit", "host_center_key", "free_from", "free_until", "review_group_id", "allow_president", "edm_key", "cover_key", "cover_bg_id", "art_version", "event_start", "event_end", "is_public", "price_tba", "edm_view_y", "hide_home", "location", "location_none", "show_lesson_dates", "sheet_strip", "diamond_free", "early_bird", "early_price_twd", "early_until", "series", "is_online", "show_full", "chapter_covers", "cover_rect", "created_by_sub", "edited_by_name", "edited_at", "auto_cover", "center_course", "is_shorts", "url_name", "is_list", "review_roles", "view_scope", "hide_guests", "mat_url", "series_order", "use_brand_logo", "brand_id", "brand_ids", "zone", "series_hidden", "is_package", "invite_only", "block_photos"],
  course_runs: ["id", "course_id", "title", "starts_at", "location", "register_until", "capacity", "price_twd", "status", "created_at"],
  lessons: ["id", "course_id", "position", "title", "duration_minutes", "media_type", "media_ref", "start_seconds", "end_seconds", "run_id", "event_date", "sharer", "sharer_rank", "sharer_title", "cover_key", "poster_key", "art_version", "auto_cover", "kind", "is_full", "is_speaker", "is_summary", "brand_id", "brand_ids", "categories", "in_sheet", "yt_checked_at", "link_block_id"],
  lesson_attachments: ["id", "lesson_id", "course_id", "name", "r2_key", "blob_hash", "size", "content_type", "kind", "link_url", "att_type", "created_by", "created_at"],
  lesson_extras: ["id", "lesson_id", "course_id", "name", "kind", "r2_key", "blob_hash", "link_url", "att_type", "size", "content_type", "position", "created_by", "created_at"],
  orders: ["id", "member_sub", "member_name_snapshot", "status", "total_twd", "reject_reason", "reviewed_by_sub", "reviewed_at", "created_at", "center_key", "center_label", "hglobal", "deferred", "paid_twd", "pay_method", "paid_at", "revoked_at", "legal_name", "pay_ref", "join_method"],
  order_items: ["order_id", "course_id", "title_snapshot", "price_twd", "run_id"],
  order_payments: ["id", "order_id", "method", "last5", "friend_name", "paid_at", "created_at"],
  order_events: ["id", "order_id", "actor_sub", "actor_name", "actor_title", "action", "reason_code", "message", "note", "created_at"],
  enrollments: ["member_sub", "course_id", "run_id", "source_order_id", "granted_at", "hidden"],
  course_comments: ["id", "course_id", "member_sub", "member_name", "body", "status", "hidden_by_sub", "created_at", "lesson_id", "parent_id", "edited_at", "mentions", "at_sec", "pinned_at", "pinned_by"],
  // 讚（杜杜龍 2026-12-23）：每一筆教材的讚（會員、訪客人數）、留言的讚。
  lesson_likes: ["lesson_id", "member_sub", "created_at"],
  lesson_guest_likes: ["lesson_id", "n"],
  comment_likes: ["comment_id", "liker_sub", "created_at"],
  course_editors: ["center_key", "center_label", "member_sub", "member_name", "can_create", "can_edit_others", "can_delete_others", "added_by_sub", "created_at", "updated_at"],
  review_groups: ["id", "name", "owner_center_key", "owner_center_label", "created_by_sub", "created_at"],
  review_group_members: ["group_id", "center_key", "center_label", "member_sub", "member_name", "duty", "added_by_sub", "created_at"],
  review_log: ["id", "field_key", "field_label", "applicant_sub", "applicant_name", "from_text", "to_text", "status", "decided_by_sub", "decided_by_name", "created_at", "decided_at", "final_text"],
  achievements: ["id", "name", "description", "icon", "condition_type", "threshold", "course_id", "feature", "lesson_id", "active", "sort_order", "created_at", "difficulty", "unit", "series"],
  member_achievements: ["member_sub", "achievement_id", "earned_at"],
  learning_started: ["member_sub", "course_id", "hidden", "created_at"],
  lesson_progress: ["member_sub", "lesson_id", "course_id", "completed_at"],
  ranks: ["code", "name", "sort_order"],
  series_settings: ["series", "title", "show_in_all", "updated_at", "template"],
  my_lists: ["id", "owner_sub", "owner_name", "owner_avatar", "number", "title", "slug", "cover_item_id", "clicks", "position", "created_at", "show_rank", "cover_mode", "cover_key", "cover_bg_id", "cover_ver", "cover_text", "cover_text_on", "cover_color", "subtitle", "show_card"],
  my_list_items: ["id", "list_id", "kind", "ref", "ref2", "note", "position", "created_at"],
  // Line儲存櫃（杜杜龍 2026-12-11）：誰的儲存櫃、資料夾、每個檔案放在哪、共同協作者、LINE 綁定（檔案本體在雲端儲存，不在這份備份裡）。
  lockers: ["owner_sub", "owner_name", "slug", "center_key", "center_label", "visibility", "min_rank", "created_at"], // 連結鑰匙、邀請鑰匙不備份（還原後由主人重新產生）
  locker_members: ["owner_sub", "member_sub", "member_name", "member_avatar", "added_at"],
  // 檔案總管（杜杜龍 2026-12-19）：檔案本體在 R2 的 blob/，這裡備份「哪個指紋是哪個檔」與品牌、版本、哪裡在用。
  file_blobs: ["hash", "r2_key", "thumb_key", "bytes", "mime", "created_at"],
  file_meta: ["item_id", "ftype", "aud", "ver", "pages", "note", "source", "ver_name", "ver_at", "updated_at", "folder_id", "expire_on", "downloads", "expire_by", "expire_told"],
  file_text: ["item_id", "body", "at"],
  file_log: ["id", "item_id", "name", "action", "detail", "by_sub", "by_name", "at"],
  file_folders: ["id", "parent_id", "name", "aud", "level", "level_rule", "created_by", "created_at"],
  file_brands: ["item_id", "brand_id", "sort_at"],
  file_versions: ["id", "item_id", "ver", "blob_hash", "name", "mime", "bytes", "by_name", "uploaded_at", "replaced_at"],
  file_uses: ["item_id", "kind", "ref_id", "course_id", "lesson_id", "created_at"],
  locker_folders: ["id", "owner_sub", "parent_id", "name", "slug", "created_by", "created_at"],
  locker_items: ["id", "owner_sub", "folder_id", "kind", "name", "r2_key", "thumb_key", "url", "mime", "bytes", "bytes_before", "width", "height", "duration_sec", "compress", "source", "src_ref", "created_by", "created_name", "views", "created_at", "src_meta"],
  line_binds: ["line_user_id", "member_sub", "line_name", "target_owner", "bound_at"],
  recipe_categories: ["id", "name", "position", "created_by", "created_at"],
  recipes: ["id", "title", "category_id", "body", "status", "author_sub", "author_name", "created_at", "updated_at", "number", "author_center_key", "author_center_label"],
  announcements: ["id", "body", "enabled", "position", "created_by", "created_at", "updated_at"],
  quotes: ["id", "body", "created_by", "created_at"],
  // 短影音推薦（杜杜龍 2026-12-22）：設定的每一次修改、影片關鍵字（人工改過的救不回來）、關鍵字字典。
  reel_rec_log: ["id", "at", "by_name", "text", "doc"],
  lesson_keywords: ["lesson_id", "word", "src", "quote", "sec", "at"],
  lesson_kw_state: ["lesson_id", "basis", "locked", "tries", "at"],
  kw_words: ["word", "status", "into_word", "at"],
};

/** 測試用：直接給設定（不連中央）。 */
export async function runLaunchBackup(env: Env, now: Date, config?: BackupConfig | null): Promise<number> {
  const cfg = config !== undefined ? config : taipeiNow(now).hour === 3 ? await fetchEcoBackupConfig() : null; // 只有台北 03 點才需要問中央（其他時間一定不備份）
  const db = env.DB;
  return runWeeklyBackup({
    db: db as unknown as BackupDb,
    bucket: env.MEDIA as unknown as BackupBucket | undefined,
    appId: APP_ID,
    appLabel: "行動大學",
    tables: LAUNCH_BACKUP_TABLES,
    config: cfg,
    now,
    onFailure: async ({ date }) => {
      // 每位總部管理員各一則（杜杜龍 2026-12-06 通知重新規劃：不再有共用的角色通知）。
      await db
        .prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link) SELECT lower(hex(randomblob(16))), member_sub, 'system', ?, ?, ? FROM member_contacts WHERE is_admin = 1")
        .bind("每週備份失敗", `${date} 的每週備份沒有完成，請盡快請開發人員檢查（備份只存在 R2，不會影響使用）。`, "/notices")
        .run();
    },
  });
}
