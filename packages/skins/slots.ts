/**
 * 一款佈景要做齊的 30 樣（杜杜龍 2026-12-25、2026-12-27、2026-12-28、2027-01-02），加上「沒有封面時的圖」。第 5 樣「接著看」2026-12-28 拿掉了，號碼留空。
 * 沒做的地方會自動套色，不會破版；欠哪幾樣由這裡算：npm run skins。
 * 版面改了、某一樣要重新精修時，把那一樣的 rev 加 1：當月那款和經典校園當場改好、done.ts 跟著加 1，其他款就會自己出現在欠的清單。
 */
export const SLOTS = {
  gate: { n: 1, name: "大門", rev: 1 },
  pass: { n: 2, name: "通行證", rev: 1 },
  home: { n: 3, name: "主畫面", rev: 1 },
  today: { n: 4, name: "今天三件事", rev: 1 },
  route: { n: 6, name: "課程路線", rev: 1 },
  player: { n: 7, name: "播放器外框", rev: 1 },
  reels: { n: 8, name: "短影音外框", rev: 1 },
  nav: { n: 9, name: "主選單（下面、左邊兩個樣子）", rev: 1 },
  profile: { n: 10, name: "個人頁", rev: 1 },
  page: { n: 11, name: "換頁", rev: 1 },
  cheer: { n: 12, name: "慶祝", rev: 1 },
  say: { n: 13, name: "文案", rev: 1 },
  sound: { n: 14, name: "音效", rev: 1 },
  music: { n: 15, name: "背景音樂", rev: 1 },
  guide: { n: 16, name: "LINE 引導頁", rev: 1 },
  promo: { n: 17, name: "短影音的訪客推薦加入會員頁", rev: 1 },
  door: { n: 18, name: "第三方帳號登入頁", rev: 1 },
  invite: { n: 19, name: "邀請頁", rev: 1 },
  grid: { n: 20, name: "短影音中間的四格", rev: 1 },
  spot: { n: 21, name: "提示畫面", rev: 1 },
  down: { n: 22, name: "升級中、沒有網路", rev: 1 },
  share: { n: 23, name: "分享預覽圖", rev: 1 },
  crown: { n: 24, name: "成就、排行榜的抬頭", rev: 1 },
  chat: { n: 25, name: "聊天室", rev: 1 },
  icon: { n: 26, name: "手機桌面圖示", rev: 1 },
  mail: { n: 27, name: "每週學習報告信", rev: 1 },
  menu: { n: 28, name: "LINE 圖文選單", rev: 1 },
  title: { n: 29, name: "短影音最上面的標題卡", rev: 1 },
  card: { n: 30, name: "個人資料卡的背景", rev: 1 },
  cover: { n: 31, name: "沒有封面時的風景", rev: 2 },
  air: { n: 32, name: "全螢幕淡淡的小動畫", rev: 1 },
} as const satisfies Record<string, { n: number; name: string; rev: number }>;
export type SlotId = keyof typeof SLOTS;
/** 哪一樣做到第幾版。 */
export type Done = Partial<Record<SlotId, number>>;
/** 還欠哪幾樣：沒做的、版面改過以後還沒跟上的。 */
export const debtOf = (done: Done, slots: Record<string, { n: number; name: string; rev: number }> = SLOTS): { id: string; n: number; name: string; why: "還沒做" | "版面改過，要重新精修" }[] =>
  Object.entries(slots)
    .filter(([id, x]) => (done[id as SlotId] ?? 0) < x.rev)
    .map(([id, x]) => ({ id, n: x.n, name: x.name, why: done[id as SlotId] ? "版面改過，要重新精修" : "還沒做" }));
