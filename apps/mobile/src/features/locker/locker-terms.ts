/**
 * Line儲存櫃使用規則（杜杜龍 2026-12-12；同日改成「只顯示標題、點開才看內文、內文條列」）：
 * 會員第一次使用要先看、按「我已了解」；之後按儲存櫃標題旁的驚嘆號隨時再看。
 * 規則文字只寫在這裡。**規則有變：改這裡，並把 contract/locker.ts 的 LOCKER_TERMS_VERSION 加 1**（所有會員會再看一次），
 * 同時更新 locker-rules.ts（後台規則總覽）與 docs/rules/line-locker.md。
 */
export type LockerTermsCtx = { /** 從哪個獎銜開始可以擁有儲存櫃。 */ minRank: string; /** 各獎銜區間的容量（例如「3%～未滿15%」），gb＝0 表示不限。 */ tiers: { label: string; gb: number }[] };
export type LockerTerm = { icon: string; title: string; points: string[] };

const gbText = (gb: number) => (gb > 0 ? `${gb}GB` : "不限容量");

export function lockerTerms(x: LockerTermsCtx): LockerTerm[] {
  return [
    {
      // 杜杜龍 2026-12-16：特別強調永遠不會過期（是保證、不是新規則，所以不必讓所有會員重看一次）。
      icon: "♾️",
      title: "檔案永久保存，永遠不會過期",
      points: ["LINE 聊天室的照片、影片、檔案會過期打不開", "傳進儲存櫃的永遠都在、隨時找得到", "重要的資料，現在就傳進來"],
    },
    {
      icon: "💾",
      title: "誰能用、容量多少",
      points: [`「${x.minRank}」以上自動擁有`, ...x.tiers.map((t) => `${t.label}：${gbText(t.gb)}`), "滿了請先刪除整理；特殊需求可請管理員調整"],
    },
    {
      icon: "👀",
      title: "誰看得到",
      points: ["你和共同協作者", "全寰宇白金以上領導人", "你團隊的上線與下線", "同中心的所有會員", "其他會員、訪客：預設看不到"],
    },
    {
      icon: "🌐",
      title: "一鍵公開給所有會員",
      points: ["檔案或資料夾的「⋯」→「公開給所有會員」", "再按一次就取消", "資料夾公開＝裡面全部公開", "需登入才看得到"],
    },
    {
      icon: "🔗",
      title: "加入清單＝對外公開",
      points: ["拿到清單連結的人都看得到", "訪客不必登入也看得到", "加入前請確認適合分享"],
    },
    {
      icon: "🚫",
      title: "只存安麗事業相關資料",
      points: ["勿存與安麗無關的資料", "勿存他人隱私、機密或侵權內容", "管理員可移除不適當的檔案"],
    },
  ];
}
