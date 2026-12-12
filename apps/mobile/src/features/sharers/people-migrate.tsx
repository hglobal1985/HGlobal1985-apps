import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Migration = {
  at: string;
  backup: string;
  backupRows: number;
  total: number;
  created: number;
  updated: number;
  skippedBound: number;
  skippedAlready: number;
  failed: { name: string; field: string; reason: string; message: string }[];
  clearedAt?: string | null;
};
const LABEL: Record<string, string> = { legal: "真實姓名", title: "職稱", rank: "獎銜", system: "系統", center: "中心", plat: "上手白金", diam: "上手鑽石", amg: "會後會小組白金領導人", join: "加入安麗年份", aliases: "其他寫法", displayName: "名字", nonAmway: "非 Amway 會員" };
const when = (iso: string) => new Date(iso).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });

/**
 * 非會員人名簿一次性搬家（串接指令 2026-12-11.7 六、74；杜杜龍 2026-12-11）：上台者管理頁最上面，只有超級管理員本人。
 * ①「開始搬家」：後端先把本地 sharer_defaults 備份到儲存空間（R2，每週備份格式），再用你的登入匯入中央人名簿；已綁定會員的跳過。
 * ② 搬完列出結果與失敗清單（名字、哪個欄位、原因）；有失敗可以修正後「再搬一次」（只補還沒搬的）。
 * ③ 確認畫面都正確後，才按「清掉本地舊資料」（打字輸入 ok）；清掉後只讀中央人名簿。全部完成、沒有失敗就不再顯示這張卡。
 */
export function PeopleMigrateCard() {
  const st = useApi<{ migration: Migration | null; localRows: number }>("/admin/sharers/people-migration");
  const [busy, setBusy] = useState<"import" | "clear" | null>(null);
  const d = st.data;
  if (!d) return null;
  const m = d.migration;
  if (!m && !d.localRows) return null;
  if (m && (m.clearedAt || !d.localRows) && !m.failed.length) return null;
  const run = async () => {
    const title = m ? "再搬一次" : "搬到人名簿";
    const body = m
      ? "把還沒搬成功的上台者再匯入一次人名簿（已經搬好的不會重複）。會先再備份一次。"
      : `把 ${d.localRows} 位非會員上台者的基本資料搬到會員中心的「非會員人名簿」，之後全生態系共用同一份。會先備份一份到儲存空間；已綁定會員的會跳過。`;
    if (!(await confirmDanger(title, body, "開始"))) return;
    setBusy("import");
    try {
      const r = await api<{ migration: Migration }>("POST", "/admin/sharers/people-import");
      flashText(r.migration.failed.length ? `搬好了，但有 ${r.migration.failed.length} 位失敗，請看清單` : "搬家完成");
      st.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const clear = async () => {
    if (!(await confirmDanger("清掉本地舊資料", `確認人物頁、人物清單顯示的獎銜、中心、職稱都正確後才清。清掉本地的 ${d.localRows} 筆舊資料後，只讀會員中心的人名簿（搬家前已備份）。`, "清掉"))) return;
    setBusy("clear");
    try {
      await api("POST", "/admin/sharers/people-clear-local");
      flashText("已清掉本地舊資料");
      st.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section title="非會員人名簿（搬家）">
      <Card style={{ gap: space.xs }}>
        {!m ? (
          <AppText>{`非會員上台者的基本資料改存在會員中心的「非會員人名簿」。本地還有 ${d.localRows} 筆舊資料，按下面的按鈕搬過去（會先備份）。`}</AppText>
        ) : (
          <AppText>{`${when(m.at)} 已搬家：共 ${m.total} 位，新增 ${m.created}、更新 ${m.updated}${m.skippedBound ? `、已綁定會員跳過 ${m.skippedBound}` : ""}${m.skippedAlready ? `、已在人名簿跳過 ${m.skippedAlready}` : ""}${m.failed.length ? `、失敗 ${m.failed.length}` : ""}。備份 ${m.backupRows} 筆。`}</AppText>
        )}
        {m?.failed.length ? (
          <View style={{ gap: 2 }}>
            <AppText variant="callout" style={{ fontWeight: "700" }}>失敗的上台者（修正後可以再搬一次）</AppText>
            {m.failed.map((f, i) => (
              <AppText key={`${f.name}:${i}`} variant="caption" tone="muted">{`${f.name}${f.field ? `｜${LABEL[f.field] ?? f.field}` : ""}｜${f.message || f.reason}`}</AppText>
            ))}
          </View>
        ) : null}
        {!m || m.failed.length ? <Button label={m ? "再搬一次（只補還沒搬的）" : "開始搬家"} icon="cloud-upload-outline" loading={busy === "import"} disabled={!!busy} onPress={() => void run()} fullWidth /> : null}
        {m && !m.clearedAt && d.localRows ? <Button variant="danger" label="清掉本地舊資料" icon="trash-outline" loading={busy === "clear"} disabled={!!busy} onPress={() => void clear()} fullWidth /> : null}
      </Card>
    </Section>
  );
}
