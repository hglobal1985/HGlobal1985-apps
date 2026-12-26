/** 一個獎銜：名字、高低、停用，和這一套樣式的獎章圖（換一張、先借別人的、拿掉）。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, Field, flashText, FormBlock, pickFiles, Select, SwitchRow, Text, undoBar } from "@kit/ui";
import type { RankView, Saved } from "@shared/id-api.ts";
import { act, freshId } from "../data.ts";
import { Two } from "../two.tsx";
import { BadgeBox, badgeOf, type SetView } from "./index.tsx";
import { putBadge } from "./put.ts";

export function RankSheet({ r, set, all, onClose }: { r: RankView | null; set: SetView | undefined; all: readonly RankView[]; onClose: () => void }) {
  const [was] = useState({ name: r?.name ?? "", code: r?.code ?? "", under: under(r, all), active: r?.active ?? true });
  const [v, setV] = useState(was);
  const put = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const others = all.filter((x) => x.code !== r?.code);
  const save = async () => {
    const out = await api<Saved>("POST", "/id/ranks/save", { code: v.code.trim().replace(/\s+/g, "_"), name: v.name.trim(), active: v.active, ...(v.under !== was.under || !r ? { level: between(v.under, others) } : {}), ...(r ? {} : { create: true }) });
    if (out.undo) undoBar(out.undo, freshId);
    else flashText(r ? "改好了，全部 App 都會跟著換" : "加好了");
    freshId();
  };
  return (
    <EditSheet title={r ? r.name : "加一個獎銜"} subtitle={r ? `${r.members} 位會員` : undefined} dirty={JSON.stringify(v) !== JSON.stringify(was)} why={!v.name.trim() ? "還沒寫中文名" : !v.code.trim() ? "還沒寫英文名" : undefined} onSave={save} onClose={onClose}>
      <Field label="中文名" value={v.name} onChange={(name) => put({ name })} max={40} autoFocus={!r} hint={r && r.short !== r.name ? `窄的地方會寫成「${r.short}」` : undefined} />
      {r ? <Text tone="muted">英文名：{r.english ?? "無"}（每一款 App 都認這個，不能改）</Text> : <Field label="英文名" value={v.code} onChange={(code) => put({ code })} max={40} placeholder="Founders Diamond" hint="照官方英文名。存了就不能改。" />}
      <Select label="比哪一個高一階" value={v.under} options={[{ key: "", label: "最低" }, ...[...others].reverse().map((x) => ({ key: x.code, label: x.name }))]} onChange={(k) => put({ under: k })} />
      {r ? <SwitchRow label="會員可以選它" sub="停用以後，已經是這個獎銜的人不變" value={v.active} onChange={(active) => put({ active })} /> : null}
      {r && set ? <Pic r={r} set={set} all={others} /> : null}
    </EditSheet>
  );
}
/** 現在在誰的上面一階。 */
export const under = (r: Pick<RankView, "code" | "level"> | null, all: readonly RankView[]): string => (r ? (all.filter((x) => x.code !== r.code && x.level < r.level).at(-1)?.code ?? "") : (all.at(-1)?.code ?? ""));
/** 夾在這一個和它上面那一個的中間；中間沒有空位就緊接著（高低一樣時照代碼排）。 */
export function between(code: string, others: readonly Pick<RankView, "code" | "level">[]): number {
  const i = others.findIndex((x) => x.code === code);
  const low = i < 0 ? 0 : others[i]!.level;
  const high = others[i + 1]?.level;
  return high === undefined ? low + 10 : Math.max(low, Math.floor((low + high) / 2));
}
function Pic({ r, set, all }: { r: RankView; set: SetView; all: readonly RankView[] }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const now = r.badges[set.id];
  const pick = async () => {
    const [f] = await pickFiles({ accept: "image/png" });
    if (!f) return;
    setBusy(true);
    try {
      const out = await putBadge(set.id, r.code, f.file);
      if (out.undo) undoBar(out.undo, freshId);
      else flashText("換好了");
      freshId();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  const lend = all.filter((x) => x.badges[set.id]?.own);
  return (
    <FormBlock title={`獎章圖（${set.name}）`} hint="去背的 PNG。只換一顆會和別顆不一樣，換樣式請用「一次換整組」。">
      <View style={{ alignItems: "center", paddingVertical: sp(8) }}>
        <BadgeBox badge={badgeOf(r, set)} size={96} />
      </View>
      <Two>
        <Button fullWidth variant="secondary" icon="image-outline" label={now?.own ? "換一張" : "放自己的圖"} loading={busy} onPress={() => void pick()} />
        {now ? <Button fullWidth variant="ghost" label="拿掉" disabled={busy} onPress={() => void act("badges/drop", { set: set.id, rank: r.code }, "拿掉了")} /> : null}
      </Two>
      {now?.own ? null : <Select label="先借另一個獎銜的圖" value={now?.of ?? null} options={[...lend].reverse().map((x) => ({ key: x.code, label: x.name }))} onChange={(of) => void act("badges/borrow", { set: set.id, rank: r.code, of }, "借好了")} />}
    </FormBlock>
  );
}
