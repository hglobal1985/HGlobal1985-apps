import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Part = { total: number; changed: number; already: number; failed: string[] };
type Result = { at: string; retriedAt?: string; system: string; members: Part; people: Part };
const when = (iso: string) => new Date(iso).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });

/**
 * 一次性：全部已註冊會員＋全部人名簿上台者的系統設成寰宇（杜杜龍 2026-12-15「只有這一次」）。上台者管理頁最上面，只有超級管理員本人。
 * 按「開始」要打字輸入 ok；做完顯示結果（改了幾位、原本就是、失敗名單），之後不能再做第二次。改之前的原值存在 ui_settings 的 hg_system_once_backup。
 */
export function HgSystemOnceCard() {
  const st = useApi<{ result: Result | null }>("/admin/sharers/hg-system-once");
  const [busy, setBusy] = useState(false);
  if (!st.data) return null;
  const r = st.data.result;
  const failed = r ? r.members.failed.length + r.people.failed.length : 0;
  const run = async () => {
    if (failed) {
      if (!(await confirmDanger("補做沒改成功的人", `上次有 ${failed} 位因為會員中心太忙沒改成功。再試一次，只會改到還不是寰宇的人，已經改好的不會重複改。`, "補做"))) return;
    } else if (!(await confirmDanger("全部設成系統「寰宇」", "把全部已註冊會員、全部人名簿上台者的「系統」都改成寰宇（原本就是的跳過）。只做這一次；會員中心會通知被改到的會員。改之前會先記下每個人原本的系統。", "開始"))) return;
    setBusy(true);
    try {
      const x = await api<{ result: Result }>("POST", "/admin/sharers/hg-system-once");
      const bad = x.result.members.failed.length + x.result.people.failed.length;
      flashText(bad ? `完成，但有 ${bad} 位沒改成功，請看清單` : "全部設成寰宇了");
      st.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const part = (label: string, p: Part) => (
    <View style={{ gap: 2 }}>
      <AppText variant="callout">{`${label}：共 ${p.total} 位，改成寰宇 ${p.changed} 位，原本就是 ${p.already} 位${p.failed.length ? `，失敗 ${p.failed.length} 位` : ""}`}</AppText>
      {p.failed.length ? <AppText variant="caption" tone="danger">{`沒改成功：${p.failed.join("、")}`}</AppText> : null}
    </View>
  );
  return (
    <Section title="一次性：全部設成系統「寰宇」">
      <Card>
        <View style={{ gap: space.sm }}>
          {r ? (
            <>
              <AppText variant="caption" tone="muted">{`已在 ${when(r.at)} 做過（只能做一次）${r.retriedAt ? `；${when(r.retriedAt)} 補做過` : ""}`}</AppText>
              {part("已註冊會員", r.members)}
              {part("人名簿上台者", r.people)}
              {failed ? (
                <>
                  <AppText variant="caption" tone="muted">沒改成功的原因：429＝會員中心一次收到太多修改、暫時擋下，不是資料有問題。按下面的鈕會放慢速度再試一次。</AppText>
                  <Button label={`補做沒改成功的 ${failed} 位`} loading={busy} disabled={busy} onPress={() => void run()} />
                </>
              ) : null}
            </>
          ) : (
            <>
              <AppText variant="callout">把全部已註冊會員、全部人名簿上台者的系統都改成「寰宇」。只做這一次，之後新註冊的會員照規則判斷。</AppText>
              <Button label="開始" loading={busy} disabled={busy} onPress={() => void run()} />
            </>
          )}
        </View>
      </Card>
    </Section>
  );
}
