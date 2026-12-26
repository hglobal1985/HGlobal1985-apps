/** 一區一區的欄位：拖了就換順序，點一欄可以改名稱、說明、收起來；最下面可以加自己的欄位。 */
import { useState } from "react";
import { View } from "react-native";
import { api, put, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Chips, EditSheet, ErrorView, Field, Fold, flashText, FormBlock, ListRow, Pill, SkeletonRows, SortList, SwitchRow, Text, undoBar } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import { isSuper } from "@shared/member.ts";
import { act, freshId, idGet } from "../data.ts";

type OneField = { key: string; group: string; label: string; help: string | null; type: string; custom: boolean; active: boolean; /** 必要的，不能收起來。 */ keep: boolean; shown: boolean; options: { value: string; label: string }[] | null; max: number | null; used: number };
type All = { blocks: { key: string; label: string }[]; fields: OneField[]; types: string[] };
const PATH = idGet("fields/all", {});
/** 順序可以排的區（學歷、生日是固定的）。 */
const SORTED = ["basic", "contact", "amway", "custom"];
const TYPE_SAY: Record<string, string> = { text: "一行字", textarea: "一段話", select: "從選項挑一個", tags: "好幾個標籤", date: "日期", url: "網址" };
export function FieldList() {
  const { sp } = useTheme();
  const boss = isSuper(useViewer());
  const { data, fail, loading, reload } = useApi<All>(PATH);
  const [open, setOpen] = useState<OneField | "new" | null>(null);
  if (loading) return <SkeletonRows count={8} />;
  if (!data) return <ErrorView fail={fail!} onRetry={reload} />;
  const order = async (group: string, keys: string[] | null) => {
    if (keys) put(PATH, group === "blocks" ? { ...data, blocks: keys.map((k) => data.blocks.find((b) => b.key === k)!) } : { ...data, fields: [...data.fields.filter((f) => f.group !== group), ...keys.map((k) => data.fields.find((f) => f.key === k)!)] });
    if (!(await act("fields/order", { group, keys }, keys ? "順序換好了" : "回到原本的順序了"))) await reload();
  };
  const pickOne = (f: OneField) => (boss ? () => setOpen(f) : undefined);
  const row = (f: OneField) => <ListRow dense title={f.label} subtitle={[f.custom ? `自己加的・${TYPE_SAY[f.type] ?? ""}` : "", f.used ? `${f.used} 位填了` : ""].filter(Boolean).join("・") || undefined} right={f.active ? undefined : <Pill tone="muted" label="收起來了" />} onPress={pickOne(f)} />;
  return (
    <View style={{ gap: sp(14) }}>
      <Text tone="muted">拖右邊的把手就換順序，會員的「基本資料」頁馬上照這個排。</Text>
      {data.blocks.map((b) => {
        const mine = data.fields.filter((f) => f.group === b.key);
        return mine.length ? (
          <FormBlock key={b.key} title={b.label}>
            {SORTED.includes(b.key) ? (
              <>
                <SortList items={mine} keyOf={(f) => f.key} label={(f) => f.label} onChange={(next) => void order(b.key, next.map((f) => f.key))} render={row} />
                <Button size="small" variant="ghost" label="回到原本的順序" onPress={() => void order(b.key, null)} />
              </>
            ) : (
              <View>{mine.map((f) => <View key={f.key}>{row(f)}</View>)}</View>
            )}
          </FormBlock>
        ) : null;
      })}
      <Fold title="一區一區的順序">
        <SortList items={data.blocks} keyOf={(b) => b.key} label={(b) => b.label} onChange={(next) => void order("blocks", next.map((b) => b.key))} render={(b) => <ListRow dense title={b.label} />} />
        <Button size="small" variant="ghost" label="回到原本的順序" onPress={() => void order("blocks", null)} />
      </Fold>
      {boss ? <Button fullWidth variant="secondary" icon="add" label="加一個自己的欄位" onPress={() => setOpen("new")} /> : null}
      {open ? <FieldSheet f={open === "new" ? null : open} types={data.types} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
function FieldSheet({ f, types, onClose }: { f: OneField | null; types: string[]; onClose: () => void }) {
  const [was] = useState({ label: f?.label ?? "", help: f?.help ?? "", type: f?.type ?? "text", options: (f?.options ?? []).map((o) => o.label).join("\n"), active: f?.active ?? true, shown: f?.shown ?? false });
  const [v, setV] = useState(was);
  const set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const own = !f || f.custom;
  const options = v.options.split("\n").map((x) => x.trim()).filter(Boolean);
  const save = async () => {
    const r = await api<Saved>("POST", "/id/fields/save", { ...(f ? { key: f.key } : {}), label: v.label.trim(), help: v.help.trim(), active: v.active, ...(own ? { type: v.type, options, shown: v.shown } : {}) });
    if (r.undo) undoBar(r.undo, freshId);
    else flashText(f ? "改好了" : "加好了，會員的基本資料最下面看得到");
    freshId();
  };
  return (
    <EditSheet title={f ? "改這一欄" : "加一個欄位"} dirty={JSON.stringify(v) !== JSON.stringify(was)} why={!v.label.trim() ? "還沒取名稱" : own && v.type === "select" && !options.length ? "還沒寫選項" : undefined} onSave={save} onClose={onClose}>
      <Field label="名稱" value={v.label} onChange={(label) => set({ label })} max={30} autoFocus={!f} />
      <Field label="說明（選填）" value={v.help} onChange={(help) => set({ help })} max={200} multiline hint="寫在輸入框下面，教他怎麼填。" />
      {own ? <Chips label="怎麼填" options={types.map((t) => ({ key: t, label: TYPE_SAY[t] ?? t }))} value={v.type} onChange={(type) => set({ type })} /> : null}
      {own && v.type === "select" ? <Field label="選項" value={v.options} onChange={(x) => set({ options: x })} multiline rows={5} hint="一行一個。" /> : null}
      {own ? <SwitchRow label="先公開在個人頁" sub="會員可以自己關掉" value={v.shown} onChange={(shown) => set({ shown })} /> : null}
      {f ? <SwitchRow label="會員看得到這一欄" sub={f.keep ? undefined : "收起來以後，已經填的都還在，打開就回來"} value={v.active} onChange={(active) => set({ active })} disabled={f.keep} why={f.keep ? "這是必要的欄位" : undefined} /> : null}
    </EditSheet>
  );
}
