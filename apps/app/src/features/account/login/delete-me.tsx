/**
 * 刪除帳號：先選要不要留著可以恢復，再打 ok。平常收起來。
 * 留多久由後台設定（預設不限天數；0＝沒有「可以恢復」這一個）；名字留不留只看 KEEP_GONE_NAME。
 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { signOut } from "@kit/session";
import { createStore } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Button, confirmDanger, EmptyState, ErrorLine, flashText, FormBlock, Icon, Loading, Press, Screen, Text } from "@kit/ui";
import { doneText, optionsOf, stayText, type LeaveKind } from "./leave-say.ts";

/** 剛剛刪掉了：什麼時候永久清除（null＝已經清掉了）。登出以後這一頁改成顯示它。 */
export const deleted = createStore<{ until: string | null } | null>(null);

export function DeleteMe() {
  return (
    <FormBlock title="刪除帳號" collapsible defaultOpen={false}>
      <Ask />
    </FormBlock>
  );
}
function Ask() {
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<LeaveKind | null>(null);
  const { data, fail, reload } = useApi<{ days: number }>("/id/me/leave");
  // 會員中心還是舊的（沒有這個功能）：只有立刻刪除
  const days = data?.days ?? (fail?.status === 404 ? 0 : null);
  if (days === null) return fail ? <ErrorLine message="現在讀不到刪除的設定" onRetry={() => void reload()} /> : <Loading />;
  const options = optionsOf(days);
  const kind = options.some((o) => o.key === pick) ? pick! : options[0]!.key;
  const now = options.find((o) => o.key === kind)!;
  const bye = async () => {
    if (!(await confirmDanger("刪除我的帳號", now.sure, now.button))) return;
    setBusy(true);
    try {
      const r = await api<{ until?: string | null }>("POST", "/id/me/delete", { ok: "ok", ...(kind === "now" ? { now: true } : {}) });
      deleted.set({ until: r.until ?? null });
    } catch (e) {
      flashText(errorText(e), "bad");
      return setBusy(false);
    }
    // 帳號已經沒有了：這台的登入也清掉。清不乾淨沒關係，憑證早就失效了
    await signOut().catch(() => undefined);
  };
  return (
    <>
      <View role="radiogroup" aria-label="怎麼刪除" style={{ gap: sp(10) }}>
        {options.map((o) => (
          <Option key={o.key} title={o.title} body={o.body} on={kind === o.key} onPress={() => setPick(o.key)} />
        ))}
      </View>
      <Text variant="callout">會清掉你的照片、安麗資料、登入方式，還有報名紀錄、看課紀錄、留言、清單、雲端檔案。繳作業、點餐…每一款寰宇 App 都一起刪。</Text>
      <Text variant="callout">{stayText}</Text>
      <Text variant="callout" tone="muted">
        只是想安靜一點：通知可以關掉，個人頁上的每一項都可以不公開，不用刪帳號。
      </Text>
      <Button variant="danger" icon="trash-outline" fullWidth label={now.button} loading={busy} onPress={() => void bye()} />
    </>
  );
}
function Option({ title, body, on, onPress }: { title: string; body: string; on: boolean; onPress: () => void }) {
  const { c, sp } = useTheme();
  return (
    <Press role="radio" aria-checked={on} label={title} onPress={onPress} squeeze="row" style={{ flexDirection: "row", gap: sp(10), padding: sp(12), borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.border, backgroundColor: c.surface }}>
      <Icon name={on ? "checkmark-circle" : "ellipse-outline"} size={26} color={on ? c.accent : c.textMuted} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text bold>{title}</Text>
        <Text variant="callout" tone="muted">
          {body}
        </Text>
      </View>
    </Press>
  );
}
/** 刪除完成。 */
export function Deleted({ until }: { until: string | null }) {
  return (
    <Screen title="帳號與登入" up="/">
      <EmptyState icon="checkmark-circle" title="你的帳號已經刪除了" body={doneText(until)} action={<Button label="回首頁" onPress={() => (deleted.set(null), go("/", "replace"))} />} />
    </Screen>
  );
}
