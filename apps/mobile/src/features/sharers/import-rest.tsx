import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Result = { at: string; system: string; total: number; created: string[]; failed: string[] };
const when = (iso: string) => new Date(iso).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });

/**
 * 一次性：不在中央人名簿、只存在行動大學教材裡的上台者名字，搬進中央人名簿並把系統填「寰宇」（中央 2026-12-16.4 第 87 項第 4 點）。
 * 沒搬之前這些人沒有系統資料，一律當非寰宇、相簿與課程清單不顯示。上台者管理頁最上面，只有超級管理員本人（寫人名簿要用他自己的登入）。
 */
export function ImportRestCard() {
  const st = useApi<{ result: Result | null; pending: string[] | null }>("/admin/sharers/import-rest");
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  if (!st.data) return null;
  const { result: r, pending } = st.data;
  const n = pending?.length ?? 0;
  if (r && !n) {
    return (
      <Section title="一次性：上台者搬進人名簿">
        <Card>
          <View style={{ gap: space.xs }}>
            <AppText variant="caption" tone="muted">{`已在 ${when(r.at)} 做過`}</AppText>
            <AppText variant="callout">{`搬進 ${r.created.length} 位（系統：${r.system}）${r.failed.length ? `，失敗 ${r.failed.length} 位` : ""}；目前沒有不在人名簿的上台者了。`}</AppText>
          </View>
        </Card>
      </Section>
    );
  }
  const run = async () => {
    if (!(await confirmDanger("搬進中央人名簿", `把 ${n} 位不在人名簿的上台者新增到中央人名簿，系統填「寰宇」。搬進去之後他們就會出現在相簿人物封面照與課程清單；若其中有人其實不是寰宇，之後在人名簿改他的系統即可。`, "開始"))) return;
    setBusy(true);
    try {
      const x = await api<{ result: Result }>("POST", "/admin/sharers/import-rest");
      flashText(x.result.failed.length ? `完成，但有 ${x.result.failed.length} 位沒搬成功` : `已搬進 ${x.result.created.length} 位`);
      st.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const names = pending ?? [];
  const shown = showAll ? names : names.slice(0, 20);
  return (
    <Section title="一次性：上台者搬進人名簿">
      <Card>
        <View style={{ gap: space.sm }}>
          {pending === null ? (
            <AppText variant="callout" tone="danger">讀不到會員中心的人名簿，請稍後再開這頁。</AppText>
          ) : (
            <>
              <AppText variant="callout">{`有 ${n} 位上台者只存在行動大學、不在中央人名簿，沒有系統資料，現在一律當作非寰宇（相簿與課程清單不顯示）。按「開始」把他們搬進人名簿，系統填「寰宇」。`}</AppText>
              <AppText variant="caption" tone="muted">{shown.join("、") + (names.length > shown.length ? "…" : "")}</AppText>
              {names.length > 20 ? <Button label={showAll ? "收起名單" : `看全部 ${names.length} 位`} variant="secondary" onPress={() => setShowAll(!showAll)} /> : null}
              {r?.failed.length ? <AppText variant="caption" tone="danger">{`上次沒搬成功：${r.failed.join("、")}`}</AppText> : null}
              <Button label="開始" loading={busy} disabled={busy || !n} onPress={() => void run()} />
            </>
          )}
        </View>
      </Card>
    </Section>
  );
}
