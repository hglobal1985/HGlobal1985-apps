import { Image, Text, View } from "react-native";
import { resolveUrl, type ChatBadge } from "@/api/client";
import { StaticRankBadge, capOverlayBadgeWidth } from "@/features/rank-badge";
import { MemberAvatar } from "@/features/avatar/member-avatar";
import { useTheme } from "@/theme/theme";
import { useModeProfile } from "@/lib/app-mode";
import { centerShort } from "@/features/format";
import { iconScale } from "@/lib/icon-px";
import { Icon } from "@/ui";

/**
 * 省力詢問（杜杜龍 2026-12-19：聊天要撐 2 萬～20 萬人，第一優先是穩定，不一定要即時）：
 * - 聊天室：最近 1 分鐘有人說話或在打字＝每 3 秒問一次新訊息；安靜下來＝每 10 秒問一次。
 * - 聊天首頁、底部未讀數：帶上次拿到的「版本」去問，沒變伺服器只回「沒變」（不碰資料庫）；每隔一段時間一定整份重讀一次（萬一版本沒更新到也不會卡住）。
 */
export const CHAT_IDLE_MS = 60_000;
export const CHAT_IDLE_POLL_MS = 10_000;
export type ChatVer = { v: string; at: number };
/** 這次詢問要不要帶版本（離上次整份重讀不到 full 毫秒才帶）。 */
export const verQuery = (r: ChatVer, full = 60_000): string => (r.v && Date.now() - r.at < full ? `v=${encodeURIComponent(r.v)}` : "");
/** 收到回應：沒變回 false（畫面不用更新）；有變就記下新版本、回 true。 */
export function verTake(r: ChatVer, res: { v?: string; same?: boolean }): boolean {
  if (res.same) return false;
  r.v = res.v ?? "";
  r.at = Date.now();
  return true;
}

/** 聊天畫面固定用的顏色（仿 LINE：綠色未讀數、藍灰色聊天室、自己的訊息是綠色泡泡；杜杜龍 2026-12-18）。 */
export const CHAT_COLOR = { green: "#06C755", room: "#8CABD9", mine: "#8DE055", theirs: "#FFFFFF", meta: "#3F4E6B", red: "#FF334B", ink: "#111111" };

/**
 * 聊天室的配色，跟著淺色／深色模式（杜杜龍 2026-12-18 給 LINE 深色模式截圖）：
 * 淺色＝藍灰背景、對方白色泡泡；深色＝近黑背景、對方深灰泡泡白字；自己的泡泡兩種模式都是綠底黑字。
 */
export function useChatColors() {
  const dark = useTheme().scheme === "dark";
  return dark
    ? { dark, room: "#161618", mine: "#9BE38F", mineInk: "#111111", theirs: "#2B2B2E", ink: "#FFFFFF", meta: "#8E8E93", bar: "#1C1C1E", field: "#2C2C2E", hint: "#7C7C80", link: "#7DB4FF", chip: "rgba(255,255,255,0.14)", unreadBar: "rgba(255,255,255,0.2)", card: "#2B2B2E", cardSub: "#A0A0A5" }
    : { dark, room: CHAT_COLOR.room, mine: CHAT_COLOR.mine, mineInk: "#111111", theirs: "#FFFFFF", ink: "#111111", meta: CHAT_COLOR.meta, bar: "#FFFFFF", field: "#F1F3F5", hint: "#9AA0A6", link: "#1155CC", chip: "rgba(0,0,0,0.22)", unreadBar: "rgba(26,48,96,0.42)", card: "#FFFFFF", cardSub: "#6B7280" };
}

/** 聊天裡每個人的名字一律接中心簡稱（去掉「中心」二個字，杜杜龍 2026-12-22）：「杜杜龍・新竹」；沒有中心就只有名字。 */
export function personTitle(p: { sub: string; name: string; center?: string }): string {
  const t = (p.center ?? "").trim();
  return !t || t === "無" || p.sub.startsWith("@") ? p.name : `${p.name}・${centerShort(t)}`;
}

/** 圓形頭像；沒有照片顯示名字第一個字。 */
/**
 * 聊天裡所有頭像：獎銜獎章圖疊在照片內部的右上角、突出照片外約 20%（杜杜龍 2026-12-18：比照留言板 features/comments/comment-board.tsx）。
 * 獎章寬＝頭像的 48%（54 的頭像約 26，和留言板主留言一樣）。
 */
/**
 * 聊天裡的獎章寬度：扁長形的獎章（例如銅章，寬比高大很多）看起來特別小，只在聊天放大（杜杜龍 2026-12-18；
 * 課程 › 人物列表的尺寸不動）。直的獎章照原本寬度。
 */
export function chatBadgeWidth(base: number, art: ChatBadge["art"] | null | undefined): number {
  if (!art || !(art.height > 0)) return base;
  const okY = art.bottom > art.top;
  const okX = typeof art.left === "number" && typeof art.right === "number" && art.right > art.left;
  const ratio = (okX ? art.right! - art.left! : art.width) / (okY ? art.bottom - art.top : art.height);
  // 獎章本身最寬不超過頭像的 48%（杜杜龍 2026-12-20：2016 版橢圓獎章太巨大，要和銅章一樣大）。
  return capOverlayBadgeWidth(ratio > 1.3 ? Math.round(base * 1.45) : base, base, art);
}

export function ChatAvatar({ badge, ...p }: { badge?: ChatBadge | null } & Parameters<typeof ChatFace>[0]) {
  if (!badge?.url) return <ChatFace {...p} />;
  const w = Math.max(16, Math.round(p.size * 0.48));
  return (
    <View style={{ width: p.size, height: p.size }}>
      <ChatFace {...p} />
      <View pointerEvents="none" style={{ position: "absolute", top: -Math.round(w * 0.2), right: -Math.round(w * 0.2) }}>
        <StaticRankBadge url={badge.url} art={badge.art} width={chatBadgeWidth(w, badge.art)} maxHeight={Math.round(w * 1.4)} />
      </View>
    </View>
  );
}

function ChatFace({ url, name, size, secretary, system, sub }: { url: string | null; name: string; size: number; /** 會員編號：有手動上傳的頭像庫就優先用它輪播（全站統一頭像，杜杜龍 2026-12-18）。 */ sub?: string | null; /** 「寰宇總部祕書」這個角色：固定用寰宇 Logo（和首頁標題同一張圖，杜杜龍 2026-12-18；不顯示擔任者本人的頭像）。 */ secretary?: boolean; /** 「系統」這個角色（聊天頁「系統」分類的通知）：灰藍底鈴鐺圖示。 */ system?: boolean | "comment" }) {
  const { c } = useTheme();
  if (system)
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#5B6B7A", alignItems: "center", justifyContent: "center" }}>
        <Icon name={system === "comment" ? "chatbubbles-outline" : "notifications-outline"} size={size * 0.56} color="#FFFFFF" />
      </View>
    );
  if (secretary)
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E3E6EA", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        <Image source={require("../../../assets/logo.png")} style={{ width: size * 0.78, height: size * 0.78 }} resizeMode="contain" accessibilityLabel="寰宇總部" />
      </View>
    );
  const fallback = url ? (
    <Image source={{ uri: resolveUrl(url) }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.border }} accessibilityIgnoresInvertColors />
  ) : (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: size * 0.42, fontWeight: "700", color: c.accentText }}>{[...name][0] ?? "?"}</Text>
    </View>
  );
  return <MemberAvatar sub={sub} size={size} name={name} fallback={fallback} />;
}

/** 小紅泡泡＋數字（分類膠囊右上角）；size="row"＝清單列右邊的綠色未讀數。 */
export function CountDot({ n, tone = "red" }: { n: number; tone?: "red" | "green" }) {
  if (n <= 0) return null;
  const small = tone === "red";
  const h = small ? 16 : 20;
  return (
    <View style={{ minWidth: h, height: h, borderRadius: h / 2, paddingHorizontal: small ? 4 : 6, backgroundColor: small ? CHAT_COLOR.red : CHAT_COLOR.green, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#FFFFFF", fontSize: small ? 10 : 12, fontWeight: "700", lineHeight: h }}>{n > 999 ? "999+" : n}</Text>
    </View>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
/** 訊息旁邊的時間：上午 10:05。 */
export function clockLabel(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h < 12 ? "上午" : "下午"} ${h % 12 === 0 ? 12 : h % 12}:${pad(d.getMinutes())}`;
}
/** 清單列右上角的時間：今天顯示幾點、昨天、今年顯示月/日、更早顯示年/月/日。 */
export function listTimeLabel(iso: string, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (sameDay(d, now)) return clockLabel(iso);
  if (sameDay(d, new Date(now.getTime() - 86_400_000))) return "昨天";
  return d.getFullYear() === now.getFullYear() ? `${d.getMonth() + 1}/${d.getDate()}` : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
/** 聊天室裡的日期分隔（杜杜龍 2026-12-22：照 LINE）：今天、昨天、11月19日週四；不是今年的前面加年份。照使用者當地時間。 */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (sameDay(d, now)) return "今天";
  if (sameDay(d, new Date(now.getTime() - 86_400_000))) return "昨天";
  const md = `${d.getMonth() + 1}月${d.getDate()}日週${"日一二三四五六"[d.getDay()]}`;
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}年${md}`;
}
/**
 * 聊天室的日期分隔膠囊（杜杜龍 2026-12-22：照 LINE 的樣子，全站聊天畫面共用這一個，不要各寫各的）：
 * 置中的圓角膠囊、比背景深一階的半透明底、白字。
 */
export function DayChip({ at }: { at: string }) {
  const cc = useChatColors();
  return (
    <View style={{ alignSelf: "center", marginTop: 12, marginBottom: 4, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 16, backgroundColor: cc.chip }}>
      <Text style={{ color: "#FFFFFF", fontSize: 13, lineHeight: 18 }}>{dayLabel(at)}</Text>
    </View>
  );
}
/**
 * 「以下為尚未閱讀的訊息」分隔列（杜杜龍 2026-12-22：照 LINE）：進聊天室時放在第一則還沒讀的訊息上面。
 * 幾乎滿版的圓角長條、比日期膠囊再深一階、左邊白色標籤圖示、白字置中。
 */
export function UnreadDivider({ onLayout }: { onLayout?: (e: import("react-native").LayoutChangeEvent) => void }) {
  const cc = useChatColors();
  return (
    <View onLayout={onLayout} accessibilityRole="text" accessibilityLabel="以下為尚未閱讀的訊息" style={{ marginHorizontal: 10, marginTop: 12, marginBottom: 2, height: 34, borderRadius: 17, backgroundColor: cc.unreadBar, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", left: 14, transform: [{ rotate: "225deg" }] }}>
        <Icon name="pricetag" size={15} color="#FFFFFF" />
      </View>
      <Text style={{ color: "#FFFFFF", fontSize: 14, lineHeight: 20 }}>以下為尚未閱讀的訊息</Text>
    </View>
  );
}
export const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/**
 * 名字右邊的推播圓圈（杜杜龍 2026-12-18）：這位會員有裝置開著推播＝綠色細框圓圈＋小鈴鐺（和秘書「官方」標籤同色同線條、不寫字）；
 * 沒開＝很淡的灰色。不知道（例如 AI助理、系統）就不顯示。
 */
export function PushDot({ on, size = 16 }: { on: boolean | undefined; size?: number }) {
  const { c } = useTheme();
  if (on === undefined) return null;
  const col = on ? CHAT_COLOR.green : c.border;
  // 圓圈跟著圖示實際大小放大（平板的圖示比寫的 size 大，lib/icon-px.ts）：不然鈴鐺會塞滿整個圓圈、線條黏在一起（杜杜龍 2026-12-21 iPad 回報）。
  const box = Math.round(size * iconScale());
  return (
    <View accessibilityLabel={on ? "已開啟推播，會收到通知" : "沒有開啟推播"} style={{ flexShrink: 0, width: box, height: box, borderRadius: box / 2, borderWidth: Math.max(1, Math.round(iconScale() * 0.8)), borderColor: col, alignItems: "center", justifyContent: "center", opacity: on ? 1 : 0.6 }}>
      <Icon name="notifications" size={Math.round(size * 0.6)} color={col} />
    </View>
  );
}

/** 聊天訊息的字體大小：一般 18、至尊模式 22（杜杜龍 2026-12-19 再放大一級；聊天室、輸入框、AI助理、系統通知共用這一份，不要各寫各的）。 */
export const CHAT_FONT = { normal: 18, big: 22 } as const;
export function useChatFont(): number {
  return useModeProfile().bigLayout ? CHAT_FONT.big : CHAT_FONT.normal;
}
