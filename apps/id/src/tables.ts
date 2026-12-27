/**
 * 每一張資料表都要在這裡登記一次：
 * 裡面哪幾欄是會員編號、兩個帳號合併時怎麼辦、刪除帳號時怎麼辦、每天的備份要不要帶。
 * 漏登記，測試不會過（tests/tables.test.ts）。新增資料表時，這裡和建表檔要一起改。
 */

/** 合併（dropped 併進 kept）：move＝改成 kept（撞到同一筆就留 kept 的）；drop＝dropped 的那幾筆刪掉；stay＝不動（歷史紀錄）。 */
export type OnMerge = "move" | "drop" | "stay";
/** 刪除帳號：delete＝整筆刪掉；blank＝那一欄清空，其他留著；stay＝留著（只有編號，查得到做過什麼）。 */
export type OnGone = "delete" | "blank" | "stay";
export type MemberColumn = { merge: OnMerge; gone: OnGone };
export type TableRule = {
  /** 放什麼（給人看）。 */
  what: string;
  members?: Record<string, MemberColumn>;
  /** 每天備份要不要帶；不帶的要寫原因。 */
  backup: true | { skip: string };
};

const move = (gone: OnGone): MemberColumn => ({ merge: "move", gone });
const drop = (gone: OnGone): MemberColumn => ({ merge: "drop", gone });
const log = (gone: OnGone = "stay"): MemberColumn => ({ merge: "stay", gone });

export const ROSTER_TABLES: Record<string, TableRule> = {
  persons: { what: "人（會員和人名簿）", members: { id: log(), merged_into: log(), invited_by: move("blank") }, backup: true },
  person_codes: { what: "公開代碼，含以前用過的", members: { member_id: move("delete") }, backup: true },
  person_names: { what: "名字的每一種寫法", members: { member_id: drop("delete") }, backup: true },
  person_parts: { what: "名字拆開來給搜尋用", members: { member_id: drop("delete") }, backup: true },
  dists: { what: "直銷權（夫妻一筆）", members: { first_id: move("blank"), code_first: move("blank") }, backup: true },
  dist_numbers: { what: "安麗會員編號", backup: true },
  uplines: { what: "上手", members: { member_id: move("delete"), target_id: move("blank") }, backup: true },
  units: { what: "總部、系統、中心、小組", backup: true },
  unit_names: { what: "單位的每一種寫法", backup: true },
  roles: { what: "職務", members: { member_id: drop("delete"), by_id: log() }, backup: true },
  ranks: { what: "獎銜階梯", backup: true },
  badge_sets: { what: "獎章圖樣式", backup: true },
  badges: { what: "獎章圖尺寸", backup: true },
  fields: { what: "欄位的順序、名稱、自訂欄位", members: { by_id: log() }, backup: true },
  field_values: { what: "少用的欄位值", members: { member_id: move("delete") }, backup: true },
  field_shown: { what: "每一欄要不要公開", members: { member_id: move("delete") }, backup: true },
  requests: { what: "審核申請和歷史", members: { member_id: move("delete"), decided_by: log() }, backup: true },
  invite_cards: { what: "邀請卡", members: { by_id: move("delete") }, backup: true },
  invite_uses: { what: "誰用了哪張邀請卡", members: { member_id: move("delete") }, backup: true },
  helpers: { what: "協助窗口", members: { member_id: drop("delete"), by_id: log() }, backup: true },
  name_merges: { what: "不同寫法合成一組", members: { by_id: log() }, backup: true },
  name_links: { what: "認名字", members: { suggest_id: move("blank"), target_id: move("blank"), by_id: log() }, backup: true },
  dup_pairs: { what: "像同一個人的兩個帳號", members: { a: drop("delete"), b: drop("delete"), by_id: log() }, backup: true },
  terms: { what: "打字提示的詞庫", backup: true },
  social_platforms: { what: "社群平台", backup: true },
  social_links: { what: "社群連結", members: { member_id: move("delete") }, backup: true },
  apps: { what: "App 登記", members: { by_id: log() }, backup: true },
  app_members: { what: "誰用過哪一款 App", members: { member_id: move("delete") }, backup: true },
  features: { what: "共用功能的設定", members: { by_id: log() }, backup: true },
  feature_apps: { what: "哪款 App 參加哪個共用功能", backup: true },
  notices: { what: "會員中心發的通知", members: { member_id: move("delete") }, backup: true },
  changes: { what: "每一次改變", members: { member_id: log(), by_id: log(), undone_by: log() }, backup: true },
  events: { what: "給 App 讀的事件", members: { member_id: log(), other: log() }, backup: true },
  signed_out: { what: "被單獨登出的登入編號", members: { member_id: move("delete") }, backup: true },
  hooks: { what: "舊接法的通知送件", members: { member_id: log() }, backup: { skip: "只是送件紀錄，30 天就清掉；還原時重送反而會重複" } },
  settings: { what: "後台設定", members: { by_id: log() }, backup: true },
  applied: { what: "跨資料庫待辦做過的記號", backup: { skip: "只防同一件待辦重做，過 7 天就沒用了" } },
};

export const VAULT_TABLES: Record<string, TableRule> = {
  identities: { what: "登入方式", members: { member_id: move("delete") }, backup: true },
  claims: { what: "請人幫我接回來", members: { member_id: move("delete"), by_id: log() }, backup: true },
  logins: { what: "登入的正本", members: { member_id: move("delete") }, backup: true },
  codes: { what: "只能用一次的代碼", members: { member_id: drop("delete") }, backup: { skip: "幾分鐘就過期" } },
  suspensions: { what: "停用帳號的紀錄", members: { member_id: move("delete"), by_id: log(), ended_by: log() }, backup: true },
  admin_keys: { what: "後台用的指紋或臉部", members: { member_id: drop("delete") }, backup: true },
  service_keys: { what: "別的 App 伺服器的鑰匙（只有雜湊）", members: { by_id: log() }, backup: true },
  service_uses: { what: "對外窗口一天查了幾位", backup: { skip: "只是當天的計數" } },
  oauth_clients: { what: "用寰宇帳號登入的網站", backup: true },
  oauth_codes: { what: "OpenID Connect 的一次性代碼", members: { member_id: drop("delete") }, backup: { skip: "幾分鐘就過期" } },
  oauth_tokens: { what: "OpenID Connect 的長期憑證", members: { member_id: move("delete") }, backup: true },
  oauth_subs: { what: "給外面網站的固定編號（合併不變；刪除以後同一個人回來也不變）", members: { member_id: move("stay") }, backup: true },
  held_rows: { what: "刪除帳號的人鎖起來的資料（寬限期過了就整批刪掉，members/hold.ts）", members: { member_id: log() }, backup: true },
  login_marks: { what: "刪除過帳號的人的登入記號（看不出是誰）", members: { member_id: move("stay") }, backup: true },
  private_values: { what: "電話、生日、聯絡信箱", members: { member_id: move("delete") }, backup: true },
  private_changes: { what: "上面三欄改之前的值（30 天）", members: { member_id: move("delete"), by_id: log() }, backup: { skip: "只留 30 天的個資，不多存一份" } },
  access_log: { what: "誰看過別人的個資", members: { member_id: move("stay"), by_id: log() }, backup: true },
  consents: { what: "看過哪一版的說明", members: { member_id: move("stay") }, backup: true },
  merges: { what: "合併紀錄", members: { kept: log(), dropped: log(), by_id: log(), undone_by: log() }, backup: true },
  merge_rows: { what: "合併的留底（30 天）", backup: true },
  deletions: { what: "刪除帳號的名單", members: { member_id: log(), by_id: log() }, backup: true },
  outbox: { what: "跨資料庫的待辦", backup: true },
  backups: { what: "有哪幾份備份", backup: { skip: "每一份備份在檔案桶裡都有自己的說明檔" } },
  restores: { what: "還原和每月演練的紀錄", members: { by_id: log() }, backup: { skip: "只是紀錄；帶著走，還原時會把自己做到一半的樣子也蓋回去" } },
  job_runs: { what: "排程紀錄", backup: { skip: "只是維運紀錄" } },
  error_counts: { what: "錯誤次數", backup: { skip: "只是維運紀錄" } },
  login_counts: { what: "登入成功失敗次數", backup: { skip: "只是維運紀錄" } },
  site_checks: { what: "網站是不是活著", backup: { skip: "五分鐘就會重新檢查一次" } },
};
export const TABLES = { roster: ROSTER_TABLES, vault: VAULT_TABLES };
export type DbName = keyof typeof TABLES;

/** 合併帳號時一筆一筆搬的表，主鍵是哪幾欄（測試會和建表檔對）。 */
export const KEYS: Record<string, string[]> = {
  persons: ["id"], person_codes: ["code"], person_names: ["norm", "member_id", "kind"], dists: ["id"], dist_numbers: ["dist", "pos"], uplines: ["member_id", "kind"], roles: ["member_id", "role", "unit"], field_values: ["member_id", "key"], field_shown: ["member_id", "key"], requests: ["id"],
  invite_cards: ["id"], invite_uses: ["card", "member_id"], helpers: ["member_id", "scope", "target"], name_links: ["norm"], dup_pairs: ["a", "b"], social_links: ["id"], app_members: ["member_id", "app"], signed_out: ["sid"],
  identities: ["provider", "subject"], claims: ["id"], logins: ["id"], suspensions: ["id"], admin_keys: ["id"], oauth_tokens: ["hash"], oauth_subs: ["id"], login_marks: ["mark"], private_values: ["member_id", "key"], private_changes: ["id"], access_log: ["id"], consents: ["id"],
};

/** 名字看起來像會員編號、其實不是的欄位（測試會看，寫在這裡表示確認過）。 */
export const NOT_MEMBERS: Record<string, string> = {
  "persons.passed_by": "怎麼通過的（review、invite…），不是人",
  "units.merged_into": "併到哪個單位，不是人",
  "dists.bound_by": "會員自己按的還是後台登記的，不是人",
};

/** 存 R2 鑰匙的欄位：清掉沒人用的檔案時，這些都算「還在用」。 */
export const FILE_KEYS: { table: string; column: string }[] = [
  { table: "badges", column: "image_key" },
  { table: "persons", column: "avatar_key" },
  { table: "social_platforms", column: "icon_key" },
  { table: "social_links", column: "icon_key" },
];
