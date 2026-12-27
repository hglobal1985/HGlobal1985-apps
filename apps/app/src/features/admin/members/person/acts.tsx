/** 管理這個帳號：創辦人、職務、停用、強制登出、合併、刪除。停用和登出沒辦法還原他的登入，等五秒沒按復原才真的做。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { go } from "@kit/layers";
import { useViewer } from "@kit/session";
import { Button, confirmDanger, EditSheet, Field, flashText, FormBlock, ListRow, SwitchRow, Text, undoBar } from "@kit/ui";
import type { PersonOne, Saved } from "@shared/id-api.ts";
import { isSuper, ROLE_LABEL } from "@shared/member.ts";
import { whenText } from "@shared/time.ts";
import { act, freshId } from "../data.ts";
import { RoleSheet } from "../roles/role-sheet.tsx";

/** 五秒內沒按復原才送出。 */
function later(label: string, path: string, body: object, say: string): void {
  undoBar(label, { undo: () => undefined, commit: () => api<Saved>("POST", `/id/${path}`, body).then(() => flashText(say)).catch((e: unknown) => flashText(errorText(e), "bad")).finally(freshId) });
}
export function Acts({ d }: { d: PersonOne }) {
  const boss = isSuper(useViewer());
  const { profile: p, off } = d;
  const [open, setOpen] = useState<"" | "roles" | "off">("");
  const [busy, setBusy] = useState(false);
  const me = useViewer()?.id === p.id;
  const run = async (path: string, body: object, say: string) => {
    setBusy(true);
    await act(path, { id: p.id, ...body }, say);
    setBusy(false);
  };
  const wipe = async () => {
    if (!(await confirmDanger("刪除這個帳號？", `${p.name}會馬上被登出，名單、搜尋都找不到他，聊過的對話只能看。期限內他用同一個方式登入會恢復資料，但職務不會恢復；過了期限就永久清除。`, "刪除"))) return;
    setBusy(true);
    const ok = await act("people/delete", { id: p.id, ok: "ok" }, "刪除了，可以在「會員」最下面看到還剩幾天");
    setBusy(false);
    if (ok) go("/admin/people", "replace");
  };
  return (
    <FormBlock title="管理這個帳號">
      {off ? (
        <View>
          <ListRow icon="ban-outline" iconColor="danger" title="停用中" subtitle={[`${whenText(off.at)}停用`, off.why].filter(Boolean).join("・")} right={<Button size="small" label="恢復使用" loading={busy} onPress={() => void run("people/on", {}, "可以用了，請他重新登入")} />} />
        </View>
      ) : null}
      <ListRow icon="ribbon-outline" title="職務" subtitle={p.roles.map((r) => [ROLE_LABEL[r.role], r.unitName].filter(Boolean).join("・")).join("、") || "沒有職務"} onPress={() => setOpen("roles")} line />
      {boss ? <SwitchRow label="創辦人" sub="名片和個人頁會標「創辦人」" value={p.founder} onChange={(on) => void run("people/founder", { on }, on ? "標好了" : "拿掉了")} /> : null}
      {me ? (
        <Text variant="callout" tone="muted">
          這是你自己：停用、合併、刪除要請另一位超級管理員做。
        </Text>
      ) : (
        <View>
          {off ? null : <ListRow icon="log-out-outline" title="請他重新登入" subtitle="每一款 App、每一台裝置都登出，資料不會動" onPress={() => later(`登出${p.name}的每一台裝置`, "people/signout", { id: p.id }, "都登出了")} line />}
          {boss ? <ListRow icon="git-merge-outline" title="和另一個帳號合併" subtitle="同一個人有兩個帳號時用" href={`/admin/merge?a=${encodeURIComponent(p.id)}`} line /> : null}
          {off ? null : <ListRow icon="ban-outline" title="停用這個帳號" subtitle="馬上登出，不能再登入；資料都留著，隨時可以恢復" onPress={() => setOpen("off")} line />}
          <ListRow icon="trash-outline" iconColor="danger" title="刪除這個帳號" subtitle="期限內他自己登入可以恢復（職務不會）；過了就永久清除" onPress={() => void wipe()} />
        </View>
      )}
      {open === "roles" ? <RoleSheet who={p} roles={p.roles} onClose={() => setOpen("")} /> : null}
      {open === "off" ? <OffSheet id={p.id} name={p.name} onClose={() => setOpen("")} /> : null}
    </FormBlock>
  );
}
function OffSheet({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [why, setWhy] = useState("");
  return (
    <EditSheet title={`停用${name}`} dirty={!!why.trim()} always saveLabel="停用" onSave={async () => later(`停用${name}`, "people/off", { id, why: why.trim() }, "停用了")} onClose={onClose}>
      <Field label="為什麼（選填）" value={why} onChange={setWhy} max={100} placeholder="例如：帳號被別人拿去用" hint="只有管理的人看得到，他登入時會看到「帳號停用中」。" autoFocus />
    </EditSheet>
  );
}
