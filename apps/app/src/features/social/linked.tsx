/** 一段文字：裡面的網址可以點，@到的人是綠色、也可以點。 */
import type { ReactNode } from "react";
import type { TextStyle } from "react-native";
import { findMarks } from "@shared/watch/comments.ts";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Text } from "@kit/ui";

type Part = { from: number; to: number; text: string; press: () => void };
const URL_RE = /https?:\/\/[^\s<>"'，。、；！？「」（）]+/g;
export function Linked({ text, marks = [], onMark, lines, style }: { text: string; marks?: readonly { name: string; href: string }[]; onMark?: (m: { name: string; href: string }) => void; lines?: number; style?: TextStyle }) {
  const { c } = useTheme();
  const by = new Map(marks.map((m) => [m.name, m]));
  const parts: Part[] = [
    ...[...text.matchAll(URL_RE)].map((m): Part => ({ from: m.index, to: m.index + m[0].length, text: m[0], press: () => go(inside(m[0])) })),
    ...findMarks(text, [...by.keys()]).map((m): Part => ({ from: m.from, to: m.to, text: text.slice(m.from, m.to), press: () => onMark?.(by.get(m.name)!) })),
  ].sort((a, b) => a.from - b.from);
  const out: ReactNode[] = [];
  let at = 0;
  for (const p of parts) {
    if (p.from < at) continue;
    out.push(text.slice(at, p.from));
    out.push(
      <Text key={p.from} role="link" onPress={p.press} style={[style, { color: c.accentText, fontWeight: "700" }]}>
        {p.text}
      </Text>,
    );
    at = p.to;
  }
  out.push(text.slice(at));
  return (
    <Text lines={lines} style={style}>
      {out}
    </Text>
  );
}
/** 自己網站的網址在 App 裡面開，不要另開分頁。 */
function inside(url: string): string {
  if (typeof location === "undefined" || !url.startsWith(`${location.origin}/`)) return url;
  return url.slice(location.origin.length);
}
