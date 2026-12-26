/** 鑰匙：發新的（只看得到這一次）、停掉舊的。新的先發、那邊換好了再停舊的，中間才不會斷。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, confirmDanger, copyText, FormBlock, ListRow, Text, useSheetDismiss } from "@kit/ui";
import type { AppView } from "@shared/id-api.ts";
import { agoText, dayText, twDay } from "@shared/time.ts";
import { confirmMe, sureAct, useMyKeys } from "./sure.ts";
import { KEY_SAY, onePath } from "./say.ts";

type New = { key: string; name: string };
export function KeyCard({ a }: { a: AppView }) {
  const mine = useMyKeys();
  const back = onePath(a.id);
  const [made, setMade] = useState<New | null>(null);
  const [busy, setBusy] = useState("");
  // 還沒確認本人就先去確認：不要讓人選完才發現要重來
  const first = async (key: string, run: () => Promise<void>) => {
    setBusy(key);
    if (mine.data?.confirmed === false) await confirmMe(back);
    else await run();
    setBusy("");
  };
  const make = (what?: "hook") =>
    first(what ?? "new", async () => {
      if (what && !(await confirmDanger("換一把通知用的鑰匙？", "舊的馬上不能用，要立刻把新的貼到那款 App，才收得到通知。", "換新的"))) return;
      const r = await sureAct<New>(back, "apps/key", { id: a.id, ...(what ? { what } : {}) });
      if (r) setMade({ key: r.key, name: r.name });
    });
  const stop = (id: string) =>
    first(id, async () => {
      if (await confirmDanger("停掉這把鑰匙？", "還在用這一把的伺服器，馬上就查不到資料。", "停掉")) await sureAct(back, "apps/stop", { key: id }, "停掉了");
    });
  const label = a.kind === "login" ? "產生登入用的密碼" : a.keys.length ? "再發一把新的" : "發一把鑰匙";
  return (
    <FormBlock title="鑰匙" hint={a.kind === "inside" ? "內部直接連，新接法不用鑰匙；舊接法查信箱才要。" : a.kind === "login" ? "放在那個網站的伺服器；只有網頁或手機程式的不用。" : "那款 App 的伺服器要帶著它才查得到資料。"}>
      {a.keys.length ? (
        <View>
          {a.keys.map((k, i) => (
            <ListRow
              key={k.id} dense title={KEY_SAY[k.kind] ?? "鑰匙"} subtitle={`${dayText(twDay(Date.parse(k.at)))} 發的・${k.lastAt ? `最近用過 ${agoText(k.lastAt)}` : "還沒用過"}`} line={i < a.keys.length - 1}
              right={<Button size="small" variant="ghost" label="停掉" loading={busy === k.id} onPress={() => void stop(k.id)} />}
            />
          ))}
        </View>
      ) : null}
      <Button fullWidth variant="secondary" icon="key-outline" label={label} loading={busy === "new"} onPress={() => void make()} />
      {a.hook.url ? <Button fullWidth size="small" variant="ghost" label="換一把通知用的鑰匙" loading={busy === "hook"} onPress={() => void make("hook")} /> : null}
      <SureNote confirmed={!!mine.data?.confirmed} />
      {made ? <NewKey k={made} onClose={() => setMade(null)} /> : null}
    </FormBlock>
  );
}
export function SureNote({ confirmed }: { confirmed: boolean }) {
  return (
    <Text variant="caption" tone="muted">
      {confirmed ? "已經確認是你本人，十分鐘內不用再確認。" : "按了會先請你用指紋或臉部確認是本人，做完會回到這裡，再按一次。"}
    </Text>
  );
}
function NewKey({ k, onClose }: { k: New; onClose: () => void }) {
  return (
    <BottomSheet title="新的鑰匙" subtitle="只有這一次看得到，關掉就看不到了" onClose={onClose}>
      <KeyBody k={k} />
    </BottomSheet>
  );
}
function KeyBody({ k }: { k: New }) {
  const { c, sp } = useTheme();
  const close = useSheetDismiss();
  return (
    <View style={{ gap: sp(12) }}>
      <View style={{ backgroundColor: c.surfaceMuted, borderRadius: 12, padding: sp(12) }}>
        <Text selectable>{k.key}</Text>
      </View>
      <Button fullWidth icon="copy-outline" label="複製鑰匙" onPress={() => void copyText(k.key, "鑰匙複製好了")} />
      <Button fullWidth variant="secondary" icon="copy-outline" label={`複製名稱 ${k.name}`} onPress={() => void copyText(k.name, "名稱複製好了")} />
      <Text tone="muted">到 Cloudflare 後台 → Workers → 那款 App → Settings → Variables and Secrets → Add，類型選 Secret，名稱貼「{k.name}」，值貼鑰匙。不要貼到任何對話裡。</Text>
      <Button fullWidth variant="ghost" label="貼好了，關掉" onPress={() => close()} />
    </View>
  );
}
