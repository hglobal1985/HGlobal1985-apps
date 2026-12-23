import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { api, type MonthlyPreview, type MonthlyStatus, type RecWho } from "@/api/client";
import { dateTime } from "@/features/format";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, NoticeBox, SegmentTabs } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { LoadingLadybug } from "@/ui/loading-ladybug";
import { MailFrame } from "./mail-frame";

const WHO: { key: RecWho; label: string }[] = [
  { key: "biz", label: "寰宇" },
  { key: "con", label: "消費者" },
  { key: "non", label: "非安麗" },
];

/** 每月學習報告的寄送狀況、預覽、寄給自己看（通知寄送設定頁；杜杜龍 2026-12-23）。 */
export function MonthlyTools() {
  const { height } = useWindowDimensions();
  const { data } = useApi<MonthlyStatus>("/admin/monthly-report");
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState<RecWho>("biz");
  const [mail, setMail] = useState<MonthlyPreview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async (w: RecWho) => {
    setWho(w);
    setOpen(true);
    setMail(null);
    setErr(null);
    try {
      setMail(await api<MonthlyPreview>("GET", `/admin/monthly-report/preview?who=${w}`));
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const send = async () => {
    setBusy(true);
    try {
      await api("POST", `/admin/monthly-report/test?who=${who}`, {});
      flashText("已寄出，請到信箱看");
    } catch (e) {
      flashText((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <View style={{ gap: space.sm }}>
      {data?.nextAt ? <AppText variant="callout">下一次：{dateTime(data.nextAt)}</AppText> : null}
      {data?.month ? (
        <AppText variant="caption" tone="muted">
          {`${Number(data.month.slice(5))} 月的報告：已寄 ${data.sent} 封${data.wait ? `、等著寄 ${data.wait}` : ""}${data.skip ? `、不用寄 ${data.skip}` : ""}${data.fail ? `、失敗 ${data.fail}` : ""}；從信裡回到 App ${data.back} 人。`}
        </AppText>
      ) : null}
      {data?.off ? <AppText variant="caption" tone="muted">{`有 ${data.off} 位會員自己關掉這封信。`}</AppText> : null}
      <Button variant="secondary" icon="eye-outline" label="看看信長什麼樣子" onPress={() => void load(who)} />
      {open ? (
        <BottomSheet onClose={() => setOpen(false)}>
          <View style={{ gap: space.sm }}>
            <AppText variant="headline">用你自己上個月的資料試做</AppText>
            <SegmentTabs options={WHO} value={who} onChange={(w) => void load(w)} />
            {err ? <NoticeBox tone="danger" text={err} /> : null}
            {mail ? (
              <>
                <AppText variant="caption" tone="muted">{`標題：${mail.subject}`}</AppText>
                <MailFrame html={mail.html} height={Math.max(260, Math.round(height * 0.52))} />
              </>
            ) : err ? null : (
              <View style={{ height: Math.max(260, Math.round(height * 0.52)), justifyContent: "center" }}>
                <LoadingLadybug />
              </View>
            )}
            <Button icon="mail-outline" label="寄一封給我自己" loading={busy} disabled={busy || !mail} onPress={() => void send()} fullWidth />
          </View>
        </BottomSheet>
      ) : null}
    </View>
  );
}
