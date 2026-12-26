/**
 * 舊網站的資料庫和檔案桶整份留著、只能看（杜杜龍 2026-12-25 決定）。只有一種情況會動到它們：
 * 會員刪除帳號時，把他在裡面的資料和檔案一起清掉。沒有綁舊資料庫的地方（本機、演練）什麼都不做。
 * 舊資料庫不會再多新的表，所以清單寫死；「誰改的、誰審的」只剩一串編號，看不出是誰，留著。
 */
import type { Base } from "../../kernel/base.ts";
import { rows, st, write } from "../../kernel/db.ts";

type Lists = Record<string, string>;
/** 欄位 → 有這個欄位、整列都是「他的」的舊表。 */
export const OLD_LEARN: Lists = {
  member_sub:
    "brand_subs center_subscriptions center_views channel_subs comment_blocks course_comments course_editors course_opens course_reviewers download_tickets enrollments feature_uses feedback_reports import_progress invite_attempts invite_claims learning_started lesson_likes lesson_progress lesson_watch line_binds line_editor_mode line_friends line_offers line_pair_codes line_unbound line_undo locker_bind_requests locker_comments locker_item_likes locker_members locker_quota_overrides locker_transcripts locker_wechat_members mail_log mail_prefs material_downloads member_achievements member_cards member_contacts member_devices member_hglobal member_prefs monthly_reports orders push_log push_subscriptions review_group_members reviewer_rules series_views sessions sharer_links task_remind transcribe_overrides transcribe_usage yt_audio_log",
  owner_sub: "channel_subs file_trash locker_comments locker_folders locker_items locker_members locker_share_alias locker_share_seq locker_transcripts lockers my_list_number_moves my_lists",
  sub: "drive_oauth_state feedback_watchers member_art_rights member_profiles reel_events space_events space_hides space_saves tr_edit_watchers tr_glossary_mine",
  liker_sub: "comment_likes", reporter_sub: "comment_reports", blocked_sub: "comment_blocks", recipient_sub: "notifications", applicant_sub: "review_log", inviter_sub: "invite_claims invite_clicks", who: "daily_active",
};
export const OLD_CHAT: Lists = { sub: "chat_bc_to chat_friends chat_line_read chat_links chat_members chat_people chat_tags", friend_sub: "chat_friends", other_sub: "chat_links chat_tags" };
const wipe = (x: Lists): string[] => Object.entries(x).flatMap(([col, list]) => list.split(" ").map((t) => `DELETE FROM ${t} WHERE ${col} = ?`));
/** 東西要留（食譜、別人的資料夾裡的檔案、操作紀錄），只把他的名字拿掉。 */
const NAMES = [
  "UPDATE recipes SET author_name = '' WHERE author_sub = ?", "UPDATE locker_items SET created_name = '' WHERE created_by = ?", "UPDATE audit_log SET detail = '' WHERE target_id = ?",
];
/** 只有他在用的檔案；同一份內容別人也有、或是放在教材裡的，不可以刪。 */
const FILES = `SELECT a.k FROM (SELECT r2_key k FROM locker_items WHERE owner_sub = ?1 UNION SELECT thumb_key FROM locker_items WHERE owner_sub = ?1 UNION SELECT shot_key FROM feedback_reports WHERE member_sub = ?1 UNION SELECT audio_key FROM feedback_reports WHERE member_sub = ?1) a
  WHERE a.k <> '' AND NOT EXISTS (SELECT 1 FROM locker_items o WHERE (o.r2_key = a.k OR o.thumb_key = a.k) AND o.owner_sub <> ?1) AND NOT EXISTS (SELECT 1 FROM lesson_attachments l WHERE l.r2_key = a.k)`;

export async function goneFromOld(b: Base, id: string): Promise<void> {
  const { OLD_DB: db, OLD_CHAT: chat, OLD_MEDIA: media } = b.env;
  if (db) {
    if (media) {
      const keys = (await rows<{ k: string }>(db, FILES, id)).map((r) => r.k);
      for (let i = 0; i < keys.length; i += 1000) await media.delete(keys.slice(i, i + 1000));
    }
    await write(db, [...NAMES, ...wipe(OLD_LEARN)].map((sql) => st(db, sql, id)));
  }
  if (chat) await write(chat, wipe(OLD_CHAT).map((sql) => st(chat, sql, id)));
}
