import { Children, createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { usePermPoint } from "@/lib/perm-point";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText } from "./text";
import { CollapseToggle } from "./collapse-toggle";
import { Icon } from "./icon";

const SettingsCtx = createContext(false);

/**
 * 區塊順序（杜杜龍 2026-12-11：超級管理員可以在任何編輯面板上下移動區塊，全站統一）。
 * 全站一份「區塊標題」先後清單（伺服器 `GET /block-order`），由 App 在最外層用 `BlockOrderProvider` 提供；
 * 沒提供（例如繳作業系統）＝不排序、不顯示調整鈕。同名區塊（例如各面板的「封面」「影音來源」）共用同一個先後。
 */
export type BlockOrderApi = { order: string[]; canEdit: boolean; save: (order: string[]) => void };
const BlockOrderCtx = createContext<BlockOrderApi | null>(null);
export function BlockOrderProvider({ value, children }: { value: BlockOrderApi | null; children?: ReactNode }) {
  return <BlockOrderCtx.Provider value={value}>{children}</BlockOrderCtx.Provider>;
}
/** 區塊標題 → 排序用的名字：去掉結尾括號裡會變的字（例如「上台者（3 位）」→「上台者」）。 */
export const blockKey = (title: string) => title.replace(/（[^（）]*）$/, "").trim();

/**
 * 面板標題列的「排序鈕」（杜杜龍 2026-12-11：鈕要和標題同一列）：EditSheet 提供這個插槽，面板裡所有 SettingsBlocks（含元件裡的小群組）共用同一個「排序中」開關，
 * 只要有任何一組可排序，標題列右邊就出現一顆「調整順序」鈕；沒提供插槽（不在 EditSheet 裡）就由 SettingsBlocks 自己把鈕畫在區塊上方。
 */
export type ReorderHost = { reorder: boolean; setCan: (id: string, can: boolean) => void };
export const ReorderHostCtx = createContext<ReorderHost | null>(null);
export function ReorderButton({ reorder, onPress, inline }: { reorder: boolean; onPress: () => void; inline?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: reorder }} accessibilityLabel={reorder ? "完成調整區塊順序" : "調整區塊順序（超級管理員）"} onPress={onPress} style={({ pressed }) => [styles.reorderBtn, inline && { alignSelf: "flex-end" }, { borderColor: c.accent, backgroundColor: reorder ? c.accent : c.surface }, pressed && { opacity: 0.8 }]}>
      <Icon name={reorder ? "checkmark" : "swap-vertical"} size={18} color={reorder ? c.textOnAccent : c.accentText} />
      <AppText variant="callout" style={{ color: reorder ? c.textOnAccent : c.accentText, fontWeight: "800" }}>
        {reorder ? "完成排序" : "調整順序"}
      </AppText>
    </Pressable>
  );
}

/** 每個 SettingsBlocks 直接子項目＝一格（slot）；格子裡第一個 FormBlock 的標題就是這一格的名字，用來排序。 */
type SlotApi = { register: (title: string) => () => void; primary: string | null; reorder: boolean; move: (title: string, dir: -1 | 1) => void; edge: (title: string) => { first: boolean; last: boolean } };
const SlotCtx = createContext<SlotApi | null>(null);
/** FormBlock 裡面的 FormBlock 不參與排序（跟著外層一起移動）。 */
const NestedCtx = createContext(false);

function Slot({ id, onTitle, api, children }: { id: string; onTitle: (id: string, t: string | null) => void; api: Omit<SlotApi, "register" | "primary"> & { titleOf: (id: string) => string | null }; children: ReactNode }) {
  const list = useRef<string[]>([]);
  const register = useCallback(
    (t: string) => {
      list.current = [...list.current, t];
      onTitle(id, list.current[0] ?? null);
      return () => {
        const i = list.current.indexOf(t);
        if (i >= 0) list.current = list.current.filter((_, j) => j !== i);
        onTitle(id, list.current[0] ?? null);
      };
    },
    [id, onTitle],
  );
  const value = useMemo<SlotApi>(() => ({ register, primary: api.titleOf(id), reorder: api.reorder, move: api.move, edge: api.edge }), [register, api, id]);
  return <SlotCtx.Provider value={value}>{children}</SlotCtx.Provider>;
}

/**
 * 【設定面板的區塊：全站唯一模組】（杜杜龍 2026-12-09：所有設定功能的區塊都要「標題＋收起／展開」，預設收起，比照課程卡基本資料的編輯模式）
 * 把設定面板的內容包在 `SettingsBlocks` 裡，裡面的每個 `FormBlock` 都自動變成「預設收起、標題右邊有展開／收起鈕」；
 * 個別區塊要一直展開，寫 `collapsible={false}`。新增任何設定面板一律用它，不要自己做收合。
 * `EditSheet`（所有編輯上拉面板）已經自動包好，面板裡直接放 `FormBlock` 就好。
 * 區塊順序（杜杜龍 2026-12-11）：超級管理員看得到上方「調整區塊順序」，按了每個區塊標題右邊變成上移／下移鈕；
 * 只排有標題的區塊，其他內容（本卡特殊規則、說明文字…）留在原位。一個元件裡有好幾個區塊時，在元件裡面再包一層 SettingsBlocks，讓它們彼此排序。
 */
export function SettingsBlocks({ children }: { children?: ReactNode }) {
  const { c } = useTheme();
  const bo = useContext(BlockOrderCtx);
  const [titles, setTitles] = useState<Record<string, string | null>>({});
  const host = useContext(ReorderHostCtx);
  const [ownReorder, setOwnReorder] = useState(false);
  const reorder = host ? host.reorder : ownReorder;
  const id = useRef(`sb${Math.random().toString(36).slice(2)}`).current;
  const onTitle = useCallback((id: string, t: string | null) => setTitles((m) => (m[id] === t ? m : { ...m, [id]: t })), []);
  const items = Children.toArray(children).map((el, i) => ({ id: isValidElement(el) && el.key != null ? String(el.key) : `i${i}`, el }));
  const order = bo?.order ?? [];
  const rank = (id: string) => {
    const t = titles[id];
    return t ? order.indexOf(blockKey(t)) : -1;
  };
  // 有在全站清單裡的區塊依清單先後放進它們原本佔的位置；不在清單裡的、沒有標題的留在原位。
  const known = items.filter((x) => rank(x.id) >= 0);
  const sorted = [...known].sort((a, b) => rank(a.id) - rank(b.id));
  let k = 0;
  const shown = items.map((x) => (rank(x.id) >= 0 ? sorted[k++]! : x));
  const titled = shown.filter((x) => titles[x.id]);
  const keys = titled.map((x) => blockKey(titles[x.id]!));
  const move = useCallback(
    (title: string, dir: -1 | 1) => {
      if (!bo) return;
      const at = keys.indexOf(blockKey(title));
      const to = at + dir;
      if (at < 0 || to < 0 || to >= keys.length) return;
      const next = [...keys];
      [next[at], next[to]] = [next[to]!, next[at]!];
      // 寫回全站清單：這個面板的區塊整組放在它們原本最前面那個的位置（沒有就放最後）。
      const pos = Math.min(...keys.map((x) => bo.order.indexOf(x)).filter((i) => i >= 0), bo.order.length);
      const rest = bo.order.filter((x) => !keys.includes(x));
      const before = bo.order.slice(0, pos).filter((x) => !keys.includes(x)).length;
      bo.save([...rest.slice(0, before), ...next, ...rest.slice(before)]);
    },
    [bo, keys.join("\u0000")], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const edge = useCallback((title: string) => {
    const i = keys.indexOf(blockKey(title));
    return { first: i <= 0, last: i === keys.length - 1 };
  }, [keys.join("\u0000")]); // eslint-disable-line react-hooks/exhaustive-deps
  const titleOf = useCallback((id: string) => titles[id] ?? null, [titles]);
  const api = useMemo(() => ({ reorder, move, edge, titleOf }), [reorder, move, edge, titleOf]);
  const canEdit = !!bo?.canEdit && titled.length >= 2;
  const setCan = host?.setCan;
  useEffect(() => {
    if (!setCan) return;
    setCan(id, canEdit);
    return () => setCan(id, false);
  }, [setCan, id, canEdit]);
  return (
    <SettingsCtx.Provider value>
      {canEdit && !host ? <ReorderButton reorder={ownReorder} inline onPress={() => setOwnReorder((v) => !v)} /> : null}
      <NestedCtx.Provider value={false}>
        {shown.map((x) => (
          <Slot key={x.id} id={x.id} onTitle={onTitle} api={api}>
            {x.el}
          </Slot>
        ))}
      </NestedCtx.Provider>
    </SettingsCtx.Provider>
  );
}

/**
 * 表單區塊（杜杜龍 2026-11-18：所有區塊的標題要明顯區隔）：淡綠標題列（左邊一條深綠粗線）＋框起來的內容。
 * 編輯面板裡「分類、品牌、系列、建立單位…」每一組都用它，標題一眼可辨。
 */
export function FormBlock({ title, hint, children, collapsible: given, defaultOpen }: { title: string; hint?: string; children: ReactNode; /** 有傳＝預設收起，標題右側有展開／收起鈕（杜杜龍 2026-11-19）。沒傳＝看外層有沒有包 `SettingsBlocks`。 */ collapsible?: boolean; /** 可收起的區塊一開始就展開（例如新增教材時的「外部連結」；杜杜龍 2026-12-10）。 */ defaultOpen?: boolean }) {
  const { c } = useTheme();
  const inSettings = useContext(SettingsCtx);
  const collapsible = given ?? inSettings;
  const [open, setOpen] = useState(!collapsible || !!defaultOpen);
  // 功能權限模組（lib/perm-point.tsx）：設定功能頁裡的子標題區塊可以分配誰看得到。
  const perm = usePermPoint("block", title);
  // 區塊順序（杜杜龍 2026-12-11）：登記到所在的格子；格子的第一個區塊在「調整區塊順序」時顯示上移／下移。
  const slot = useContext(SlotCtx);
  const nested = useContext(NestedCtx);
  const reg = slot?.register;
  useEffect(() => (reg && !nested && !perm.hidden ? reg(title) : undefined), [reg, nested, perm.hidden, title]);
  if (perm.hidden) return null;
  const mover = slot && !nested && slot.reorder && slot.primary === title ? slot.edge(title) : null;
  return (
    <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
      {perm.marker ? <View style={{ padding: space.xs }}>{perm.marker}</View> : null}
      <View style={[styles.head, { backgroundColor: c.accentSoft }]}>
        <View style={[styles.bar, { backgroundColor: c.accent }]} />
        <AppText variant="headline" accessibilityRole="header" style={{ color: c.accentText, fontWeight: "800", flex: 1 }}>
          {title}
        </AppText>
        {mover ? (
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([-1, 1] as const).map((d) => {
              const off = d < 0 ? mover.first : mover.last;
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityLabel={`${title}${d < 0 ? "上移" : "下移"}`} accessibilityState={{ disabled: off }} disabled={off} onPress={() => slot!.move(title, d)} hitSlop={4} style={({ pressed }) => [styles.moveBtn, { backgroundColor: c.accent, opacity: off ? 0.3 : pressed ? 0.8 : 1 }]}>
                  <Icon name={d < 0 ? "arrow-up" : "arrow-down"} size={20} color={c.textOnAccent} />
                </Pressable>
              );
            })}
          </View>
        ) : collapsible ? (
          <CollapseToggle open={open} onPress={() => setOpen((v) => !v)} label={title} />
        ) : null}
      </View>
      {open && !mover ? <View style={styles.body}>
        {hint ? (
          <AppText variant="caption" tone="muted">
            {hint}
          </AppText>
        ) : null}
        <NestedCtx.Provider value>{children}</NestedCtx.Provider>
      </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingRight: space.md, minHeight: 40 },
  bar: { width: 6, alignSelf: "stretch" },
  body: { padding: space.md, gap: space.sm },
  moveBtn: { width: 44, height: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  reorderBtn: { alignSelf: "flex-end", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1.5 },
});
