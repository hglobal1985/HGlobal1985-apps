/**
 * 會員清單的「多選」：會員、人名簿、我負責的會員共用。
 *   const pick = usePick({ where, items, total, can });
 *   <AdminScreen top={pick.top} footer={pick.footer}>… {pick.start} … <PickRow pick={pick} id name>一列</PickRow> … {pick.sheet}
 * 選了幾位、「全選這次篩選出來的」、「取消」固定在最上面；「批次修改」固定在最下面，單手就按得到。
 * 換篩選、換搜尋，已經選的都留著；按返回就離開多選。
 */
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useLayer } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, CheckBox, flashText, Icon, lazyPart, Press, Text } from "@kit/ui";
import type { BulkPick } from "@shared/bulk.ts";

const Sheet = lazyPart(() => import("./sheet.tsx"));
const NOBODY: ReadonlySet<string> = new Set();
export type Pick = ReturnType<typeof usePick>;

export function usePick({ where, from, items, total, can }: { /** 現在的篩選（和清單送的一樣）。 */ where: object; from?: "assist"; items: readonly { id: string }[]; /** 這次篩選出來幾位。 */ total: number | null; /** 能不能改：不能改的職務沒有這顆按鈕。 */ can: boolean }) {
  const { big } = useTheme();
  const [picking, setPicking] = useState(false);
  const [on, setOn] = useState(NOBODY);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ids = useMemo(() => [...on], [on]);
  const stop = useCallback(() => {
    setPicking(false);
    setOn(NOBODY);
  }, []);
  useLayer(picking, (then) => {
    stop();
    then?.();
  });
  const flip = (id: string) => {
    const next = new Set(on);
    if (!next.delete(id)) next.add(id);
    setOn(next);
  };
  const all = async () => {
    setBusy(true);
    try {
      const r = await api<BulkPick>("POST", "/id/people/bulk/pick", { where, ...(from ? { from } : {}) });
      setOn(new Set([...on, ...r.ids]));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  const seen = items.reduce((n, p) => n + (on.has(p.id) ? 1 : 0), 0);
  const bar = picking ? <Top n={on.size} away={on.size - seen} total={total} full={!!total && seen >= total} busy={busy} onAll={() => void all()} onNone={() => setOn(NOBODY)} onStop={stop} /> : null;
  return {
    picking,
    has: (id: string) => on.has(id),
    flip,
    // 字放很大時不固定在上面（會把清單擠到看不見），跟著清單捲；選了幾位最下面那顆按鈕也有寫
    start: bar ? (big ? bar : null) : can && total ? <Start onPress={() => setPicking(true)} /> : null,
    top: big ? null : bar,
    footer: picking ? <Button fullWidth icon="ph-pencil-simple-bold" label={on.size ? `批次修改 ${on.size} 位` : "先勾選要改的人"} disabled={!on.size} onPress={() => setOpen(true)} /> : undefined,
    sheet: open ? <Sheet ids={ids} help={from === "assist"} onDone={stop} onClose={() => setOpen(false)} /> : null,
  };
}
function Start({ onPress }: { onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press onPress={onPress} style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: sp(6), minHeight: sz(44), paddingHorizontal: sp(14), borderRadius: 999, backgroundColor: c.accentSoft }}>
      <Icon name="ph-list-checks-bold" size={20} color={c.accentText} />
      <Text variant="callout" bold tone="accent">
        多選，批次修改
      </Text>
    </Press>
  );
}
function Top({ n, away, total, full, busy, onAll, onNone, onStop }: { n: number; away: number; total: number | null; full: boolean; busy: boolean; onAll: () => void; onNone: () => void; onStop: () => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(8) }}>
      <View style={{ flexGrow: 1, flexShrink: 1 }} role="status">
        <Text variant="headline">選了 {n} 位</Text>
        {away > 0 ? (
          <Text variant="caption" tone="muted">
            其中 {away} 位不在這次的篩選裡
          </Text>
        ) : null}
      </View>
      <Button size="small" variant="cancel" label="取消" onPress={onStop} />
      {full ? <Button size="small" variant="secondary" label="全部不選" onPress={onNone} /> : <Button size="small" variant="secondary" loading={busy} disabled={!total} label={total ? `全選篩選出來的 ${total} 位` : "沒有可以選的"} onPress={onAll} />}
    </View>
  );
}

/** 一列：平常照原本的樣子；多選時左邊出現勾選，按整列都算。children 給函式，多選時那一列自己不能再是連結。 */
export function PickRow({ pick, id, name, children }: { pick: Pick; id: string; name: string; children: (still: boolean) => ReactNode }) {
  const { c, sp } = useTheme();
  if (!pick.picking) return children(false);
  const on = pick.has(id);
  return (
    <Press role="checkbox" label={`勾選${name}`} aria-checked={on} squeeze="none" onPress={() => pick.flip(id)} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingLeft: sp(6), borderRadius: 14, backgroundColor: on ? c.accentSoft : undefined }}>
      <CheckBox on={on} />
      <View style={{ flex: 1, minWidth: 0 }}>{children(true)}</View>
    </Press>
  );
}
