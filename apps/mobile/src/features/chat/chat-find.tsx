import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, TextInput, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, DateSelect, Icon } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { space } from "@/theme/tokens";
import { CHAT_COLOR, useChatColors } from "./chat-ui";

/**
 * 聊天的放大鏡搜尋（杜杜龍 2026-12-18，介面照 LINE 一模一樣）：
 * - 上方：左邊「＜」返回，右邊一整條圓角搜尋框（放大鏡＋「訊息」提示字，有字時右邊出現灰色 ✕ 清除）。
 * - 下方：左邊 ︿ ﹀ 兩個箭頭（︿＝往更舊的、﹀＝往更新的；到頭了變淡灰）、中間「目前第幾筆 / 共幾筆」、最右邊日曆（跳到某一天）。
 * - 符合的字：聊天泡泡裡黃色底；搜尋結果清單裡綠色字。
 * 只搜尋目前這一頁的內容（聊天室＝這個對話；AI助理＝那一位的訊息；聊天首頁＝這個分類的人和訊息）。
 */

/** 上方搜尋列（取代原本的標題列）。 */
export function FindHeader({ value, onChange, onBack, top = 0, placeholder = "訊息" }: { value: string; onChange: (v: string) => void; onBack: () => void; /** 上方安全區高度。 */ top?: number; placeholder?: string }) {
  const cc = useChatColors();
  return (
    <View style={{ paddingTop: top, backgroundColor: cc.bar }}>
      <View style={{ height: 60, flexDirection: "row", alignItems: "center", paddingLeft: 4, paddingRight: space.lg, gap: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="結束搜尋" onPress={onBack} hitSlop={6} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="chevron-back" size={28} color={cc.ink} />
        </Pressable>
        <View style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: cc.field, flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 8, gap: 8 }}>
          <Icon name="search" size={20} color={cc.ink} />
          <TextInput
            accessibilityLabel="搜尋"
            autoFocus
            value={value}
            onChangeText={onChange}
            placeholder={placeholder}
            placeholderTextColor={cc.hint}
            returnKeyType="search"
            style={[{ flex: 1, minWidth: 0, fontSize: 17, color: cc.ink, paddingVertical: 8 }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
          />
          {value ? (
            <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋文字" onPress={() => onChange("")} hitSlop={8} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: cc.hint, alignItems: "center", justifyContent: "center" }}>
              <Icon name="close" size={16} color={cc.bar} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** 下方導覽列：︿ ﹀、「第幾筆 / 共幾筆」、日曆。pos＝從最新算第幾筆（1 起算），0＝沒有結果。 */
export function FindBar({ pos, total, onOlder, onNewer, onDate, bottom = 0 }: { pos: number; total: number; onOlder: () => void; onNewer: () => void; /** 沒給＝日曆灰色不能按。 */ onDate?: () => void; bottom?: number }) {
  const cc = useChatColors();
  const canOlder = pos > 0 && pos < total;
  const canNewer = pos > 1;
  const arrow = (name: "chevron-up" | "chevron-down", on: boolean, label: string, fn: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={!on} onPress={fn} hitSlop={6} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} size={30} color={on ? cc.ink : cc.hint} />
    </Pressable>
  );
  return (
    <View style={{ paddingBottom: bottom, backgroundColor: cc.bar }}>
      <View style={{ height: 60, flexDirection: "row", alignItems: "center", paddingHorizontal: space.sm }}>
        {arrow("chevron-up", canOlder, "上一筆（更舊的）", onOlder)}
        {arrow("chevron-down", canNewer, "下一筆（更新的）", onNewer)}
        {total > 0 && pos > 0 ? <Text style={{ fontSize: 18, color: cc.ink, marginLeft: space.md }}>{pos} / {total}</Text> : null}
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="跳到某一天" disabled={!onDate} onPress={onDate} hitSlop={6} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center", opacity: onDate ? 1 : 0.4 }}>
          <Icon name="calendar-clear-outline" size={30} color={cc.ink} />
        </Pressable>
      </View>
    </View>
  );
}

/** 日曆：選一天，跳到那一天的第一則訊息。 */
export function DateJumpSheet({ onClose, onPick }: { onClose: () => void; onPick: (ymd: string) => void }) {
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const [d, setD] = useState(today);
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ gap: space.md, paddingBottom: space.md }}>
        <DateSelect label="跳到哪一天的訊息" value={d} onChange={setD} clearable={false} />
        <Button label="前往" onPress={() => (onClose(), onPick(d))} fullWidth />
      </View>
    </BottomSheet>
  );
}

const norm = (s: string) => s.toLowerCase();
/** 文字裡有沒有關鍵字（不分大小寫）。 */
export const hasWord = (text: string, q: string) => !!q.trim() && norm(text).includes(norm(q.trim()));

/** 關鍵字在文字裡出現幾次（不分大小寫；搜尋「第幾筆 / 共幾筆」以出現次數計，不是以訊息則數計，杜杜龍 2026-12-18）。 */
export function countWord(text: string, q: string): number {
  const k = norm(q.trim());
  if (!k) return 0;
  const low = norm(text);
  let n = 0;
  for (let at = low.indexOf(k); at >= 0; at = low.indexOf(k, at + k.length)) n++;
  return n;
}

/** 目前這一筆（橘色那一個）在網頁上的元素編號：︿﹀ 跳的時候直接把它捲到畫面正中間。 */
export const FIND_CUR_ID = "chat-find-cur";

/**
 * 把關鍵字標出來：bubble＝黃色底（聊天泡泡）；list＝綠色字（搜尋結果清單）。
 * cur＝這段文字裡第幾個（0 起算）是「目前這一筆」：橘色底，︿﹀ 跳的就是它。
 */
export function Hl({ text, q, mode = "bubble", cur }: { text: string; q: string; mode?: "bubble" | "list"; cur?: number }): ReactNode {
  const k = q.trim();
  if (!k) return text;
  const low = norm(text);
  const kl = norm(k);
  const out: ReactNode[] = [];
  let i = 0;
  let n = 0;
  for (let at = low.indexOf(kl); at >= 0; at = low.indexOf(kl, i)) {
    if (at > i) out.push(text.slice(i, at));
    const on = cur === n++;
    out.push(
      <Text key={at} nativeID={on ? FIND_CUR_ID : undefined} style={mode === "bubble" ? { backgroundColor: on ? "#FF9F1C" : "#FFF27A", color: "#111111" } : { color: CHAT_COLOR.green }}>
        {text.slice(at, at + k.length)}
      </Text>,
    );
    i = at + k.length;
  }
  if (i < text.length) out.push(text.slice(i));
  return out;
}

/**
 * 把「目前這一筆」精準捲到畫面正中間（網頁：直接找橘色那一個字；找不到或在手機 App 上，才用那一則的位置大略捲過去）。
 */
export function scrollToCur(fallback: () => void) {
  if (Platform.OS !== "web" || typeof document === "undefined") return fallback();
  // 畫面還沒換成新的那一筆以前，舊的橘色字還在：等到換成新的那一個才捲（最多等約半秒）。
  const stale = document.getElementById(FIND_CUR_ID);
  let tries = 8;
  const tick = () => {
    const el = document.getElementById(FIND_CUR_ID);
    if (el && (el !== stale || tries <= 0)) return el.scrollIntoView({ block: "center", behavior: "smooth" });
    if (tries-- > 0) return void setTimeout(tick, 60);
    fallback();
  };
  setTimeout(tick, 30);
}

/** 輸入停手 0.3 秒後才用（問伺服器用）。 */
export function useSettled(v: string, ms = 300): string {
  const [s, setS] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setS(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return s;
}

/**
 * 記每一則的位置、捲到某一則（放在畫面中間偏上）。
 * place(key) 給那一則最外層的 onLayout（必須是捲動區內容的直接子元素）。
 */
export function useRowScroll(scroller: { current: { scrollTo: (o: { y: number; animated?: boolean }) => void } | null }) {
  const ys = useRef(new Map<string | number, number>());
  const place = (key: string | number) => (e: LayoutChangeEvent) => void ys.current.set(key, e.nativeEvent.layout.y);
  /** o.top＝那一列離畫面頂端留多少（預設 160）；o.animated＝false 直接跳過去（剛進聊天室定位到未讀分隔列用）。 */
  const go = (key: string | number, tries = 6, o: { top?: number; animated?: boolean } = {}) => {
    const y = ys.current.get(key);
    if (y == null) {
      if (tries > 0) setTimeout(() => go(key, tries - 1, o), 80);
      return;
    }
    scroller.current?.scrollTo({ y: Math.max(0, y - (o.top ?? 160)), animated: o.animated ?? true });
  };
  return { place, go };
}

/** 安全區（給搜尋列、導覽列用）。 */
export const useInsets = () => useSafeAreaInsets();

/**
 * 已經整份讀進畫面的對話（AI助理的系統／留言／LINE）：直接在畫面上的內容裡找。
 * items 舊的在前；find＝null 表示沒有在搜尋。go＝捲到那一則（useRowScroll 的 go）。
 */
export function useLocalFind(items: { key: string | number; text: string; at: string }[], find: string | null, go: (key: string | number) => void, stick: { current: boolean }) {
  const k = useSettled(find ?? "").trim();
  // 一個「出現的地方」算一筆：同一則出現兩次就是兩筆（key＋這一則裡第幾個）。
  const hits: { key: string | number; n: number }[] = [];
  if (find != null && k) for (const i of items) for (let n = 0, c = countWord(i.text, k); n < c; n++) hits.push({ key: i.key, n });
  const sig = hits.map((h) => `${h.key}:${h.n}`).join(",");
  const [pos, setPos] = useState(0);
  const show = (h: { key: string | number }) => {
    stick.current = false;
    scrollToCur(() => go(h.key));
  };
  useEffect(() => {
    if (!hits.length) return setPos(0);
    setPos(1);
    show(hits[hits.length - 1]!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  const hop = (d: 1 | -1) => {
    const p = pos + d;
    if (p < 1 || p > hits.length) return;
    setPos(p);
    show(hits[hits.length - p]!);
  };
  const toDate = (ymd: string) => {
    const from = new Date(`${ymd}T00:00:00+08:00`).getTime();
    const it = items.find((i) => new Date(i.at).getTime() >= from) ?? items[items.length - 1];
    if (!it) return;
    stick.current = false;
    go(it.key);
  };
  /** 目前這一筆：哪一則、那一則裡第幾個（給 Hl 的 cur）。 */
  const cur = pos > 0 ? hits[hits.length - pos] ?? null : null;
  /** 某一則的某段文字要標第幾個：before＝同一則前面幾段文字已經有幾個（例如標題裡的）。 */
  const curIn = (key: string | number, before = 0) => (cur && cur.key === key ? cur.n - before : undefined);
  return { k: find == null ? "" : k, pos, total: hits.length, hop, toDate, curIn };
}
