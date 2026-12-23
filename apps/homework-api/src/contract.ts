/** 前後端共用的資料格式（App 直接 import 這個檔案）。 */

export type ItemMode = "count" | "fixed" | "pass" | "score" | "stars" | "onsite";
export type Kind = "photo" | "video" | "file" | "link" | "text";
export type SubStatus = "draft" | "submitted" | "leader_ok" | "returned" | "graded";
export type Role = "student" | "teacher" | "manager";
/** 佈景主題編號（原「畫面風格」，杜杜龍 2026-12-02 更名；每份作業一個，只有該作業的助教能指定；前端登錄表在 apps/homework-app/src/farm/themes.ts，新增佈景主題兩邊都要加）。目前只保留「美國總部亞達城」，其餘舊風格已永久刪除。 */
export const THEME_IDS = ["ada"] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export type GroupMode = "teacher" | "leader" | "self";
export const GROUP_MODES: Record<GroupMode, string> = { teacher: "班主任指定", leader: "屋長邀請", self: "學員自選" };

export const MODES: Record<ItemMode, string> = {
  count: "每件計分",
  fixed: "完成給分",
  pass: "通過／重交",
  score: "分數",
  stars: "5 顆星",
  onsite: "班主任登錄",
};
export const KINDS: Record<Kind, string> = { photo: "照片", video: "短影片", file: "檔案", link: "連結", text: "文字" };
export const STATUS_LABEL: Record<SubStatus | "none", string> = {
  none: "未繳交",
  draft: "草稿・尚未送出",
  submitted: "已送出・待批改",
  leader_ok: "組長已確認・待評分",
  returned: "退回重交",
  graded: "已評分",
};

/** 上傳限制（前後端共用）。 */
export const LIMITS = {
  entries: 10, // 每份最多 10 個檔案或連結
  photoMB: 15,
  fileMB: 30,
  videoMB: 80, // App 先壓縮再上傳
  videoSeconds: 180, // 短影片 3 分鐘內
  textChars: 4000,
  commentChars: 1000,
};

/** 實體獎勵（杜杜龍 2026-12-02）：獎金（元，null＝沒有）、禮物名稱、貼紙名稱（空字串＝沒有）；遊戲裡的虛擬獎勵（金幣、任務）另外算。 */
export type PhysicalReward = { cash: number | null; gift: string; sticker: string };
export const NO_REWARD: PhysicalReward = { cash: null, gift: "", sticker: "" };
export const hasReward = (r: PhysicalReward | null | undefined): boolean => !!r && (r.cash != null && r.cash > 0 || !!r.gift || !!r.sticker);
/** 課程加入密碼：3～12 位純數字。 */
export const JOIN_PASSWORD_RE = /^\d{3,12}$/;

export type ItemCard = {
  id: string;
  lessonId: string;
  name: string;
  note: string;
  mode: ItemMode;
  per: number | null;
  unit: string;
  maxPoints: number | null;
  minCount: number | null;
  points: number | null;
  fullScore: number | null;
  inTotal: boolean;
  kinds: Kind[];
  lateAllowed: boolean | null;
  /** 完成這個項目的實體獎勵（獎金、禮物、貼紙）。 */
  reward: PhysicalReward;
  /** 學員自己的狀態。 */
  my?: { status: SubStatus; points: number | null; late: boolean } | null;
  /** 班主任看到的統計。 */
  stats?: { submitted: number; toReview: number; graded: number; students: number };
};

export type LessonView = { id: string; position: number; title: string; dueAt: string | null; items: ItemCard[] };

// ───────────── 週期顯示單位（杜杜龍 2026-12-02）：每門課程自選，全課程統一顯示「第一週」「第二次」… ─────────────
export const PERIOD_UNITS = ["週", "次", "堂", "個月", "場", "天"] as const;
export type PeriodUnit = (typeof PERIOD_UNITS)[number];
const CN_NUM = "一二三四五六七八九十";
/** 1～99 的中文數字（1→一、11→十一、20→二十、21→二十一）；100 以上用阿拉伯數字。 */
export function cnNumber(n: number): string {
  if (n < 1 || n > 99) return String(n);
  if (n <= 10) return CN_NUM[n - 1]!;
  if (n < 20) return "十" + CN_NUM[n - 11]!;
  const t = Math.floor(n / 10);
  const o = n % 10;
  return CN_NUM[t - 1]! + "十" + (o ? CN_NUM[o - 1]! : "");
}
/** 週期名稱：periodLabel(1, "週")＝第一週。 */
export const periodLabel = (n: number, unit: PeriodUnit | string): string => `第${cnNumber(n)}${unit}`;
/** 自動名稱（沒有自己取名）的判斷：第一週、第 3 堂、第十二次… */
export const AUTO_PERIOD_TITLE = /^第\s*[0-9一二三四五六七八九十]+\s*(?:週|次|堂|個月|場|天)$/;

export type ActivityCard = {
  id: string;
  /** 課程短網址編號（純數字，從 1 開始；網址 /1）。 */
  shortNo: number;
  theme: ThemeId;
  title: string;
  startsOn: string | null;
  endsOn: string | null;
  status: "draft" | "open" | "closed";
  role: Role;
  groupName: string | null;
  isLeader: boolean;
  isVice: boolean;
  total: number;
  todo: number;
  returned: number;
  toReview: number;
  nextDue: { lessonTitle: string; dueAt: string } | null;
  filesPurged: boolean;
};

export type ActivitySettings = {
  id: string;
  title: string;
  summary: string;
  startsOn: string | null;
  endsOn: string | null;
  status: "draft" | "open" | "closed";
  joinCode: string;
  /** 加入密碼（3～12 位數字；null＝沒設，不能從課程清單加入）。只有已加入這門課程的人看得到。 */
  joinPassword: string | null;
  lateAllowed: boolean;
  autoRemind: boolean;
  peersSeeScores: boolean;
  /** 分組方式（杜杜龍 2026-11-30 花園風）：班主任指定／屋長（組長）邀請／學員自選小屋；groupCap＝每組人數上限（null＝不限）。 */
  groupMode: GroupMode;
  groupCap: number | null;
  /** 課程短網址編號（純數字，從 1 開始；網址 /1）。 */
  shortNo: number;
  /** 主辦單位（只能選會員中心的地區教育中心清單裡的名稱；沒選為 null）。 */
  host: string | null;
  /** 週期顯示單位（週／次／堂／月／場／天）：每一堂顯示成「第一週」。 */
  periodUnit: PeriodUnit;
  theme: ThemeId;
  /** 小屋排行榜是否顯示個人名次（預設不顯示）。 */
  showPersonalRank: boolean;
  retentionUntil: string | null;
  filesPurgedAt: string | null;
};

export type ActivityView = {
  activity: ActivitySettings;
  role: Role;
  isLeader: boolean;
  isVice: boolean;
  groupId: string | null;
  groupName: string | null;
  total: number;
  lessons: LessonView[];
  counts: { students: number; groups: number; toReview: number };
};

/** url：連結的網址；照片則是 10 分鐘有效的讀取網址（/f/…）。 */
export type FileView = { id: string; kind: Kind; name: string; size: number; contentType: string; /** 上傳時間（ISO；看圖程式的「照片詳細資訊」用）。 */ createdAt?: string; url?: string; body?: string };
export type CommentView = { id: string; memberId: string; name: string; roleLabel: string; body: string; createdAt: string; mine: boolean };

export type SubmissionView = {
  id: string;
  itemId: string;
  memberId: string;
  name: string;
  status: SubStatus;
  declared: number | null;
  approved: number | null;
  note: string;
  /** 同組互看且活動沒開放看分數時，以下分數欄位一律是 null。 */
  points: number | null;
  score: number | null;
  stars: number | null;
  comment: string;
  leaderNote: string;
  gradedAt: string | null;
  submittedAt: string | null;
  late: boolean;
  files: FileView[];
  comments: CommentView[];
};

export type ItemView = {
  activityId: string;
  theme: ThemeId;
  activityTitle: string;
  item: ItemCard;
  lesson: { id: string; title: string; dueAt: string | null };
  role: Role;
  isLeader: boolean;
  isVice: boolean;
  deadlinePassed: boolean;
  lateAllowed: boolean;
  /** 學員本人可以編輯（加檔案、送出）。 */
  canEdit: boolean;
  my: SubmissionView | null;
  /** 同組已送出的作業（看不到分數，除非活動開放）。 */
  peers: { submissionId: string; memberId: string; name: string; files: number; kinds: Kind[] }[];
  /** 班主任、組長看到的名單。 */
  roster?: { memberId: string; name: string; groupName: string | null; status: SubStatus | "none"; submissionId: string | null; points: number | null; late: boolean }[];
};

export type QueueEntry = { submission: SubmissionView; item: ItemCard; lessonTitle: string; groupName: string | null };

export type Person = { memberId: string; name: string; avatarUrl: string | null; role: Role; groupId: string | null; isLeader: boolean; isVice: boolean; total: number | null };
export type GroupView = { id: string; name: string; joinCode: string | null; members: Person[] };
export type PeopleView = { canManage: boolean; canEditGroupId: string | null; groups: GroupView[]; unassigned: Person[]; staff: Person[] };

export type Notice = { id: string; title: string; body: string; link: string; read: boolean; createdAt: string };
/** 通知頁「行動大學」分頁（向行動大學即時讀指定類別的通知，不存副本；杜杜龍 2026-11-28）。available＝false：沒設定或暫時讀不到。 */
export type LearnNotices = { available: boolean; origin: string; categories: string[]; notices: Notice[] };

/** staff＝在任何一份作業是班主任、助教或組長（底部選單顯示「批改」）；toReview＝等他處理的作業份數。 */
/** 「我的」頁的個人資訊（杜杜龍 2026-12-02）：暱稱、中心、獎銜、安麗會員編號、上手白金、上手鑽石；沒有或讀不到都是 null。 */
export type MyProfile = { nickname: string; center: string | null; rank: string | null; memberNo: string | null; uplinePlatinum: string | null; uplineDiamond: string | null };
export type Me = { memberId: string; name: string; avatarUrl: string | null; superAdmin: boolean; unread: number; staff: boolean; toReview: number; /** 本人的獎銜名稱（即時向中央讀，不存資料庫；沒有或讀不到為 null）。 */ rank: string | null; /** 安麗會員編號開頭的國家代碼（ISO 兩碼；即時讀、不存資料庫；沒有為 null）。 */ country: string | null; /** 「我的」頁顯示的個人資料（本人的，即時向中央讀、不存資料庫）。 */ profile: MyProfile; /** 會員中心有一項這次沒有回答：superAdmin＝false 或空的欄位只是「還不知道」，畫面沿用上一次的並自動再問。 */ unsure?: boolean };

export const DEFAULT_KINDS: Record<ItemMode, Kind[]> = {
  count: ["photo", "video", "text"],
  fixed: ["photo", "video", "file", "link"],
  pass: ["photo", "video"],
  score: ["file", "video", "link"],
  stars: ["video", "link"],
  onsite: [],
};

/** 依計分方式算出得分（班主任核定的件數、分數、星數）。 */
export function pointsFor(
  item: Pick<ItemCard, "mode" | "per" | "maxPoints" | "points" | "fullScore">,
  g: { approved?: number | null; score?: number | null; stars?: number | null },
): number {
  const round = (n: number) => Math.round(n * 10) / 10;
  switch (item.mode) {
    case "count": {
      const p = Math.max(0, g.approved ?? 0) * (item.per ?? 1);
      return round(item.maxPoints != null ? Math.min(p, item.maxPoints) : p);
    }
    case "fixed":
    case "pass":
      return item.points ?? 0;
    case "score":
    case "onsite":
      return round(Math.min(Math.max(0, g.score ?? 0), item.fullScore ?? 100));
    case "stars":
      return round(Math.min(5, Math.max(0, g.stars ?? 0)) * (item.per ?? 1));
  }
}

/** 計分規則的白話說明，例如「1 分／張・最高 5 分」。 */
export function ruleText(i: Pick<ItemCard, "mode" | "per" | "unit" | "maxPoints" | "minCount" | "points" | "fullScore" | "inTotal">): string {
  const n = (v: number | null | undefined) => (v == null ? "" : String(v));
  switch (i.mode) {
    case "count":
      return `${n(i.per ?? 1)} 分／${i.unit}` + (i.maxPoints != null ? `・最高 ${n(i.maxPoints)} 分` : "") + (i.minCount ? `・至少 ${i.minCount} ${i.unit}` : "");
    case "fixed":
      return `完成得 ${n(i.points ?? 0)} 分`;
    case "pass":
      return `通過得 ${n(i.points ?? 0)} 分`;
    case "score":
      return `分數 0～${n(i.fullScore ?? 100)}` + (i.inTotal ? "" : "（另計）");
    case "stars":
      return `5 顆星・1 星 ${n(i.per ?? 1)} 分`;
    case "onsite":
      return `班主任現場登錄・0～${n(i.fullScore ?? 100)}` + (i.inTotal ? "" : "（另計）");
  }
}

// ───────────── 花園遊戲風（杜杜龍 2026-11-30） ─────────────
/** 外觀商店：金幣是任務獎勵，和成績分數分開；買東西不扣成績。pet＝陪伴的小動物（同時只能一隻）、deco＝風景裝飾（可以疊）。 */
export type CosmeticKind = "pet" | "deco";
export type Cosmetic = { id: string; name: string; price: number; kind: CosmeticKind; /** 商店分類。 */ cat: ShopCat; /** 商店與花園用的圖（原本的 5 件另外有像素素材）。 */ emoji: string; note: string };
/** 商店分類（杜杜龍 2026-12-02）。 */
export const SHOP_CATS = ["小動物", "花草", "天空", "美食", "玩具", "建築"] as const;
export type ShopCat = (typeof SHOP_CATS)[number];
const pet = (id: string, name: string, price: number, emoji: string, note: string): Cosmetic => ({ id: `pet_${id}`, name, price, kind: "pet", cat: "小動物", emoji, note });
const deco = (cat: ShopCat, id: string, name: string, price: number, emoji: string, note: string): Cosmetic => ({ id: `deco_${id}`, name, price, kind: "deco", cat, emoji, note });
/** 價格是「預設定價」（杜杜龍 2026-12-02：全面調降）；超級管理員可在商店直接改（存 D1 app_settings.shop_prices），每天另有隨機特價。 */
export const COSMETICS: Cosmetic[] = [
  pet("cat", "小貓", 20, "🐱", "窩在花園陪你"),
  pet("bunny", "兔子", 20, "🐰", "蹦蹦跳跳"),
  pet("dog", "小狗", 25, "🐶", "忠實的看門狗"),
  deco("天空", "rainbow", "彩虹", 30, "🌈", "天空掛一道彩虹"),
  deco("花草", "flowers", "花圃", 15, "🌸", "草地開滿小花"),
  pet("hamster", "倉鼠", 12, "🐹", "臉頰塞滿瓜子"),
  pet("duck", "鴨子", 12, "🦆", "搖搖擺擺走路"),
  pet("turtle", "烏龜", 14, "🐢", "慢慢來比較快"),
  pet("frog", "青蛙", 14, "🐸", "呱呱呱"),
  pet("fox", "狐狸", 22, "🦊", "聰明的小狐狸"),
  pet("panda", "熊貓", 30, "🐼", "圓滾滾愛吃竹子"),
  pet("koala", "無尾熊", 28, "🐨", "抱著樹睡覺"),
  pet("penguin", "企鵝", 26, "🐧", "穿著小燕尾服"),
  pet("owl", "貓頭鷹", 22, "🦉", "夜晚的守護者"),
  pet("sheep", "綿羊", 18, "🐑", "軟綿綿的雲朵"),
  pet("pig", "小豬", 16, "🐷", "哼哼哼"),
  pet("squirrel", "松鼠", 16, "🐿️", "囤積堅果"),
  pet("hedgehog", "刺蝟", 18, "🦔", "刺刺的但很溫柔"),
  pet("unicorn", "獨角獸", 45, "🦄", "傳說中的夢幻動物"),
  deco("花草", "sunflower", "向日葵", 8, "🌻", "永遠朝著太陽"),
  deco("花草", "tulip", "鬱金香", 8, "🌷", "春天的顏色"),
  deco("花草", "rose", "玫瑰", 10, "🌹", "優雅的紅玫瑰"),
  deco("花草", "hibiscus", "朱槿", 8, "🌺", "熱帶風情"),
  deco("花草", "cactus", "仙人掌", 6, "🌵", "不用澆水也能活"),
  deco("花草", "mushroom", "小蘑菇", 6, "🍄", "森林裡的小房子"),
  deco("花草", "tree", "大樹", 16, "🌳", "夏天的好乘涼處"),
  deco("花草", "palm", "椰子樹", 14, "🌴", "度假氣氛"),
  deco("花草", "bamboo", "竹子", 10, "🎍", "節節高升"),
  deco("天空", "moon", "月亮", 14, "🌙", "掛在天空的小月牙"),
  deco("天空", "star", "星星", 10, "⭐", "閃閃發亮"),
  deco("天空", "cloud", "大白雲", 8, "☁️", "軟綿綿的白雲"),
  deco("天空", "balloon", "氣球", 10, "🎈", "飄呀飄"),
  deco("天空", "kite", "風箏", 12, "🪁", "迎風飛翔"),
  deco("天空", "ufo", "飛碟", 24, "🛸", "外星朋友來訪"),
  deco("天空", "plane", "紙飛機", 9, "✈️", "飛向遠方"),
  deco("美食", "watermelon", "西瓜", 7, "🍉", "夏天必備"),
  deco("美食", "strawberry", "草莓", 7, "🍓", "酸酸甜甜"),
  deco("美食", "carrot", "紅蘿蔔", 6, "🥕", "兔子的最愛"),
  deco("美食", "apple", "蘋果", 6, "🍎", "一天一蘋果"),
  deco("美食", "picnic", "野餐籃", 12, "🧺", "草地上的野餐"),
  deco("美食", "honey", "蜂蜜罐", 9, "🍯", "甜蜜蜜"),
  deco("玩具", "ball", "足球", 8, "⚽", "踢一場球"),
  deco("玩具", "ferris", "摩天輪", 35, "🎡", "轉啊轉的遊樂園"),
  deco("玩具", "carousel", "旋轉木馬", 32, "🎠", "夢幻的旋轉木馬"),
  deco("玩具", "teddy", "泰迪熊", 14, "🧸", "抱抱"),
  deco("玩具", "yoyo", "溜溜球", 7, "🪀", "上上下下"),
  deco("玩具", "tent", "馬戲帳篷", 24, "🎪", "歡樂的表演"),
  deco("玩具", "fountain", "噴泉", 26, "⛲", "嘩啦啦的水花"),
  deco("建築", "cottage", "小木屋", 30, "🏡", "有院子的小房子"),
  deco("建築", "camp", "露營帳篷", 18, "⛺", "星空下露營"),
  deco("建築", "statue", "石像", 20, "🗿", "神祕的石像"),
  deco("建築", "lantern", "燈籠", 10, "🏮", "溫暖的燈光"),
  deco("建築", "bench", "長椅", 12, "🪑", "坐著看風景"),
  deco("建築", "bike", "腳踏車", 15, "🚲", "騎著去兜風"),
  deco("建築", "windmill", "風車屋", 28, "🛖", "轉啊轉的風車小屋"),
];
// ───────────── 商店特價與定價（杜杜龍 2026-12-02） ─────────────
const hash32 = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** 每天特價的商品數。 */
export const DEAL_COUNT = 6;
/** 當天（台北日期）的特價：隨機挑 DEAL_COUNT 件、折數 4～9 折；同一天固定不變（買的價格才對得上畫面），隔天換一批。回傳 商品編號 → 折數。 */
export function dealsOf(day: string, ids: string[]): Map<string, number> {
  const ranked = [...ids].sort((a, b) => hash32(`${day}|${a}`) - hash32(`${day}|${b}`) || a.localeCompare(b)).slice(0, DEAL_COUNT);
  return new Map(ranked.map((id) => [id, 4 + (hash32(`${day}~${id}`) % 6)]));
}
/** 折數（4～9）算出售價：四捨五入、至少 1 枚。 */
export const dealPrice = (base: number, zhe: number): number => Math.max(1, Math.round((base * zhe) / 10));
/** 超級管理員改價的範圍。 */
export const SHOP_PRICE_LIMITS: [number, number] = [1, 9999];
/** 擺設在中央花園的配置：x、y＝螢幕內位置比例（中心點，0～1）、s＝放大倍率；沒有紀錄的用預設位置。該會員所有課程通用。 */
export type DecoLayout = Record<string, { x: number; y: number; s: number }>;
export const DECO_SCALE: [number, number] = [0.5, 3];
/** 任務板：條件達成後到任務板「領獎勵」，每件只能領一次。 */
export const TASKS: { id: string; title: string; note: string; reward: number; goal: number }[] = [
  { id: "first_submit", title: "第一次交作業", note: "送出第 1 份作業", reward: 5, goal: 1 },
  { id: "submit10", title: "交作業達人", note: "累計送出 10 份作業", reward: 10, goal: 10 },
  { id: "submit25", title: "交作業大師", note: "累計送出 25 份作業", reward: 20, goal: 25 },
  { id: "ontime3", title: "準時達人", note: "準時送出 3 份作業", reward: 10, goal: 3 },
  { id: "ontime10", title: "準時之星", note: "準時送出 10 份作業", reward: 20, goal: 10 },
  { id: "streak3", title: "連續準時交齊", note: "連續 3 堂課都準時交齊", reward: 15, goal: 3 },
  { id: "streak5", title: "準時不間斷", note: "連續 5 堂課都準時交齊", reward: 30, goal: 5 },
  { id: "gift1", title: "好鄰居", note: "送組員 1 份小禮物（提醒他交作業）", reward: 3, goal: 1 },
  { id: "gift5", title: "暖心鄰居", note: "送組員小禮物 5 次", reward: 8, goal: 5 },
  { id: "comment3", title: "話匣子", note: "留言鼓勵別人 3 次", reward: 5, goal: 3 },
  { id: "comment10", title: "鼓勵大使", note: "留言鼓勵別人 10 次", reward: 10, goal: 10 },
  { id: "graded5", title: "豐收季", note: "5 份作業被班主任評分", reward: 15, goal: 5 },
  { id: "graded10", title: "大豐收", note: "10 份作業被班主任評分", reward: 30, goal: 10 },
  { id: "star1", title: "五星園丁", note: "得到 1 次五顆星", reward: 8, goal: 1 },
  { id: "star5", title: "五星大師", note: "得到 5 次五顆星", reward: 25, goal: 5 },
  { id: "allgraded", title: "整片收成", note: "全部作業都被評分", reward: 25, goal: 1 },
];
/**
 * 全站任務（杜杜龍 2026-12-03）：不用加入任何課程就能做，每個任務整個 App 只能領一次（金幣不算進任何一門課程的總成績）。
 * 進度由 member_events 與現有資料算出：visit＝觀摩別人的花園（不同人數）、pick＝觀摩優秀作品（不同作品數）、garden＝逛過後花園、shop＝商店買過東西、join＝加入過課程。
 */
export const GLOBAL_TASKS: { id: string; title: string; note: string; reward: number; goal: number }[] = [
  { id: "g_garden", title: "逛逛後花園", note: "打開後花園看看大家的花園", reward: 2, goal: 1 },
  { id: "g_visit1", title: "觀摩別人的花園", note: "參觀 1 位會員的花園", reward: 3, goal: 1 },
  { id: "g_visit5", title: "花園訪客", note: "參觀 5 位不同會員的花園", reward: 8, goal: 5 },
  { id: "g_visit10", title: "花園觀摩達人", note: "參觀 10 位不同會員的花園", reward: 15, goal: 10 },
  { id: "g_pick1", title: "觀摩優秀作品", note: "欣賞 1 件老師推薦的優秀作品", reward: 3, goal: 1 },
  { id: "g_pick5", title: "優秀作品鑑賞家", note: "欣賞 5 件不同的優秀作品", reward: 8, goal: 5 },
  { id: "g_shop1", title: "第一次逛商店", note: "在商店買 1 件東西", reward: 3, goal: 1 },
  { id: "g_join", title: "加入第一門課程", note: "輸入課程密碼加入一門課程", reward: 5, goal: 1 },
];
/** 每完成一次作業繳交就自動得到的金幣（杜杜龍 2026-12-03；每個作業項目只算一次，超級管理員可在「設定」調整）。 */
export const DEFAULT_SUBMIT_COIN = 1;
/** 金幣規則：submit＝每次繳交的金幣；tasks＝各任務獎勵（沒列的用預設）。超級管理員在「金幣獎勵」設定頁調整，上限 1000。 */
export type CoinRules = { submit: number; tasks: Record<string, number> };
export const COIN_RULE_MAX = 1000;
export type CoinRulesView = { rules: CoinRules; defaults: CoinRules; canEdit: boolean; tasks: { id: string; title: string; note: string }[]; globalTasks: { id: string; title: string; note: string }[] };
export type FarmTask = { id: string; title: string; note: string; reward: number; progress: number; goal: number; done: boolean; claimed: boolean };
export type FarmBadge = { id: string; name: string; note: string; done: boolean };
export type FarmView = { coins: number; /** 這門課程累計獲得的金幣（不含花掉的）＝課程結束的個人總成績。 */ earned: number; /** 每完成一次作業繳交得到的金幣。 */ submitCoin: number; streak: number; tasks: FarmTask[]; badges: FarmBadge[]; owned: string[]; equipped: string[] };
export type Wallet = { coins: number; owned: string[]; equipped: string[] };
export type ShopItem = { id: string; name: string; /** 現在的售價（已含特價）。 */ price: number; /** 定價（超級管理員可改）。 */ basePrice: number; /** 今日特價折數（4～9 折）；沒有特價為 null。 */ discount: number | null; kind: CosmeticKind; cat: ShopCat; emoji: string; note: string; owned: boolean; equipped: boolean };
export type ShopView = Wallet & { items: ShopItem[]; /** 超級管理員：點商品可以改定價。 */ canEdit: boolean; /** 特價是哪一天（台北日期，每天更換）。 */ dealDay: string };
export type HouseCard = { id: string; name: string; count: number; cap: number | null; full: boolean; mine: boolean };
export type HousesView = { mode: GroupMode; cap: number | null; canPick: boolean; myGroupId: string | null; houses: HouseCard[] };
/** 班主任端「學員個人頁」：一位學員在這份作業的每個項目的繳交狀況。 */
export type StudentRecords = {
  memberId: string;
  name: string;
  groupName: string | null;
  total: number;
  rows: { lessonTitle: string; itemId: string; itemName: string; submissionId: string | null; status: SubStatus | "none"; points: number | null; late: boolean; submittedAt: string | null }[];
};
/** 班主任端「成績總表」：每位學員的總分與各堂完成度（只有班主任以上看得到）。 */
export type ScoreboardView = {
  lessons: { id: string; title: string; itemCount: number }[];
  rows: { memberId: string; name: string; groupName: string | null; total: number; late: number; waiting: number; returned: number; lessons: { done: number; graded: number }[] }[];
};
/** 組別獎勵：第 rank 名的組別，每位成員都得到 reward。 */
export type GroupRewardRow = { rank: number; reward: PhysicalReward };
/** 公開的課程清單／搜尋結果（所有登入的會員都看得到；不含名單、成績）。 */
export type ExploreCard = { id: string; shortNo: number; title: string; summary: string; host: string | null; startsOn: string | null; endsOn: string | null; status: "open" | "closed"; joined: boolean; hasPassword: boolean; lessons: number; students: number };
/** 公開的課程內容：每一堂、每個作業項目與規則、實體獎勵、組別獎勵；沒有任何人的資料。 */
export type ExploreView = ExploreCard & { periodUnit: PeriodUnit; lessonsDetail: LessonView[]; groupRewards: GroupRewardRow[] };
export type RankView = {
  /** 組別獎勵（沒設就空陣列）：依各組「成員平均分數」排名（個人分數是加總，整組是平均）。 */
  groupRewards: GroupRewardRow[];
  houses: { id: string; name: string; total: number; /** 排名用的分數＝全組成員分數加總÷人數（平均）。 */ score: number; members: number; fundDone: number; fundTotal: number; rank: number; mine: boolean; /** 這組得到的獎勵（沒有就 null）。 */ reward: PhysicalReward | null; /** 班主任才有：這組的成員名字。 */ memberNames?: string[] }[];
  fundLesson: string | null;
  personal: { name: string; total: number; rank: number; mine: boolean }[] | null;
  /** 只公開前 30%：被隱藏的名次數（組別或個人；杜杜龍 2026-12-03）。班主任看得到全部＝0。 */
  hidden: number;
};
export type JournalEntry = { id: string; event: "submit" | "unsubmit" | "return" | "leader_ok" | "grade"; note: string; points: number | null; createdAt: string };
export type ShowcaseEntry = { submissionId: string; name: string; itemName: string; lessonTitle: string; files: number; picked: boolean };
export type Certificate = { eligible: boolean; reason: string; name: string; title: string; total: number; houseName: string | null; issuedOn: string };

// ───────────── 後花園（杜杜龍 2026-12-02） ─────────────
/** 老師標記的優秀作品（原展覽館）：後花園裡每件一顆金星，名片可下拉看全部（綜合所有課程）。 */
export type GardenPick = { submissionId: string; itemName: string; lessonTitle: string; courseId: string; courseTitle: string };
/**
 * 後花園裡的一位（杜杜龍 2026-12-03：不分課程，所有課程的所有人；班主任、助教與學員一視同仁）。
 * pos＝依經驗值（跨課程累計）由內而外的位置，1＝最靠近中央；crops 是「完成度分數最高課程」的每個作業項目一個字：g 已評分、s 已送出、d 草稿、r 退回、n 還沒開始。
 */
export type GlobalGardenMember = {
  memberId: string;
  name: string;
  avatarUrl: string | null;
  pos: number;
  xp: number;
  level: number;
  levelInto: number;
  levelNeed: number;
  mine: boolean;
  /** 在任何一門課程當班主任或助教（名字旁有皇冠）。 */
  staff: boolean;
  /** 參加的課程，依完成度分數由高到低（第一個是預設參觀的課程）。 */
  courses: { id: string; title: string; score: number }[];
  crops: string;
  pet: string | null;
  /** 買過的所有小動物與裝飾（買了就自動套用在所有課程的中央花園）。 */
  pets: string[];
  decos: string[];
  picks: GardenPick[];
  /** 最早加入時間（同經驗值時先加入的在內圈；伺服器排序用）。 */
  joined: string;
};
export type GlobalGardenView = { members: GlobalGardenMember[] };
/** 參觀某位的某一門課程花園（唯讀）。status＝他的繳交狀態（沒有紀錄為 null）。 */
export type MemberCourseView = {
  activity: { id: string; title: string; periodUnit: string; theme: string };
  lessons: { id: string; title: string; dueAt: string | null; items: { id: string; name: string; inTotal: boolean; status: string | null; points: number | null }[] }[];
};

/**
 * 花園地圖排版（App 與測試共用）：地球在中央（0,0），第 1 名最靠近，一圈一圈往外擴張；每一圈放得下幾座花園由圈的周長決定。
 * 回傳每個位置（pos 從 1 開始）的世界座標，單位像素（花園格子大小 GARDEN_CELL）。
 */
export const GARDEN_CELL = 150;
export function gardenLayout(count: number): { x: number; y: number; ring: number }[] {
  const out: { x: number; y: number; ring: number }[] = [];
  let ring = 1;
  while (out.length < count) {
    const r = GARDEN_CELL * (1.65 + (ring - 1) * 1.0); // 第一圈要離開中央廣場（地球與萬國旗）
    const cap = Math.max(5, Math.floor((2 * Math.PI * r) / GARDEN_CELL));
    const n = Math.min(cap, count - out.length);
    const off = ring * 0.55; // 每圈錯開一點角度，看起來不呆板
    for (let i = 0; i < n; i += 1) {
      const a = off + (i / cap) * Math.PI * 2 - Math.PI / 2;
      out.push({ x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r), ring });
    }
    ring += 1;
  }
  return out;
}

/** 遊戲背景音樂（超級管理員在「助教」頁新增，所有人隨機播放）。 */
export type MusicTrack = { id: string; title: string; size: number };

// ───────────── 等級（杜杜龍 2026-12-02）：跨課程累積、無上限；規則由超級管理員在「我的」頁›管理›等級規則調整 ─────────────
/** 經驗值＝已評分的分數 × pointXp ＋ 已繳交的項目數 × submitXp。Lv1 從 0 開始；Lv n 升 Lv n+1 要 firstStep ＋ (n-1) × stepGrow 經驗。 */
export type LevelRules = { pointXp: number; submitXp: number; firstStep: number; stepGrow: number };
/** 預設規則（要升級容易）：每繳一項 3 經驗、每得 1 分 1 經驗；Lv1→2 只要 5、之後每級多 2（5、7、9…；做 5 項作業約到 Lv4～5）。 */
export const DEFAULT_LEVEL_RULES: LevelRules = { pointXp: 1, submitXp: 3, firstStep: 5, stepGrow: 2 };
export const LEVEL_RULE_LIMITS: Record<keyof LevelRules, [number, number]> = { pointXp: [0, 100], submitXp: [0, 100], firstStep: [1, 10000], stepGrow: [0, 10000] };
export type LevelInfo = { level: number; xp: number; floor: number; next: number; into: number; need: number };
/** 由經驗值算等級（無上限）；floor＝這一級的起點經驗、next＝下一級的起點經驗。 */
export function levelInfo(xp: number, r: LevelRules): LevelInfo {
  const x = Math.max(0, Math.floor(xp));
  let level = 1;
  let floor = 0;
  let step = r.firstStep;
  while (floor + step <= x && level < 100000) {
    floor += step;
    step += r.stepGrow;
    level += 1;
  }
  return { level, xp: x, floor, next: floor + step, into: x - floor, need: step };
}
/** 等級稱號與小圖示：Lv1～Lv50 每級一個、稱號不重複；Lv50 以上沿用 Lv50（等級本身沒有上限）。 */
export const LEVELS: { icon: string; title: string }[] = [
  { icon: "🌱", title: "種子新手" }, { icon: "🌿", title: "發芽幼苗" }, { icon: "🪴", title: "盆栽新手" }, { icon: "🌼", title: "小花開了" }, { icon: "🍀", title: "幸運草" },
  { icon: "🌷", title: "花匠學徒" }, { icon: "🌻", title: "向日葵" }, { icon: "🍎", title: "小果園丁" }, { icon: "🥕", title: "蘿蔔收割" }, { icon: "🍅", title: "番茄達人" },
  { icon: "🌽", title: "玉米園長" }, { icon: "🐝", title: "蜜蜂朋友" }, { icon: "🦋", title: "蝴蝶園丁" }, { icon: "🐞", title: "瓢蟲守護" }, { icon: "🐓", title: "花園小雞" },
  { icon: "🐑", title: "牧羊人" }, { icon: "🐄", title: "牧場主" }, { icon: "🚜", title: "拖拉機手" }, { icon: "🏡", title: "花園屋主" }, { icon: "🌳", title: "大樹守護者" },
  { icon: "🍇", title: "葡萄莊園" }, { icon: "🍯", title: "蜂蜜大師" }, { icon: "🌈", title: "彩虹園長" }, { icon: "⛲", title: "花園設計師" }, { icon: "🏆", title: "豐收冠軍" },
  { icon: "🌟", title: "星光園長" }, { icon: "🔥", title: "傳奇園丁" }, { icon: "🦄", title: "夢幻園長" }, { icon: "👑", title: "花園領主" }, { icon: "🌍", title: "寰宇園丁" },
  { icon: "🍒", title: "櫻桃園主" }, { icon: "🍓", title: "草莓甜心" }, { icon: "🍑", title: "蜜桃仙子" }, { icon: "🍋", title: "檸檬陽光" }, { icon: "🥭", title: "芒果夏日" },
  { icon: "🍍", title: "鳳梨達人" }, { icon: "🥥", title: "椰林守望" }, { icon: "🌴", title: "棕櫚渡假" }, { icon: "🌺", title: "扶桑花開" }, { icon: "🌹", title: "玫瑰園丁" },
  { icon: "🌸", title: "櫻花祭典" }, { icon: "🍁", title: "楓葉旅人" }, { icon: "🗻", title: "山林行者" }, { icon: "🌊", title: "海風園長" }, { icon: "☀️", title: "太陽使者" },
  { icon: "🌙", title: "月光花匠" }, { icon: "✨", title: "星河園丁" }, { icon: "🚀", title: "宇宙探索" }, { icon: "💎", title: "鑽石園長" }, { icon: "🏅", title: "寰宇傳說" },
];
const levelEntry = (lv: number) => LEVELS[Math.min(LEVELS.length, Math.max(1, Math.floor(lv))) - 1]!;
export const levelTitle = (lv: number): string => levelEntry(lv).title;
export const levelIcon = (lv: number): string => levelEntry(lv).icon;
export type LevelView = { rules: LevelRules; mine: LevelInfo & { points: number; submitted: number }; canEdit: boolean };
