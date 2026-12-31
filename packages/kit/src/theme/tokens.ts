/**
 * 全站的顏色、字級、間距、圓角、陰影、動畫時間、上下層級。
 * 名稱沿用《寰宇生態系統一設計規範 2.0》（packages/ui/src/theme/tokens.ts），數值加上「經典校園」樣品裡用到的。
 * 畫面不可以自己寫色碼：一律 `const { c } = useTheme()`。
 *
 * 這裡的 light、dark 是經典校園；別款佈景只填主色，其他由 packages/skins/palette.ts 照這幾個名字算出一整套（杜杜龍 2026-12-27）。
 * 挑名字看「意思」，不要看現在是什麼顏色：跟著主色換的用 accent…、heading、cover；
 * 「成功、正常、上線中」用 success，警告用 warning，危險用 danger——這三種每一款佈景都一樣。
 */
export const light = {
  background: "#F8F6EF",
  surface: "#FFFFFF",
  surfaceMuted: "#F0EEE3",
  border: "#E2DFD2",
  text: "#1D2A22",
  textMuted: "#5D6B62",
  textOnAccent: "#FFFFFF",
  /** 主色：主要按鈕、選中的膠囊、開關、進度條、選中的框。 */
  accent: "#0C603C",
  /** 主色的淡底，和放在上面（也放在一般底色上）的字、圖示、連結。 */
  accentSoft: "#E7F1EA",
  accentText: "#0C603C",
  /** 分區標題的字、圖示和下面那條線。 */
  heading: "#2B8347",
  /** 沒有圖的課程用的文字封面（沒有另外挑顏色的）：底、字。 */
  cover: "#DCE8D2",
  coverInk: "#47704F",
  warning: "#A86408",
  warningSoft: "#FDF0E3",
  danger: "#B3261E",
  dangerSoft: "#FBEAE8",
  /** 紅色填滿（數字膠囊、錄音中、危險按鈕）。深色模式也用深紅，不可以變粉紅。 */
  dangerFill: "#B3261E",
  success: "#1B7A43",
  successSoft: "#E7F1EA",
  /** 上方工具列、面板底部固定列。 */
  bar: "#FFFFFF",
  tabBar: "#FFFFFF",
  /** 下方分頁列。 */
  navBar: "#0C603C",
  navText: "#FFFFFF",
  navPill: "#F5C842",
  navPillText: "#1F1A00",
  /** 金黃色重點（進度、連續天數、選中的框）。 */
  gold: "#F5C842",
  goldText: "#1F1A00",
  /** 進度條、滑桿還沒走到的部分。 */
  track: "#E2DFD2",
  /** 面板後面的暗幕。 */
  dim: "#000000",
  /** 疊在影片、照片上的半透明白（進度條還沒走到的部分）。 */
  glass: "rgba(255,255,255,0.3)",
  /** 復原列、深色提示的底色和字。 */
  ink: "#17211B",
  onInk: "#FFFFFF",
};
export type Colors = Record<keyof typeof light, string>;

export const dark: Colors = {
  background: "#121515",
  surface: "#1C2020",
  surfaceMuted: "#252A29",
  border: "#343B38",
  text: "#EEEFEB",
  textMuted: "#A6ADAB",
  textOnAccent: "#FFFFFF",
  accent: "#2F8A5B",
  accentSoft: "#1D3226",
  accentText: "#5DB383",
  heading: "#5DB383",
  cover: "#24362A",
  coverInk: "#8CC4A0",
  warning: "#F2C063",
  warningSoft: "#3A2E17",
  danger: "#E5534B",
  dangerSoft: "#3C1E1C",
  dangerFill: "#A8322C",
  success: "#4FA774",
  successSoft: "#1B3022",
  bar: "#1C2020",
  tabBar: "#171B1B",
  navBar: "#14573A",
  navText: "#FFFFFF",
  navPill: "#F2C063",
  navPillText: "#1F1A00",
  gold: "#F2C063",
  goldText: "#1F1A00",
  track: "#343B38",
  dim: "#000000",
  /** 疊在影片、照片上的半透明白（進度條還沒走到的部分）。 */
  glass: "rgba(255,255,255,0.3)",
  ink: "#EEEFEB",
  onInk: "#17211B",
};

/** 蓋在影片上、影片四周的東西：不管深淺、哪一種佈景都一樣。 */
export const video = {
  /** 影片沒鋪滿的地方。 */
  black: "#000000",
  /** 疊在照片上的小播放鈕底下。 */
  cover: "rgba(0,0,0,0.5)",
  /** 縮到角落的小視窗，上面那一條。 */
  strip: "rgba(24,24,24,0.88)",
  /** 小視窗的三顆圓鈕，和電腦視窗一樣的紅黃綠。 */
  ball: "#FEBC2E",
  back: "#28C840",
  close: "#FF5F57",
} as const;
/** 字幕可以選的顏色。會員手機裡存的就是這幾個字，不可以改寫法。 */
export const captionColors = { white: "#ffffff", yellow: "#ffe14d", sky: "#7ee0ff", mint: "#8cf09a", pink: "#ffb3d1", black: "#111111" } as const;

/** 聊天室：和 LINE 一樣的藍底綠泡泡，大家看慣的樣子。過節時跟著佈景換（杜杜龍 2026-12-27），要換的顏色寫在那一款的 look.trim.chat；自己的泡泡一直是綠的。 */
export const chatLight = {
  back: "#8CABD9",
  mine: "#8DE055",
  mineText: "#111111",
  theirs: "#FFFFFF",
  theirsText: "#111111",
  side: "#3F4E6B",
  bar: "#FFFFFF",
  field: "#F1F3F5",
  text: "#111111",
  hint: "#7A828A",
  link: "#1155CC",
  pill: "rgba(0,0,0,0.2)",
} as const;
export type ChatPaint = Record<keyof typeof chatLight, string>;
export const chatDark: ChatPaint = {
  back: "#161618",
  mine: "#9BE38F",
  mineText: "#111111",
  theirs: "#2B2B2E",
  theirsText: "#FFFFFF",
  side: "#8E8E93",
  bar: "#1C1C1E",
  field: "#2C2C2E",
  text: "#FFFFFF",
  hint: "#8E8E93",
  link: "#7DB4FF",
  pill: "rgba(255,255,255,0.14)",
};
/** 聊天裡固定的幾個顏色：送出鈕、長按選單、釘選記號、搜尋到的字、傳不出去的驚嘆號。 */
export const chatMark = { /** 官方標誌自己的白底，每一款佈景都一樣。 */ logo: "#FFFFFF", send: "#3478F6", menu: "#2B2B2B", /** 長按選單的格線、小字。 */ menuLine: "rgba(255,255,255,0.09)", menuText: "#C9C9C9", /** 截圖：綠色大按鈕、「重設」、筆外面那一圈彩色。 */ shot: "#4CC764", reset: "#4270ED", ring: "conic-gradient(#E8577E, #F08A4B, #E9C645, #6CC04A, #3FB6A8, #5B8DEF, #A86BD1, #E8577E)", pin: "#4C7BF4", hit: "#FFF27A", now: "#FF9F1C", bad: "#FF334B", ok: "#06C755" } as const;

/**
 * 問 AI 的扭蛋（杜杜龍 2026-12-29 選的「搖一搖」）：整個畫面是一台亮黃色的玩具機，和聊天室的藍底綠泡泡一樣，每一款佈景、深淺都用同一套。
 * caps＝蛋的顏色，隨機挑：[亮、本色、暗]。
 */
export const gacha = {
  wall: ["#FFF0A8", "#FFD84A", "#F7A90A"], floor: ["#FFC93A", "#E88C00"], edge: "#B86400", /** 抽到的時候後面暗下來的顏色：暖的，黃色蓋上去才不會變灰綠。 */ dusk: "#B04A00", white: "#FFFFFF", cream: "#FFF9E8", ink: "#3A2500", soft: "#7A5A1E", glow: "#FFF3B8", tip: "#F5C842",
  caps: [
    ["#FF9A8B", "#F0453E", "#A81420"], ["#7CC4FF", "#1F8AF0", "#0A4C9E"], ["#8FE39A", "#25A650", "#0B6430"], ["#D9A8FF", "#9446E0", "#561A94"],
    ["#FFB877", "#F2701D", "#A33E00"], ["#7DE8E0", "#0FA5A5", "#04625F"], ["#FF9CCB", "#E83E8C", "#951253"], ["#A9B5FF", "#4C5BE6", "#232E9A"],
    ["#D3E46E", "#86A812", "#4B6400"], ["#E3B695", "#A65F32", "#633012"],
  ],
} as const;

/** 管理中心的底色固定一套，安靜好讀（樣品 admin.css）；按鈕、膠囊、開關、連結跟著佈景的主色換（theme.tsx 的 adminLook，杜杜龍 2026-12-27）。 */
export const adminLight: Partial<Colors> = {
  background: "#F2F4F0",
  surfaceMuted: "#F2F4F0",
  border: "#E3E8E2",
  text: "#17211B",
  textMuted: "#66726A",
  accentSoft: "#E6F1EA",
  danger: "#C4362B",
  dangerFill: "#C4362B",
  track: "#E3E8E2",
};
export const adminDark: Partial<Colors> = { background: "#101312", surfaceMuted: "#252A29" };
/** 管理中心跟著佈景換的只有「主色」這一組（navBar 是沒有封面時那張文字封面的底色，工作室裡看到的要和網站一樣）；底色、框線、字、危險色都用自己的，大片的地方才會安靜好讀。 */
export const ADMIN_FOLLOW = ["accent", "accentText", "accentSoft", "heading", "cover", "coverInk", "navBar"] as const;

/** 管理中心八個房間、首頁各區、找課的分區用的顏色（淺色／深色）：靠顏色認地方，每一款佈景都一樣。後台可以換顏色的分區，用伺服器給的值。 */
export const tints = {
  green: ["#2B8347", "#5DB383"],
  red: ["#C62828", "#E5736B"],
  blue: ["#0F78B8", "#5AAEE0"],
  purple: ["#7A3DB8", "#B08AE0"],
  orange: ["#D97400", "#F0A24A"],
  teal: ["#118A78", "#4CBBAA"],
  gray: ["#5F6B63", "#A6ADAB"],
  // 找課的分區：一區一個固定的顏色，不跟著佈景換；上下相鄰的一冷一暖、色相差很多（tests 會檢查），當字、當鈕的底色都看得清楚。
  leaf: ["#1F7A3D", "#5DB383"],
  ruby: ["#C62828", "#F0827A"],
  sea: ["#0F6FB0", "#5AAEE0"],
  flame: ["#B85C00", "#F0A24A"],
  lagoon: ["#0B7A6B", "#3FC4B0"],
  fuchsia: ["#B8246F", "#F089BC"],
  iris: ["#4A48BE", "#9FA0F5"],
  honey: ["#8A6400", "#E3BE4E"],
  sky: ["#0B7285", "#4FC3DA"],
} as const;
/** main＝不是固定分區的：用佈景的 heading。 */
export type Tint = keyof typeof tints | "main";

/** 沒有圖的課程用文字封面：名稱是課程資料裡的 tint，[底色, 字色] 淺色、深色各一組。不在這裡面的（沒有挑過的都是 sage）用佈景的 cover、coverInk。 */
export const covers: Record<string, readonly [light: readonly [string, string], dark: readonly [string, string]]> = {
  rose: [["#F3DCDD", "#8E4250"], ["#3D2729", "#F0B7BE"]],
  gold: [["#F3E6C4", "#7D5A12"], ["#3B3220", "#EBCB7E"]],
  blue: [["#D8E4F2", "#2F5687"], ["#1F2D3D", "#A9C6EC"]],
  clay: [["#EFDCCF", "#8A4B2A"], ["#3A2A20", "#E8B595"]],
  violet: [["#E3DCF1", "#5A4389"], ["#2C2540", "#C8B7EE"]],
};
/** 清單封面的十種漸層（左上 → 右下）；代號在 shared 的 LIST_COLORS。上面一律放白字。 */
export const gradients: Record<string, readonly [string, string]> = {
  forest: ["#0C603C", "#3FA66B"], ocean: ["#1F4E79", "#4A90C2"], wine: ["#8E2A3A", "#D4586A"], amber: ["#B7791F", "#E0A62E"], lavender: ["#6B4FA0", "#B08CE0"],
  coffee: ["#6B4A2F", "#B5835A"], coral: ["#D4623A", "#F28C4E"], ink: ["#2B2B2E", "#6B6F78"], rose: ["#C2517A", "#E57AA0"], teal: ["#137C83", "#3FB5AE"],
};

/** 「AI」的漸層（左 → 右），上面一律白字；每一款佈景都一樣，一眼認得出來（杜杜龍 2026-12-31）。 */
export const aiWash = { from: "#6B4FA0", to: "#2F6FC2", ink: "#FFFFFF" } as const;

/** 找課「安麗品牌」卡片在深色畫面的兩種紫色，照棋盤交錯（杜杜龍 2026-12-28）。 */
export const brandBacks = ["#4B4780", "#6B67A8"] as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export type Space = keyof typeof space;

export const radius = { xs: 6, sm: 9, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export type Radius = keyof typeof radius;

/** 字級：大小／行高／粗細。畫面用 `<Text variant="…">`，不要自己寫字級。 */
export const type = {
  display: { fontSize: 28, lineHeight: 36, fontWeight: "700" },
  title: { fontSize: 20, lineHeight: 28, fontWeight: "700" },
  headline: { fontSize: 17, lineHeight: 24, fontWeight: "700" },
  body: { fontSize: 16, lineHeight: 24, fontWeight: "400" },
  callout: { fontSize: 14, lineHeight: 20, fontWeight: "400" },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "400" },
  tiny: { fontSize: 12, lineHeight: 16, fontWeight: "700" },
} as const;
export type TypeName = keyof typeof type;

/** 陰影（網頁和 App 都用 boxShadow）。中性的灰黑，不帶色調：哪一款佈景都合。 */
export const shadow = {
  none: undefined,
  bar: "0px 1px 0px rgba(35,35,35,0.10), 0px 3px 10px rgba(35,35,35,0.05)",
  card: "0px 1px 2px rgba(28,28,28,0.05), 0px 6px 18px rgba(28,28,28,0.06)",
  float: "0px 2px 6px rgba(28,28,28,0.14), 0px 10px 26px rgba(28,28,28,0.18)",
  sheet: "0px -12px 40px rgba(0,0,0,0.28)",
  /** 拖起來、浮在手指下面的東西。 */
  lift: "0px 18px 40px rgba(28,28,28,0.27)",
  nav: "0px -3px 12px rgba(35,35,35,0.15)",
} as const;
export type Shadow = keyof typeof shadow;

/** 動畫時間（毫秒）。整站只有這幾種快慢。 */
export const motion = { press: 90, fast: 150, base: 220, slow: 360 } as const;

/** 誰疊在誰上面。整站只有這一張表，不可以自己寫 zIndex 數字。 */
export const z = { base: 0, raised: 2, sticky: 10, bar: 20, fab: 30, mini: 35, nav: 40, layer: 60, flash: 80, fx: 90, gate: 100 } as const;

/** 手指按得到的最小尺寸。 */
export const minTouch = 48;
/** 上方工具列、下方分頁列的高度（還沒乘放大倍數）。 */
export const barHeight = 56;
export const navHeight = 66;
/** 電腦版左側欄、右欄的寬度。 */
export const sideWidth = 232;
export const asideWidth = 300;
