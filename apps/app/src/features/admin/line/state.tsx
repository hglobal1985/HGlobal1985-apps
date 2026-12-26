/** 官方 LINE 現在的狀況：能不能收、有沒有存不成的、下方選單長怎樣、可以收回幾天。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Chips, copyText, flashText, FormBlock, Img, Text } from "@kit/ui";
import type { LineAdmin } from "@shared/line.ts";
import type { Light } from "@shared/ops.ts";
import { agoText } from "@shared/time.ts";
import { Lamp } from "../parts/lamp.tsx";
import { Cols } from "../setting/cols.tsx";

const DAYS = [1, 3, 7, 14, 30];
type Save = (x: { undoDays: number }) => Promise<boolean>;
export function State({ x, save }: { x: LineAdmin; save: Save }) {
  const { sp } = useTheme();
  const lost = [x.ready.id ? "" : "官方帳號 ID", x.ready.secret ? "" : "驗證用的密碼", x.ready.token ? "" : "傳訊息用的鑰匙"].filter(Boolean);
  const { wait, held, fail } = x.inbox;
  const days = DAYS.includes(x.undoDays) ? DAYS : [...DAYS, x.undoDays].sort((a, b) => a - b);
  return (
    <Cols
      left={
        <>
          <FormBlock title="能不能收">
            <Line state={lost.length ? "bad" : "ok"} title={lost.length ? "官方帳號還沒接好" : "官方帳號接好了"} body={lost.length ? `Cloudflare 後台還缺：${lost.join("、")}。放好以後這裡會變成綠色。` : `有 ${x.bound} 個 LINE 綁好會員。`} />
            <Line
              state={fail ? "bad" : "ok"}
              title={fail ? `這七天有 ${fail} 則沒存成` : "這七天傳來的都存好了"}
              body={[fail ? "傳的人看得到原因和代碼，請他再傳一次就好。" : "", held ? `${held} 則先保留著：傳的人還沒綁定，綁好會自動存。` : "", wait ? `${wait} 則正在存。` : ""].filter(Boolean).join("") || "沒有在排隊的。"}
            />
          </FormBlock>
          <FormBlock title="幾天內可以收回" hint="傳錯了：在 LINE 按「收回」，或打開網站把檔案刪掉。超過這個天數，LINE 上的「收回」就不能按了。">
            <Chips options={days.map((d) => ({ key: String(d), label: `${d} 天` }))} value={String(x.undoDays)} onChange={(d) => (Number(d) === x.undoDays ? undefined : void save({ undoDays: Number(d) }))} />
          </FormBlock>
          <FormBlock title="收訊網址" hint="填在 LINE 官方帳號後台的「Webhook 網址」。平常不用動，換官方帳號的時候才需要。" collapsible>
            <Text variant="callout" selectable>
              {x.hook}
            </Text>
            <View style={{ flexDirection: "row", gap: sp(8) }}>
              <Button size="small" variant="secondary" icon="copy-outline" label="複製" onPress={() => void copyText(x.hook)} />
            </View>
          </FormBlock>
        </>
      }
      right={<Menus x={x} />}
    />
  );
}
function Line({ state, title, body }: { state: Light; title: string; body: string }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: sp(10), paddingVertical: sp(6) }}>
      <Lamp state={state} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text bold>{title}</Text>
        <Text variant="callout" tone="muted">
          {body}
        </Text>
      </View>
    </View>
  );
}
/** 聊天室下方的選單：還沒綁定的、綁好的各一張。 */
function Menus({ x }: { x: LineAdmin }) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const redo = async () => {
    setBusy(true);
    try {
      put<LineAdmin>("/admin/line", await api<LineAdmin>("POST", "/admin/line/menu"));
      flashText("排進去了，十分鐘內會換上新的");
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  const m = x.menu;
  const at = m.at ? agoText(m.at) : "";
  return (
    <FormBlock title="LINE 聊天室下方的選單" hint="我們換了圖或格子，系統會自己重做、換到每個人的 LINE 裡，不用按。">
      <Line
        state={m.ok ? "ok" : m.error ? "bad" : "warn"}
        title={m.ok ? "已經是最新的" : m.error ? "上一次沒有做成" : "正在排隊重做"}
        body={m.ok ? (at ? `${at}換上的。` : "") : m.error ? `${m.error}。六小時後會自己再試，也可以現在重做一次。` : "十分鐘內會自己做好。"}
      />
      {[
        { src: "/line-menu.png", say: "還沒綁定的人看到的" },
        { src: "/line-menu-bound.png", say: "綁好的人看到的（第一格換成「容量統計」）" },
      ].map((p) => (
        <View key={p.src} style={{ gap: sp(4) }}>
          <Img src={p.src} alt={p.say} style={{ width: "100%", aspectRatio: 2500 / 843, borderRadius: 12, borderWidth: 1, borderColor: c.border }} />
          <Text variant="caption" tone="muted">
            {p.say}
          </Text>
        </View>
      ))}
      <Button fullWidth variant="secondary" icon="refresh" label="重新做一次" loading={busy} disabled={!x.ready.token} why={x.ready.token ? undefined : "官方帳號還沒接好"} onPress={() => void redo()} />
    </FormBlock>
  );
}
