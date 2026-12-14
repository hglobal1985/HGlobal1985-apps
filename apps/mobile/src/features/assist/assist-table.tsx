import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { AssistMember } from "@/api/client";
import { centerShort } from "@/features/format";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

/**
 * 「我負責的會員」表格（杜杜龍 2026-12-07 選 D 款）：
 * - 字級依表格寬度自動算，整張表一定塞進螢幕寬度、不會左右捲動（不跟手機字體放大，才不會超出）。
 * - 每欄最寬三個中文字；超過就顯示前兩個字＋「…」。姓名、中心、獎銜例外：字多時自動縮小字級（多小都可以）、最多換成三行塞進格子。
 * - 所有列一樣高（不因內容改變列高）。點欄位標題排序，再點一次反過來；空白的一律排在最後。
 */
export type SortKey = "name" | "center" | "rank" | "years" | "plat" | "diam" | "amg" | "role";
export type Sort = { key: SortKey; dir: "asc" | "desc" } | null;

const PAD = 2;
/** 一個中文字實際畫出來比字級略寬，欄寬多留一點，三個字才不會被瀏覽器自己截斷。 */
const W3 = 3.3;
const COLS: { key: SortKey; head: string; units: number }[] = [
  { key: "name", head: "姓名", units: W3 },
  { key: "center", head: "中心", units: W3 },
  { key: "rank", head: "獎銜", units: W3 },
  { key: "years", head: "等級", units: 2.6 }, // 全站「年資」改稱「等級」（杜杜龍 2026-12-14），數字同頭像等級泡泡
  { key: "plat", head: "白金", units: W3 },
  { key: "diam", head: "鑽石", units: W3 },
  { key: "amg", head: "會後會", units: W3 },
  { key: "role", head: "職務", units: W3 },
];
/** 姓名、中心、獎銜：字多時自動縮小字、最多換三行，不截斷（杜杜龍 2026-12-07）；其他欄超過三字顯示「…」。 */
const WRAP = new Set<SortKey>(["name", "center", "rank"]);
/** 白金、鑽石、會後會：夫妻二人（用 &、、、/、+、逗號分開）一律分成兩行，一行一人；字多時縮小字讓每行放得下（杜杜龍 2026-12-07）。 */
const COUPLE = new Set<SortKey>(["plat", "diam", "amg"]);
export function splitCouple(t: string): [string, string] | null {
  const parts = t.split(/\s*[&＆、,，/／+＋;；]\s*/).map((x) => x.trim()).filter(Boolean);
  return parts.length >= 2 ? [parts[0]!, parts.slice(1).join("、")] : null;
}
/** 兩行各自一行放得下的字級（多小都可以，最小 5）。 */
function fitTwo(lines: [string, string], base: number, inner: number, rowH: number): number {
  const u = Math.max(unitsOf(lines[0]), unitsOf(lines[1]));
  for (let f = base; f >= 5; f -= 0.5) if (u * f <= inner * 0.9 && 2 * f * 1.18 <= rowH - 4) return f;
  return 5;
}
const SUM_UNITS = COLS.reduce((a, b) => a + b.units, 0);

/** 加入日期（YYYY-MM-DD）到今天的年資（年，可有小數）；沒填回 null。 */
export function yearsOf(joinDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(joinDate)) return null;
  const ms = Date.now() - new Date(`${joinDate}T00:00:00+08:00`).getTime();
  return ms < 0 ? 0 : ms / (365.25 * 86400_000);
}
export const yearsText = (joinDate: string) => {
  const y = yearsOf(joinDate);
  return y === null ? "" : String(Math.floor(y)); // 等級＝滿幾年（未滿 1 年＝0），和等級泡泡一致
};

/** 每格顯示的文字。 */
export function cellText(m: AssistMember, key: SortKey): string {
  switch (key) {
    case "name":
      return m.legalName || m.name;
    case "center":
      return m.center ? centerShort(m.center) : "";
    case "rank":
      return m.rankLabel;
    case "years":
      return yearsText(m.joinDate);
    case "plat":
      return m.uplinePlatinum;
    case "diam":
      return m.uplineDiamond;
    case "amg":
      return m.afterMeetingGroup;
    case "role":
      return m.roles.join("、");
  }
}

/** 文字寬度（以一個中文字＝1 計；英數與半形符號約 0.6）。 */
const unitsOf = (s: string) => [...s].reduce((a, ch) => a + (/[\x20-\x7e]/.test(ch) ? 0.6 : 1), 0);
/** 超過三個中文字寬：留前面放得下兩個字的部分＋「…」。 */
export function clip3(s: string): string {
  if (unitsOf(s) <= 3) return s;
  let out = "";
  for (const ch of s) {
    if (unitsOf(out + ch) > 2) break;
    out += ch;
  }
  return `${out}…`;
}

/** 獎銜：從表格字級往下縮，找到最多三行、又放得進固定列高的字級。 */
export function fitRank(label: string, base: number, inner: number, rowH: number): number {
  const u = unitsOf(label);
  for (let f = base; f >= 5; f -= 0.5) {
    const lines = Math.ceil((u * f) / (inner * 0.82));
    if (lines <= 3 && lines * f * 1.18 <= rowH - 4) return f;
  }
  return 5;
}

/** 排序：空白一律在最後；獎銜依中央的獎銜階梯順序，年資依加入日期。 */
export function sortMembers(list: AssistMember[], sort: Sort, rankOrder: string[]): AssistMember[] {
  if (!sort) return list;
  const val = (m: AssistMember): number | string | null => {
    if (sort.key === "rank") {
      const i = rankOrder.indexOf(m.rank);
      return i < 0 ? (m.rankLabel ? 1e6 : null) : i;
    }
    if (sort.key === "years") return yearsOf(m.joinDate);
    return cellText(m, sort.key) || null;
  };
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const d = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "zh-Hant");
    return d * sign;
  });
}

export function AssistTable({ rows, sort, onSort, onOpen }: { rows: AssistMember[]; sort: Sort; onSort: (s: Sort) => void; onOpen: (m: AssistMember) => void }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const fs = w ? Math.max(9, Math.min(18, (w - COLS.length * PAD * 2) / SUM_UNITS)) : 13;
  const rowH = Math.max(44, Math.round(fs * 3.3));
  const headH = Math.round(fs * 2.7 + 8);
  const inner = (u: number) => (w ? ((w - COLS.length * PAD * 2) * u) / SUM_UNITS : u * fs);
  const tap = (key: SortKey) => onSort(sort?.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" });
  const cell = (u: number) => ({ flex: u, paddingHorizontal: PAD, justifyContent: "center" as const, alignItems: "center" as const, overflow: "hidden" as const });
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ marginHorizontal: -space.sm, borderRadius: 10, overflow: "hidden", borderWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: "row", height: headH, backgroundColor: c.accentSoft, borderBottomWidth: 2, borderBottomColor: c.accentText }}>
        {COLS.map((col) => {
          const on = sort?.key === col.key;
          return (
            <Pressable key={col.key} onPress={() => tap(col.key)} accessibilityRole="button" accessibilityLabel={`依${col.head}排序${on ? (sort!.dir === "asc" ? "，目前遞增" : "，目前遞減") : ""}`} style={cell(col.units)}>
              <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: fs, fontWeight: "800", color: on ? c.accentText : c.text }}>
                {col.head}
              </Text>
              <Text allowFontScaling={false} style={{ fontSize: fs * 0.8, color: on ? c.accentText : c.textMuted, opacity: on ? 1 : 0.45 }}>
                {on ? (sort!.dir === "asc" ? "▲" : "▼") : "▲▼"}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {rows.map((m, i) => (
        <Pressable key={m.memberId} onPress={() => onOpen(m)} accessibilityRole="button" accessibilityLabel={`協助修改 ${m.legalName || m.name || "這位會員"}`} style={({ pressed }) => ({ flexDirection: "row", height: rowH, backgroundColor: pressed ? c.accentSoft : i % 2 ? c.surfaceMuted : c.surface, borderTopWidth: i ? 1 : 0, borderTopColor: c.border })}>
          {COLS.map((col) => {
            const t = cellText(m, col.key);
            const two = COUPLE.has(col.key) && t ? splitCouple(t) : null;
            if (two) {
              const f = fitTwo(two, fs, inner(col.units), rowH);
              return (
                <View key={col.key} style={cell(col.units)}>
                  {two.map((x, j) => (
                    <Text key={j} allowFontScaling={false} numberOfLines={1} style={{ fontSize: f, lineHeight: f * 1.18, textAlign: "center", color: c.text }}>
                      {x}
                    </Text>
                  ))}
                </View>
              );
            }
            if (WRAP.has(col.key) && t) {
              const f = fitRank(t, fs, inner(col.units), rowH);
              return (
                <View key={col.key} style={cell(col.units)}>
                  <Text allowFontScaling={false} numberOfLines={3} style={{ fontSize: f, lineHeight: f * 1.18, textAlign: "center", color: c.text, fontWeight: col.key === "center" ? "400" : "700" }}>
                    {t}
                  </Text>
                </View>
              );
            }
            return (
              <View key={col.key} style={cell(col.units)}>
                <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: fs, color: t ? c.text : c.textMuted, fontWeight: col.key === "name" ? "800" : "400" }}>
                  {t ? clip3(t) : "—"}
                </Text>
              </View>
            );
          })}
        </Pressable>
      ))}
    </View>
  );
}
