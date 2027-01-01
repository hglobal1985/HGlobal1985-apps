/**
 * 佈景的十六個插座。畫面決定「有什麼、按了做什麼」，佈景只決定長相、動畫、聲音、文字（docs/new/05-前台.md「佈景主題」）。
 * 每一款一個資料夾：packages/skins/<代號>/，怎麼加新的一款看那裡的 README.md。沒做的地方會自動套色，欠哪幾樣用 npm run skins 看。
 *
 * 一款佈景一共三十樣（packages/skins/slots.ts），輪到它上場之前要補齊（杜杜龍 2026-12-27）。這裡是 1～15，在 <代號>/app/；其他的在：
 *   ⑯LINE 引導頁 guide.ts　⑰訪客推薦加入會員頁、⑳短影音的四格、㉙標題卡 stage.ts　⑱登入頁 door.ts　㉒升級中、沒有網路 down.ts
 *   ⑲邀請頁、㉑提示畫面、㉔成就排行榜的抬頭、㉕聊天室、沒有封面時的圖：look.trim（theme/theme.tsx 的 Trims）
 *   ㉜全螢幕淡淡的小動畫：app/layer.tsx（look.trim 之外，由外框放在最上層）
 *   ㉓分享預覽圖、㉖桌面圖示、㉗每週報告信、㉘LINE 選單、LINE 卡片的顏色：colors.ts 的 plain、files，圖用 art.mjs 產生
 */
import type { ComponentType, ReactNode } from "react";
import type { Badge } from "../../../shared/src/member.ts";
import type { Feel } from "../feel/feel.ts";
import type { Provider } from "../session/core.ts";
import type { Look } from "../theme/theme.tsx";
import type { Tint } from "../theme/tokens.ts";
import type { FileMark } from "../ui/course-card.tsx";
import type { FaceRingProps } from "../ui/face-ring.tsx";
import type { IconName } from "../ui/icon-types.ts";

/* ───────── 十個「畫面」插座：收資料、畫出來 ───────── */

/** 1 大門：登入畫面。 */
export type GateProps = {
  /** 上次用哪一種登入（排第一個、標「上次用這個」）。 */
  last: Provider | null;
  /** 哪些可以用；沒開通的不出現。 */
  ways: readonly { id: Provider; label: string }[];
  /** 正在前往登入的那一個。 */
  going: Provider | null;
  onPick: (via: Provider) => void;
  /** 先不登入，隨便看看。 */
  onSkip: () => void;
  /** 登入沒成功時的一句話。 */
  note?: string | null;
  /** 放在登入按鈕上面的（是誰邀請你來的）。 */
  lead?: ReactNode;
};
/** 2 通行證：我的行動條碼和身分。 */
export type PassProps = {
  /** 抬頭的字：Am-Card條碼；訪客是「我的條碼」。 */
  title: string;
  name: string;
  avatar: string | null;
  rankName: string | null;
  badge: Badge | null;
  center: string | null;
  system: string | null;
  kindLabel: string;
  /** 條碼內容；null＝還沒拿到。 */
  code: string | null;
  /** 會員自己上傳的條碼原圖；有給就放它，不畫 code。 */
  photo?: string | null;
  /** 還沒有條碼時，放在條碼那一格的東西（請他上傳 Am-Card 的截圖）。 */
  ask?: ReactNode;
  /** 條碼下面印的字（會員編號）。 */
  no: string | null;
  since: string | null;
  stats: readonly { label: string; value: string }[];
  /** 條碼多久換一次新的（倒數用）。 */
  secondsLeft?: number;
  actions?: ReactNode;
  /** 整張卡最多多高：條碼照這個縮放，從最上面到按鈕一個畫面看完（杜杜龍 2026-12-28）。 */
  room?: number;
};
/** 小樹：今天看了多久、有沒有澆水、連續幾天。 */
export type TreeState = { minutes: number; goal: number; streak: number; watered: boolean; /** 小樹長到第幾階段 0～5。 */ stage: number };
export type HomeShelf = { key: string; title: string; icon?: IconName; tint?: string; count?: number; href: string; children: ReactNode };
/** 3 主畫面。 */
export type HomeProps = {
  name: string | null;
  tree: TreeState | null;
  onWater: () => void;
  /** 點小樹：看它怎麼長大、這七天哪幾天有來。 */
  onTree?: () => void;
  /** 「今天三件事」已經由它的插座畫好，這裡只決定放哪裡。 */
  today: ReactNode;
  /** 每天一句、中心的樹、排行榜入口。 */
  more?: ReactNode;
  shelves: readonly HomeShelf[];
  /** 其他要插進來的（安裝 App 的提醒、公告）。 */
  extra?: ReactNode;
};
/** 4 今天三件事。 */
export type TodayItem = { key: string; icon: IconName; title: string; sub: string; tag?: { label: string; tone: "danger" | "warning" | "accent" }; href?: string; onPress?: () => void; done?: boolean };
export type TodayProps = { items: readonly TodayItem[] };
/** 6 課程路線：一堂一堂往下走。 */
export type RouteStep = { key: string; title: string; /** 上台的人。 */ who?: ReactNode; /** 他們的照片（左邊的圓圈，好幾位每秒換一位）。 */ faces?: FaceRingProps["people"]; /** 附件有哪幾種。 */ files?: readonly FileMark[]; sub?: string; progress: number; done: boolean; now?: boolean; /** 正在播。 */ going?: boolean; /** 可以直接播。 */ play?: boolean; /** 不能看：寫原因；true＝只畫鎖（原因上面已經寫了）。 */ locked?: string | boolean | null; kind?: "play" | "sound" | "file" | "image"; /** 檔案是哪一種（PDF、簡報…）的圖示和顏色。 */ icon?: readonly [IconName, Tint] | undefined; onPress?: () => void; href?: string; action?: ReactNode; no?: number };
export type RouteProps = { steps: readonly RouteStep[] };
/**
 * 7 播放器外框：封面和影片上面的控制鈕、進度條長什麼樣子。影片本身和操作由播放器負責（features/play/player）。
 * 裡面空的地方要讓手指點得到下面的影片（style 加上 theme/through.ts 的 through）。
 */
export type PlayerFrameProps = {
  children?: ReactNode;
  /** 0～1。 */
  progress: number;
  buffered: number;
  /** 「1:08:49」「1:51:00」；還不知道多長時是空的。 */
  time: string;
  total: string;
  playing: boolean;
  /** 正在讀取：中間換成讀取中的圖，大按鈕先不出現。 */
  waiting: boolean;
  /** 還沒按過播放：只有封面、大按鈕、時間。 */
  idle: boolean;
  title: string;
  onToggle: () => void;
  onSeek: (ratio: number) => void;
  /** 倒退、快轉幾秒；沒給就不畫。 */
  onSkip?: (by: number) => void;
  /** 左上角（返回）、右上角（字幕、倍速、全螢幕）。 */
  lead?: ReactNode;
  controls?: ReactNode;
  showControls: boolean;
  /** YouTube 自己的暫停鈕正在正中間：控制列收起來了，大按鈕也要留著蓋住它。 */
  hold?: boolean;
  /** 正中間改放這個（大按鈕、讀取中的圖都先不出來）。 */
  center?: ReactNode;
};
/** 大按鈕多大。一定要是實心、不透明的圓：YouTube 自己有一顆 56～68 點的按鈕藏不掉，靠它蓋住（docs/old-rules/layout-responsive.md「正中間按鈕第二次調整」）。 */
export const PLAY_SIZE = 72;
/** 8 短影音外框：四周的裝飾（舞台本身在 apps/app/stage，不歸佈景管）。 */
export type ReelsFrameProps = { children?: ReactNode };
/** 9 分頁列。 */
/** away＝這一顆亮著，可是人已經不在它的第一頁：要畫返回小箭頭（杜杜龍 2026-12-22 選的樣子），不可以用會蓋住畫面的泡泡。 */
export type NavTab = { key: string; label: string; icon: IconName; href: string; badge?: number; away?: boolean };
export type NavProps = {
  tabs: readonly NavTab[];
  now: string;
  onPick: (tab: NavTab) => void;
  /** 手指剛碰到、還沒放開：那一頁先開始準備。 */
  onTouch?: (tab: NavTab) => void;
  /** bottom 手機底部；side 平板橫式、電腦左側。 */
  place: "bottom" | "side";
  /** 左側欄下面放的東西（會員名片、設定）。左側欄有自己底色的佈景，要把字的顏色交給它。 */
  foot?: (ink?: string) => ReactNode;
};
/** 10 個人頁、「我的」最上面那一塊（資料怎麼來看 apps/app 的 features/me/person-card.tsx）。 */
export type ProfileProps = {
  name: string;
  avatar: string | null;
  rankName: string | null;
  badge: Badge | null;
  /** 「寰宇新竹」。 */
  place: string;
  /** 傳統職業：好幾個時一次寫一個，輪流換。 */
  titles: readonly string[];
  /** 加入滿幾年：頭像右下角的泡泡；不想顯示給 null。 */
  years: number | null;
  /** 卡片下面那一條數字：一定排在同一列；有 onPress 的按得下去（訂閱者）。 */
  stats: readonly { label: string; value: string; unit: string; onPress?: () => void }[];
  /** 職務（會長、審核員…）。 */
  roles: readonly string[];
  /** 頭像左下角的小相機：還沒放過大頭照（按不到，按頭像就是換）；給 onCamera 就是一顆按鈕，管理照片用，按頭像留給看大張照片。 */
  camera?: boolean;
  onCamera?: () => void;
  onAvatar?: () => void;
  onName?: () => void;
  /** 卡片最下面的按鈕；main＝金色那一顆（通行證）。 */
  buttons?: readonly { label: string; icon: IconName; href: string; main?: boolean }[];
};

export type SkinParts = {
  gate: GateProps;
  pass: PassProps;
  home: HomeProps;
  today: TodayProps;
  route: RouteProps;
  player: PlayerFrameProps;
  reels: ReelsFrameProps;
  nav: NavProps;
  profile: ProfileProps;
};
export type PartName = keyof SkinParts;

/* ───────── 六個「感覺」插座 ───────── */

/** 11 換頁：新的一頁怎麼進來。只能用位移、縮放、透明度。 */
export type PageMotion = { /** 往裡面走（點進去）。 */ push: Keyframes; /** 切分頁；dir：1 往右、-1 往左。 */ tab: (dir: 1 | -1) => Keyframes; ms: number; ease: string };
export type Keyframes = { from: { x?: number; y?: number; scale?: number; opacity?: number } };
/** 12 慶祝：在畫面的某個位置放一次。 */
export type CheerKind = "like" | "water" | "lesson" | "course" | "badge";
export type Cheer = (kind: CheerKind, at?: { x: number; y: number }) => void;
/** 13 文案：每一款可以有自己的說法；沒寫的用經典校園的。 */
export type Say = {
  hello: (hour: number) => string;
  water: string;
  watered: string;
  lessonDone: string;
  courseDone: string;
  emptyList: string;
  gateTitle: string;
  gateSub: string;
};
/** 14 音效：每一種動作的音符（當場合成，不用聲音檔）。 */
export type SoundNote = { from: number; to?: number; at?: number; len: number; type?: "sine" | "triangle" | "square" | "sawtooth"; gain?: number };
export type SoundSet = Record<Feel, readonly SoundNote[]>;
/** 15 背景音樂：後台沒有上傳時用的；song＝合成曲的代號（feel/songs.ts）。 */
export type MusicTrack = { id: string; title: string; song?: string; url?: string };

export type SkinKind = "default" | "learn" | "holiday";
export type Skin = {
  id: string;
  name: string;
  /** default 大家都能選；learn 學習解鎖；holiday 節日專用。 */
  kind: SkinKind;
  slogan: string;
  /** 顏色、圓角、按鈕形狀（theme/theme.tsx 的 Look）。 */
  look: Look;
  parts: { [K in PartName]: ComponentType<SkinParts[K]> };
  page: PageMotion;
  cheer: Cheer;
  say: Say;
  sound: SoundSet;
  music: readonly MusicTrack[];
  /** 首頁小樹換成自己的樣子（沒寫就是原本的小樹）；長大的階段一樣是 0～5。 */
  tree?: ComponentType<{ stage: number; size: number }>;
  /** 整頁飄的東西（下雪…）：疊在每一頁上面、分頁列下面，按不到。path＝現在在哪一頁；短影音、看課、聊天室一定要讓開。 */
  layer?: ComponentType<{ path: string }>;
  /** 一直按會奏出一段旋律：每按一下，響下一個音（頻率）。沒寫就都是 sound.tap。 */
  tune?: readonly number[];
  /** 16 從 LINE 等內建瀏覽器進來時看到的首頁：伺服器那邊的代號（apps/learn 的 inapp 頁）。 */
  inapp: string;
};
