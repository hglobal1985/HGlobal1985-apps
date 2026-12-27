/** 改一款 App 的登記：一次改一類。存了馬上生效，五秒內可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { api } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Check, EditSheet, Field, flashText, SwitchRow, Text, undoBar } from "@kit/ui";
import type { AppView, Saved } from "@shared/id-api.ts";
import { freshId } from "../data.ts";
import type { AppsView } from "./index.tsx";
import { fromLines, grouped, isHttps, toLines } from "./say.ts";

export type Part = "base" | "login" | "data" | "old" | "phone" | "hook";
const TITLE: Record<Part, string> = { base: "名稱、網址、圖示", login: "轉回的網址", data: "可以查哪些會員資料", old: "舊接法的權限和寄信用途", phone: "手機 App", hook: "通知這款 App" };

type Draft = { name: string; url: string; icon: string; callback: string; origins: string; returns: string; leaves: string; google: string; fields: string[]; scopes: string[] | null; purposes: string[]; minVersion: string; ios: string; android: string; hookUrl: string; hookOn: boolean; dayLimit: string };
const draftOf = (a: AppView): Draft => ({
  name: a.name, url: a.url ?? "", icon: a.icon ?? "", callback: a.callback ?? "", origins: toLines(a.origins), returns: toLines(a.returns), leaves: toLines(a.leaves), google: toLines(a.google), fields: a.fields, scopes: a.scopes, purposes: a.purposes,
  minVersion: a.minVersion, ios: a.ios ?? "", android: a.android ?? "", hookUrl: a.hook.url ?? "", hookOn: a.hook.on, dayLimit: String(a.dayLimit),
});
const LISTS = ["origins", "returns", "leaves", "google"] as const;
/** 只送改過的那幾項：別人同時改了別的，不會被蓋回去。 */
function changed(was: Draft, v: Draft): Record<string, unknown> {
  const keys = (Object.keys(v) as (keyof Draft)[]).filter((k) => JSON.stringify(v[k]) !== JSON.stringify(was[k]));
  return Object.fromEntries(keys.map((k) => [k, (LISTS as readonly string[]).includes(k) ? fromLines(v[k] as string) : k === "dayLimit" ? Number(v.dayLimit) : typeof v[k] === "string" ? (v[k] as string).trim() : v[k]]));
}
export default function AppEdit({ a, part, choices, scopes, purposes, onClose }: Pick<AppsView, "choices" | "scopes" | "purposes"> & { a: AppView; part: Part; onClose: () => void }) {
  const [was] = useState(() => draftOf(a));
  const [v, setV] = useState(was);
  const set = (x: Partial<Draft>) => setV((o) => ({ ...o, ...x }));
  const diff = changed(was, v);
  const save = async () => {
    const r = await api<Saved>("POST", "/id/apps/save", { id: a.id, ...diff });
    if (r.undo) undoBar(r.undo, freshId);
    else flashText("改好了");
    freshId();
  };
  const why = !v.name.trim() ? "還沒寫名稱" : part === "base" && v.url && !isHttps(v.url) ? "網址要用 https:// 開頭" : undefined;
  return (
    <EditSheet title={TITLE[part]} subtitle={a.name} tall={part === "data"} dirty={Object.keys(diff).length > 0} why={why} saveLabel="存起來" onSave={save} onClose={onClose}>
      {part === "base" ? (
        <>
          <Field label="名稱" value={v.name} onChange={(name) => set({ name })} max={40} />
          <Field label="網址" kind="url" value={v.url} onChange={(url) => set({ url })} placeholder="https://…" />
          <Field label="圖示的網址（選填）" kind="url" value={v.icon} onChange={(icon) => set({ icon })} placeholder="https://…/icon.png" hint="正方形的圖。沒有填就用預設的圖案。" />
          {a.kind === "outside" ? <Field label="一天最多查幾位會員" kind="number" value={v.dayLimit} onChange={(dayLimit) => set({ dayLimit })} hint="超過就先不給查，隔天再開。" /> : null}
        </>
      ) : part === "login" ? (
        a.kind === "login" ? (
          <>
            <Field label="登入後轉回的網址" paste value={v.returns} onChange={(returns) => set({ returns })} multiline rows={3} hint="一行一個，要一模一樣才會放行。" />
            <Field label="登出後轉回的網址（選填）" paste value={v.leaves} onChange={(leaves) => set({ leaves })} multiline rows={2} />
          </>
        ) : (
          <>
            <Field label="登入後轉回的網址" kind="url" value={v.callback} onChange={(callback) => set({ callback })} placeholder="https://…/api/session/callback" />
            <Field label="這款 App 的網站（可以好幾個）" value={v.origins} onChange={(origins) => set({ origins })} multiline rows={2} hint="一行一個，只寫到網域，後面不用斜線。" />
            <Field label="手機 App 轉回的網址（選填）" paste value={v.returns} onChange={(returns) => set({ returns })} multiline rows={2} placeholder="hglobal-learn://auth/callback" />
            <Field label="Google 用戶端編號（選填）" value={v.google} onChange={(google) => set({ google })} multiline rows={2} hint="手機 App 自己做 Google 登入的才要填。" />
          </>
        )
      ) : part === "data" ? (
        <Picks list={choices} never={a.kind === "inside" ? [] : NEVER} on={v.fields} onChange={(fields) => set({ fields })} hint="勾了才查得到；會員設成隱藏的，在寰宇自己的 App 也查得到。" />
      ) : part === "old" ? (
        <>
          {v.scopes === null ? (
            <>
              <Text>這款 App 現在有全部權限，還沒有收緊。</Text>
              <Button variant="secondary" label="改成自己挑" onPress={() => set({ scopes: Object.keys(scopes) })} />
            </>
          ) : (
            <Picks title="可以做什麼" list={listOf(scopes)} on={v.scopes} onChange={(x) => set({ scopes: x })} hint="沒有勾的，這款 App 做的時候會被擋下來。" />
          )}
          <Picks title="可以為了什麼事查會員的信箱" list={listOf(purposes)} on={v.purposes} onChange={(x) => set({ purposes: x })} hint="都沒有勾＝不可以查信箱。" />
        </>
      ) : part === "phone" ? (
        <>
          <Field label="最低版本" value={v.minVersion} onChange={(minVersion) => set({ minVersion })} placeholder="1.2.3" hint="比這個舊的手機 App 會請會員先更新；0.0.0＝不限。" />
          <Field label="iPhone 的編號（選填）" value={v.ios} onChange={(ios) => set({ ios })} placeholder="com.hglobal1985.learn" />
          <Field label="安卓的編號（選填）" value={v.android} onChange={(android) => set({ android })} placeholder="com.hglobal1985.learn" />
        </>
      ) : (
        <>
          <Field label="通知送到哪個網址" kind="url" value={v.hookUrl} onChange={(hookUrl) => set({ hookUrl, ...(was.hookUrl ? {} : { hookOn: !!hookUrl.trim() }) })} placeholder="https://…/webhooks/central" hint="只送會員編號和改了哪幾欄，不送內容。" />
          <SwitchRow label="開始通知" sub={v.hookUrl.trim() ? "收不到會自己再送，最多七次" : "先填網址"} value={v.hookOn && !!v.hookUrl.trim()} disabled={!v.hookUrl.trim()} onChange={(hookOn) => set({ hookOn })} />
        </>
      )}
    </EditSheet>
  );
}
/** 對外的 App 永遠查不到的（伺服器也擋著）。 */
const NEVER = ["phone", "birthday", "contact_email"];
const listOf = (o: Record<string, string>) => Object.entries(o).map(([key, label]) => ({ key, label, group: "" }));

function Picks({ title, hint, list, never = [], on, onChange }: { title?: string; hint: string; list: AppsView["choices"]; never?: readonly string[]; on: string[]; onChange: (next: string[]) => void }) {
  const { sp } = useTheme();
  // 照清單的順序存，勾了又取消才不會算「有改」
  const set = (keys: string[], yes: boolean) => onChange([...on.filter((k) => !list.some((x) => x.key === k)), ...list.filter((x) => (keys.includes(x.key) ? yes : on.includes(x.key))).map((x) => x.key)]);
  return (
    <View style={{ gap: sp(10) }}>
      {title ? <Text variant="headline">{title}</Text> : null}
      <Text variant="caption" tone="muted">
        {hint}
      </Text>
      {grouped(list).map(({ group, items }) => {
        const can = items.filter((x) => !never.includes(x.key));
        const all = can.every((x) => on.includes(x.key));
        return (
          <View key={group}>
            {group ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text bold>{group}</Text>
                <Button size="small" variant="ghost" label={all ? "全部取消" : "全部勾選"} disabled={!can.length} onPress={() => set(can.map((x) => x.key), !all)} />
              </View>
            ) : null}
            {items.map((x) => (
              <Check key={x.key} label={x.label} why={never.includes(x.key) ? "只有寰宇自己的 App 可以查" : undefined} value={on.includes(x.key)} onChange={(yes) => set([x.key], yes)} />
            ))}
          </View>
        );
      })}
    </View>
  );
}
