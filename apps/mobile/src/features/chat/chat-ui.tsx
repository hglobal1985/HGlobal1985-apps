import { Image, Text, View } from "react-native";
import { resolveUrl } from "@/api/client";
import { useTheme } from "@/theme/theme";

/** 聊天畫面固定用的顏色（仿 LINE：綠色未讀數、藍灰色聊天室、自己的訊息是綠色泡泡；杜杜龍 2026-12-18）。 */
export const CHAT_COLOR = { green: "#06C755", room: "#8CABD9", mine: "#8DE055", theirs: "#FFFFFF", meta: "#3F4E6B", red: "#FF334B", ink: "#111111" };

/** 圓形頭像；沒有照片顯示名字第一個字。 */
export function ChatAvatar({ url, name, size }: { url: string | null; name: string; size: number }) {
  const { c } = useTheme();
  if (url) return <Image source={{ uri: resolveUrl(url) }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.border }} accessibilityIgnoresInvertColors />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: size * 0.42, fontWeight: "700", color: c.accentText }}>{[...name][0] ?? "?"}</Text>
    </View>
  );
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
/** 聊天室裡的日期分隔：今天、昨天、12/18（五）。 */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (sameDay(d, now)) return "今天";
  if (sameDay(d, new Date(now.getTime() - 86_400_000))) return "昨天";
  const md = `${d.getMonth() + 1}/${d.getDate()}（${"日一二三四五六"[d.getDay()]}）`;
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}/${md}`;
}
export const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
