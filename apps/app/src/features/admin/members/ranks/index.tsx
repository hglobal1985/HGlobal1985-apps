/** 獎銜和獎章：獎銜的名字和高低、每一套樣式的獎章圖。會員在「設定 › 獎章樣式」挑自己要看哪一套。 */
import { useState } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Chips, EditSheet, ErrorView, Field, flashText, ListRow, Pill, RankBadge, SkeletonRows, SwitchRow, Text, undoBar } from "@kit/ui";
import type { RankView, Saved } from "@shared/id-api.ts";
import { type Badge, isSuper } from "@shared/member.ts";
import { AdminScreen } from "../../screen.tsx";
import { freshId, idGet } from "../data.ts";
import { Two } from "../two.tsx";
import { RankSheet } from "./rank-sheet.tsx";
import { WholeSet } from "./whole-set.tsx";

export type SetView = { id: string; name: string; main: boolean; display: number };
export type Ranks = { ranks: RankView[]; sets: SetView[] };
/** 後台給的獎章 → 前台畫獎章用的樣子。 */
export function badgeOf(r: RankView, set: SetView | undefined): Badge | null {
  const b = set && r.badges[set.id];
  if (!b) return null;
  const [left, top, right, bottom] = b.art as [number, number, number, number];
  return { url: b.url, width: b.width, height: b.height, left, top, right, bottom, plate: b.plate, display: set.display, ref: bottom - top };
}
export default function RanksPage() {
  const { sp } = useTheme();
  const boss = isSuper(useViewer());
  const { data, fail, loading, reload } = useApi<Ranks>(idGet("ranks/list", {}));
  const [at, setAt] = useStay("set", "");
  const [open, setOpen] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"whole" | "set" | "new" | null>(null);
  const set = data?.sets.find((s) => s.id === at) ?? data?.sets.find((s) => s.main) ?? data?.sets[0];
  return (
    <AdminScreen code="ranks" onRefresh={reload}>
      {loading ? (
        <SkeletonRows count={8} />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <View style={{ gap: sp(12) }}>
          <Chips label="看哪一套獎章" options={data.sets.map((s) => ({ key: s.id, label: s.main ? `${s.name}（預設）` : s.name }))} value={set?.id ?? null} onChange={setAt} />
          {boss ? (
            <Two>
              <Button fullWidth icon="images-outline" label="一次換整組" disabled={!set} onPress={() => setSheet("whole")} />
              <Button fullWidth variant="secondary" icon="settings-outline" label="這套的設定" disabled={!set} onPress={() => setSheet("set")} />
            </Two>
          ) : null}
          <View>
            {[...data.ranks].reverse().map((r) => {
              const own = set ? r.badges[set.id] : null;
              return (
                <ListRow
                  key={r.code} title={r.name} subtitle={[r.english, r.short !== r.name ? `簡稱 ${r.short}` : "", `${r.members} 位`].filter(Boolean).join("・")} note={own?.of ? `借「${data.ranks.find((x) => x.code === own.of)?.name ?? own.of}」的圖` : undefined}
                  leading={<BadgeBox badge={badgeOf(r, set)} />} right={r.active ? undefined : <Pill tone="muted" label="停用" />} onPress={boss ? () => setOpen(r.code) : undefined} line
                />
              );
            })}
          </View>
          {boss ? (
            <Two>
              <Button fullWidth variant="secondary" icon="add" label="加一個獎銜" onPress={() => setOpen("")} />
              <Button fullWidth variant="secondary" icon="add" label="加一套樣式" onPress={() => setSheet("new")} />
            </Two>
          ) : null}
        </View>
      )}
      {data && open !== null ? <RankSheet key={open} r={data.ranks.find((x) => x.code === open) ?? null} set={set} all={data.ranks} onClose={() => setOpen(null)} /> : null}
      {data && set && sheet === "whole" ? <WholeSet set={set} ranks={data.ranks} onClose={() => setSheet(null)} /> : null}
      {sheet === "set" || sheet === "new" ? <SetSheet s={sheet === "new" ? null : (set ?? null)} onSaved={setAt} onClose={() => setSheet(null)} /> : null}
    </AdminScreen>
  );
}
export function BadgeBox({ badge, size = 56 }: { badge: Badge | null; size?: number }) {
  const { sz } = useTheme();
  return (
    <View style={{ width: sz(size), minHeight: sz(size), alignItems: "center", justifyContent: "center" }}>
      {badge ? (
        <RankBadge badge={badge} width={sz(size)} asIs />
      ) : (
        <Text variant="callout" tone="muted">
          沒有圖
        </Text>
      )}
    </View>
  );
}
function SetSheet({ s, onSaved, onClose }: { s: SetView | null; onSaved: (id: string) => void; onClose: () => void }) {
  const [name, setName] = useState(s?.name ?? "");
  const [main, setMain] = useState(s?.main ?? false);
  const save = async () => {
    const id = s?.id ?? `s_${Date.now().toString(36)}`;
    const r = await api<Saved>("POST", "/id/badges/set", { id, name: name.trim(), ...(main && !s?.main ? { main: true } : {}) });
    if (r.undo) undoBar(r.undo, freshId);
    else flashText(s ? "改好了" : "加好了，接著按「一次換整組」放圖");
    freshId();
    onSaved(id);
  };
  return (
    <EditSheet title={s ? "這套樣式" : "加一套樣式"} dirty={name.trim() !== (s?.name ?? "") || main !== (s?.main ?? false)} why={name.trim() ? undefined : "還沒取名字"} onSave={save} onClose={onClose}>
      <Field label="名字" value={name} onChange={setName} max={30} autoFocus={!s} hint="會員在設定裡挑樣式時看到的名字。" />
      <SwitchRow label="沒挑過的人看這一套" value={main} onChange={setMain} disabled={s?.main} why={s?.main ? "現在就是這一套；要換的話，到另一套打開" : undefined} />
    </EditSheet>
  );
}
