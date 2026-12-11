import { personKey, splitTitles } from "@/lib/rotate";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { CourseSummary, PersonCard, Rank } from "@/api/client";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { SegmentTabs } from "@/ui/segment-tabs";
import { shortRank } from "@/features/rank-short";

/** 「未分類」的內部代碼（沒有任何分類的課程）。 */
export const NONE = "__none__";
/** 把課程的分類（用「、」分隔）拆成陣列。 */
export const courseCats = (x: { category: string }) => x.category.split("、").map((v) => v.trim()).filter(Boolean);
/** 課程清單裡的章節（堂）總數。 */
export const lessonsOf = (list: { lessonCount: number }[]) => list.reduce((n, x) => n + x.lessonCount, 0);
export const catLabel = (v: string) => (v === NONE ? "未分類" : v);
/** 一堂的分享者（第一位＋第二、三位）：姓名鍵（`personKey`）。 */
export const lessonSharerKeys = (l: { sharer?: string; extraSharers?: { name?: string }[] }) => [l.sharer, ...(l.extraSharers ?? []).map((e) => e.name)].map((x) => personKey(x)).filter(Boolean);
/** 獎銜與職稱共用同一個篩選值陣列：職稱前面加這個記號。 */
export const TITLE_PICK = "職稱:";
/** 拆開篩選值：獎銜（多個＝任一個）、職稱（多個＝全部都要有）。杜杜龍 2026-12-11 改成可複選。 */
export function splitPicks(picks: string[]): { ranks: string[]; titles: string[] } {
  return { ranks: picks.filter((p) => !p.startsWith(TITLE_PICK)), titles: picks.filter((p) => p.startsWith(TITLE_PICK)).map((p) => p.slice(TITLE_PICK.length)) };
}
/** 一個人（或教材上記的一位上台者）符不符合：獎銜是選的其中一個（沒選獎銜＝不限），而且選的職稱全部都有。 */
export function infoPickMatch(x: { rankName?: string; title?: string }, picks: string[]): boolean {
  if (!picks.length) return false;
  const { ranks, titles } = splitPicks(picks);
  if (ranks.length && !ranks.includes(x.rankName ?? "")) return false;
  if (!titles.length) return true;
  const mine = splitTitles(x.title);
  return titles.every((t) => mine.includes(t));
}
/**
 * 篩選「獎銜／職稱」＝以**這個人目前的獎銜、職稱**為準（杜杜龍 2026-12-11）：回傳符合的人（姓名鍵）。
 * 來源是人物頁的名單 `/people/list`（已綁定會員用會員中心現況），所以面板數字、人物頁永遠一致。
 */
export function pickedPeople(people: { name: string; rankName?: string; title?: string }[] | undefined, picks: string[]): Set<string> {
  const out = new Set<string>();
  for (const p of people ?? []) if (infoPickMatch(p, picks)) out.add(personKey(p.name));
  return out;
}
/** 列表頁判斷用的一堂教材（只看上台者與教材上記的獎銜、職稱）。 */
export type PickLesson = { sharer?: string; sharerRankName?: string; sharerTitle?: string; extraSharers?: { name?: string; rankName?: string; title?: string }[] };
/**
 * 這一堂教材上**當時記的**獎銜／職稱符不符合（杜杜龍 2026-12-11：列表頁放寬，舊獎銜的教材也找得到）：任一位上台者符合就算。
 * 例：李宜錚現在是參鑽石，「共情力」那堂記的是雙鑽石 → 選「雙鑽石」列表頁會列出「共情力」（人物頁與人數仍只看現在）。
 */
export function lessonPickMatch(l: PickLesson, picks: string[]): boolean {
  return [{ rankName: l.sharerRankName, title: l.sharerTitle }, ...(l.extraSharers ?? [])].some((x) => infoPickMatch(x, picks));
}

/** 課程是否同時符合所選的每一個分類（多個＝交集）；沒選＝全部符合；「未分類」只能單獨選。 */
export function matchesCats(x: { category: string }, sel: string[]): boolean {
  if (!sel.length) return true;
  if (sel[0] === NONE) return !courseCats(x).length;
  const mine = courseCats(x);
  return sel.every((s) => mine.includes(s));
}

const COLS = 3;
/** 膠囊文字（杜杜龍 2026-12-07，手機／平板／電腦一致）：一列固定三個、所有膠囊同一個尺寸；字太長自動換行、縮小行高，最多兩行（不改膠囊大小）。 */
const CHIP_TEXT = { flexShrink: 1, textAlign: "center" as const, fontSize: 14, lineHeight: 16 };
const GAP = space.sm;

/**
 * 分類篩選（逐步縮小）：點分類框從下方彈出。已選的分類深綠；沒選的分類後面的數字＝「再加上它之後剩幾堂」，
 * 加上去會變成 0 堂的分類灰色虛線、不能點；不勾＝不篩選；勾兩個以上＝同時有這些分類。
 * 沒有確認鈕：點選即時套用；點空白處、或在面板上上滑／下滑＝確定並關閉。
 * 版面：一列固定三個、每個標籤固定大小（勾選前後尺寸、位置完全不變）。
 * **分類和品牌分開、同一層級、只能二選一（杜杜龍 2026-12-07）**：面板最上方「分類｜品牌」切換標籤（共用 `SegmentTabs`），一次只列一種，
 * 品牌不會再被擠到最下面；選了品牌就清掉分類、選了分類就清掉品牌；重新打開時停在目前使用中的那一頁。
 * **獎銜、職稱可複選（杜杜龍 2026-12-11，取代下面的「單選」）**：獎銜多個＝任一個、職稱多個＝全部都有，兩頁可一起用；數字＝加上它之後的人數，即時變化；品牌仍單選。
 * **第三頁「獎銜」（杜杜龍 2026-12-08）**：看每一堂的分享者獎銜（含第二、三位分享者），單選；分類、品牌、獎銜三選一。
 * 只列出至少有 1 堂的獎銜，順序＝獎銜階梯由高到低；數字＝該獎銜的堂數。
 * **第四頁「職稱」（杜杜龍 2026-12-08，放在最右邊）**：做法同獎銜（看每一堂分享者的職稱，含第二、三位），單選；四選一。
 * 順序＝堂數多到少；和獎銜共用同一個篩選值（職稱加 `TITLE_PICK` 記號）。
 * **標籤順序（杜杜龍 2026-12-11 品牌與獎銜交換）**：分類｜獎銜｜品牌｜職稱。
 */
export function CategorySheet({ courses, names, picked, brands, brand, onBrand, people, lessons, rank, onRank, onApply, onClose }: { /** 列表頁的教材（補上「只出現在教材上的舊獎銜、職稱」標籤，人數 0）。 */ lessons?: PickLesson[]; courses: CourseSummary[]; names: string[]; picked: string[]; brands: { id: string; name: string }[]; brand: string | null; onBrand: (id: string | null) => void; /** 人物名單（算每個獎銜、職稱有幾位；來源＝`/people/list`）。 */ people?: PersonCard[]; /** 獎銜／職稱篩選值（可複選，杜杜龍 2026-12-11）。 */ rank: string[]; onRank: (picks: string[]) => void; onApply: (sel: string[]) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [sel, setSel] = useState<string[]>(picked);
  const [w, setW] = useState(0);
  const [brandPick, setBrandPick] = useState<string | null>(brand);
  const [picks, setPicks] = useState<string[]>(rank);
  const [tab, setTab] = useState<"cat" | "brand" | "rank" | "title">(rank.some((p) => p.startsWith(TITLE_PICK)) ? "title" : rank.length ? "rank" : brand && !picked.length ? "brand" : "cat");
  const ladder = useApi<Rank[]>("/ranks");
  // 獎銜／職稱的數字＝有這個獎銜／職稱的**人數**，以「這個人目前的獎銜、職稱」為準（人物頁 `/people/list` 同一份名單；杜杜龍 2026-12-11）。
  // 不再看教材上那一堂當年標的獎銜，所以數字一定等於選了之後人物頁列出的人數。
  const rankRows = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of people ?? []) if (p.rankName) n.set(p.rankName, (n.get(p.rankName) ?? 0) + 1);
    // 只出現在教材上的舊獎銜（現在沒有人是這個獎銜）：也列出來、人數 0，選了列表頁找得到那些教材（杜杜龍 2026-12-11）。
    for (const l of lessons ?? []) for (const x of [l.sharerRankName, ...(l.extraSharers ?? []).map((e) => e.rankName)]) if (x && !n.has(x)) n.set(x, 0);
    const order = new Map((ladder.data ?? []).map((r) => [r.name, r.order]));
    return [...n.entries()].sort((a, b) => (order.get(b[0]) ?? -1) - (order.get(a[0]) ?? -1) || b[1] - a[1]).map(([name, count]) => ({ name, count }));
  }, [people, lessons, ladder.data]);
  const titleRows = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of people ?? []) for (const t of splitTitles(p.title)) n.set(t, (n.get(t) ?? 0) + 1);
    for (const l of lessons ?? []) for (const x of [l.sharerTitle, ...(l.extraSharers ?? []).map((e) => e.title)]) for (const t of splitTitles(x)) if (!n.has(t)) n.set(t, 0);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant")).map(([name, count]) => ({ name, count }));
  }, [people, lessons]);
  // 數字＝符合的課程裡的章節（堂）總數，不是課程數。
  const count = (s: string[]) => courses.filter((x) => matchesCats(x, s)).reduce((n, x) => n + x.lessonCount, 0);
  const total = count(sel);
  const hasCourses = (s: string[]) => courses.some((x) => matchesCats(x, s));
  // 沒有確認鈕：每點一下就立刻套用到後面的清單；點面板外面的灰色區域關閉。
  const change = (next: string[]) => {
    setSel(next);
    if (next.length) (setBrandPick(null), setPicks([])); // 選了分類＝清掉品牌、獎銜（三選一；清除由 onApply 那邊一起處理）
    onApply(next);
  };
  const brandLessons = (id: string) => courses.filter((x) => (x.brandIds ?? []).includes(id) || x.brandId === id).reduce((n, x) => n + x.lessonCount, 0);
  const toggle = (name: string) => change(sel.includes(name) ? sel.filter((v) => v !== name) : name === NONE ? [NONE] : [...sel, name]);
  const brandName = brands.find((b) => b.id === brandPick)?.name;
  // 獎銜、職稱可複選（杜杜龍 2026-12-11，做法參考分類）：獎銜多個＝任一個（一個人只有一個獎銜）、職稱多個＝全部都要有；兩頁可以一起用。
  // 每個標籤的數字＝「加上它之後」符合的人數（目前的獎銜、職稱）；加上去人數 0、教材上也沒記的＝灰色虛線不能點。
  const { ranks: rankPicks, titles: titlePicks } = splitPicks(picks);
  const titleKeys = titlePicks.map((t) => `${TITLE_PICK}${t}`);
  const peopleOf = (p: string[]) => pickedPeople(people, p).size;
  const lessonHas = (p: string[]) => (lessons ?? []).some((l) => lessonPickMatch(l, p));
  const pickTotal = peopleOf(picks);
  const togglePick = (key: string) => {
    const next = picks.includes(key) ? picks.filter((v) => v !== key) : [...picks, key];
    setPicks(next);
    if (next.length) (setSel([]), setBrandPick(null)); // 選了獎銜／職稱＝清掉分類、品牌
    onRank(next);
  };
  const pickLabel = picks.length ? `已選：${[...rankPicks.map(shortRank), ...titlePicks].join("＋")}（${pickTotal} 位）` : "";
  const title = tab === "title" ? pickLabel || "選擇職稱" : tab === "rank" ? pickLabel || "選擇獎銜" : tab === "brand" ? (brandPick ? `已選品牌：${brandName ?? ""}（${brandLessons(brandPick)} 堂）` : "選擇品牌") : sel.length ? `已選：${sel.map(catLabel).join("＋")}（${total} 堂）` : "選擇分類";
  const cell = w ? Math.floor((w - GAP * (COLS - 1)) / COLS) : 0;
  return (
    <BottomSheet onClose={onClose} swipeUpClose>
      <AppText variant="headline" numberOfLines={2}>
        {title}
      </AppText>
      {(tab === "rank" || tab === "title") && picks.length ? (
        <AppText variant="caption" style={{ color: c.textMuted }}>
          獎銜選多個＝任一個；職稱選多個＝全部都有。人數＝目前符合的人；列表另含教材上當時記的獎銜、職稱。
        </AppText>
      ) : null}
      <SegmentTabs
        options={[
          { key: "cat", label: "分類" },
          { key: "rank", label: "獎銜" },
          ...(brands.length ? [{ key: "brand" as const, label: "品牌" }] : []),
          { key: "title", label: "職稱" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {/* 寬度量「捲動區裡面」：電腦版有捲軸時，外框寬度會多算捲軸那一條，一列三個會掉成兩個（杜杜龍 2026-12-07）。 */}
      <ScrollView style={{ maxHeight: 360 }}>
        <View style={styles.wrap} onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
        {cell && tab === "cat"
          ? names.map((name) => {
              const on = sel.includes(name);
              const left = on ? count(sel) : name === NONE ? (sel.length ? 0 : count([NONE])) : sel[0] === NONE ? 0 : count([...sel, name]);
              const dead = !on && !(name === NONE ? (sel.length ? false : hasCourses([NONE])) : sel[0] === NONE ? false : hasCourses([...sel, name]));
              return (
                <Pressable
                  key={name}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: dead }}
                  accessibilityLabel={`${catLabel(name)}，${left} 堂`}
                  disabled={dead}
                  onPress={() => toggle(name)}
                  style={[styles.chip, { width: cell, backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border, borderStyle: dead ? "dashed" : "solid" }]}
                >
                  <AppText variant="callout" numberOfLines={2} style={{ ...CHIP_TEXT, fontWeight: "600", color: on ? c.textOnAccent : dead ? c.textMuted : c.text, opacity: dead ? 0.35 : 1 }}>
                    {catLabel(name)}
                  </AppText>
                  <AppText variant="caption" style={{ color: on ? c.textOnAccent : c.textMuted, opacity: dead ? 0.35 : 1 }}>
                    {left}
                  </AppText>
                </Pressable>
              );
            })
          : null}
        {brands.length && tab === "brand" ? (
          <View style={{ width: "100%" }}>
            <View style={styles.wrap}>
              {brands.map((b) => {
                const on = brandPick === b.id;
                const left = brandLessons(b.id);
                const dead = !on && !left;
                return (
                  <Pressable
                    key={b.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: dead }}
                    accessibilityLabel={`品牌 ${b.name}，${left} 堂`}
                    disabled={dead}
                    onPress={() => {
                      const next = on ? null : b.id;
                      setBrandPick(next);
                      if (next) (setSel([]), setPicks([])); // 選了品牌＝清掉分類、獎銜、職稱
                      onBrand(next);
                    }}
                    style={[styles.chip, { width: cell || undefined, backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border, borderStyle: dead ? "dashed" : "solid" }]}
                  >
                    <AppText variant="callout" numberOfLines={2} style={{ ...CHIP_TEXT, fontWeight: "600", color: on ? c.textOnAccent : dead ? c.textMuted : c.text, opacity: dead ? 0.35 : 1 }}>
                      {b.name}
                    </AppText>
                    <AppText variant="caption" style={{ color: on ? c.textOnAccent : c.textMuted, opacity: dead ? 0.35 : 1 }}>
                      {left}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        {cell && tab === "rank" ? (
          !people ? (
            <AppText variant="callout" tone="muted">讀取中…</AppText>
          ) : !rankRows.length ? (
            <AppText variant="callout" tone="muted">目前沒有標了獎銜的分享者</AppText>
          ) : (
            rankRows.map((r) => {
              const on = rankPicks.includes(r.name);
              const left = peopleOf([r.name, ...titleKeys]);
              const dead = !on && !left && !lessonHas([r.name, ...titleKeys]);
              return (
                <Pressable
                  key={r.name}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: dead }}
                  accessibilityLabel={`獎銜 ${r.name}，${left} 位`}
                  disabled={dead}
                  onPress={() => togglePick(r.name)}
                  style={[styles.chip, { width: cell, backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border, borderStyle: dead ? "dashed" : "solid" }]}
                >
                  <AppText variant="callout" numberOfLines={2} style={{ ...CHIP_TEXT, fontWeight: "600", color: on ? c.textOnAccent : dead ? c.textMuted : c.text, opacity: dead ? 0.35 : 1 }}>
                    {shortRank(r.name)}
                  </AppText>
                  <AppText variant="caption" style={{ color: on ? c.textOnAccent : c.textMuted, opacity: dead ? 0.35 : 1 }}>
                    {left}
                  </AppText>
                </Pressable>
              );
            })
          )
        ) : null}
        {cell && tab === "title" ? (
          !people ? (
            <AppText variant="callout" tone="muted">讀取中…</AppText>
          ) : !titleRows.length ? (
            <AppText variant="callout" tone="muted">目前沒有標了職稱的分享者</AppText>
          ) : (
            titleRows.map((r) => {
              const key = `${TITLE_PICK}${r.name}`;
              const on = picks.includes(key);
              const withIt = on ? picks : [...picks, key];
              const left = peopleOf(withIt);
              const dead = !on && !left && !lessonHas(withIt);
              return (
                <Pressable
                  key={r.name}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: dead }}
                  accessibilityLabel={`職稱 ${r.name}，${left} 位`}
                  disabled={dead}
                  onPress={() => togglePick(key)}
                  style={[styles.chip, { width: cell, backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border, borderStyle: dead ? "dashed" : "solid" }]}
                >
                  <AppText variant="callout" numberOfLines={2} style={{ ...CHIP_TEXT, fontWeight: "600", color: on ? c.textOnAccent : dead ? c.textMuted : c.text, opacity: dead ? 0.35 : 1 }}>
                    {r.name}
                  </AppText>
                  <AppText variant="caption" style={{ color: on ? c.textOnAccent : c.textMuted, opacity: dead ? 0.35 : 1 }}>
                    {left}
                  </AppText>
                </Pressable>
              );
            })
          )
        ) : null}
        </View>
      </ScrollView>
      {/* 所有上拉選單一致：底部固定「關閉」鈕（在捲動區外面，不會因為捲動而消失；選擇已即時套用）。 */}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/**
 * 分類篩選框（放在上方工具列）：沒篩選＝白底「分類 ⌄」；篩選中＝深綠實心白字「N堂」＋圓形 ✕（一鍵清除）。
 */
export function CategoryFilterBox({ picked, total, onOpen, onClear }: { picked: string[]; /** 符合的數量（堂）。 */ total: number; onOpen: () => void; onClear: () => void }) {
  const { c } = useTheme();
  if (!picked.length)
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="分類篩選" onPress={onOpen} style={[styles.box, { backgroundColor: c.surface, borderColor: c.border }]}>
        <AppText variant="body" numberOfLines={1} style={{ flex: 1, color: c.textMuted }}>
          分類
        </AppText>
        <Ionicons name="chevron-down" size={18} color={c.textMuted} />
      </Pressable>
    );
  return (
    <View style={[styles.box, { backgroundColor: c.accent, borderColor: c.accent }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`分類篩選中：${picked.map(catLabel).join("、")}，點一下更改`} onPress={onOpen} style={styles.main}>
        <AppText variant="body" numberOfLines={1} style={{ color: c.textOnAccent, fontWeight: "700" }}>
          {total}堂
        </AppText>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="清除分類篩選" onPress={onClear} hitSlop={8} style={styles.clear}>
        <Ionicons name="close" size={16} color={c.textOnAccent} />
      </Pressable>
    </View>
  );
}

/**
 * 手機直式的分類鈕（杜杜龍 2026-12-06）：只有一顆圖示（標籤圖），按下才跳出分類上拉選單；有選分類時變綠色、右上角有 ✕ 可清除。
 */
export function CategoryIconButton({ picked, onOpen, onClear }: { picked: string[]; onOpen: () => void; onClear: () => void }) {
  const { c } = useTheme();
  const on = picked.length > 0;
  return (
    <View style={{ width: minTouch, height: minTouch }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={on ? `分類篩選中：${picked.map(catLabel).join("、")}，點一下更改` : "分類篩選"}
        onPress={onOpen}
        style={{ width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: radius.md, backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border }}
      >
        <Ionicons name="pricetags-outline" size={22} color={on ? c.textOnAccent : c.text} />
      </Pressable>
      {on ? (
        <Pressable accessibilityRole="button" accessibilityLabel="清除分類篩選" onPress={onClear} hitSlop={6} style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: c.text, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="close" size={14} color={c.surface} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: GAP, paddingVertical: space.xs },
  chip: { height: minTouch, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1.5 },
  box: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.sm, flexDirection: "row", alignItems: "center", gap: space.xs },
  main: { flex: 1, minHeight: minTouch - 2, justifyContent: "center", paddingLeft: space.xs },
  clear: { width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.28)", alignItems: "center", justifyContent: "center" },
});
