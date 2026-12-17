import { router } from "expo-router";
import { Pressable, View } from "react-native";
import type { TrAudioStats } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Screen, Section } from "@/ui";

/**
 * 設定 › 逐字稿音檔容量（杜杜龍 2026-12-17，只有超級管理員；只能看）：逐字稿用到的聲音檔佔多少雲端空間。
 * 永久保存＝從 YouTube 取得的聲音檔（永遠不刪：縮小畫面背景播放、之後再分析說話人都用它）；暫存＝轉文字時的暫存檔（轉完就刪）。
 */
const size = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);
const dur = (s: number) => (s <= 0 ? "長度不明" : s >= 3600 ? `${Math.floor(s / 3600)} 小時 ${Math.round((s % 3600) / 60)} 分` : `${Math.max(1, Math.round(s / 60))} 分鐘`);

function Bar({ value, total, color }: { value: number; total: number; color: string }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="progressbar" style={{ height: 12, borderRadius: 6, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
      <View style={{ width: `${Math.min(100, total > 0 ? Math.max(value > 0 ? 1 : 0, (value / total) * 100) : 0)}%`, height: "100%", backgroundColor: color }} />
    </View>
  );
}
function Row({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.sm }}>
        <AppText style={{ flexShrink: 1 }}>{label}</AppText>
        <AppText style={{ fontWeight: "700" }}>{value}</AppText>
      </View>
      {note ? <AppText variant="caption" tone="muted">{note}</AppText> : null}
    </View>
  );
}

export default function TrAudioScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/tr-audio");
  const { data, error, reload } = useApi<TrAudioStats>(ok ? "/admin/tr-audio" : null);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;

  const { kept, temp, r2, price } = data;
  const tempBytes = temp.partBytes + temp.batchBytes;
  const total = kept.bytes + tempBytes;
  const freeBytes = price.freeGb * 1024 ** 3;
  const known = kept.files.filter((f) => f.seconds > 0);
  const knownBytes = known.reduce((a, f) => a + f.bytes, 0);
  const knownHours = known.reduce((a, f) => a + f.seconds, 0) / 3600;
  const perHour = knownHours > 0 ? knownBytes / knownHours : 0;
  const maxMonth = Math.max(1, ...kept.byMonth.map((m) => m.bytes));
  const diff = r2 ? Math.abs(r2.keptBytes - kept.bytes) > 1024 * 1024 || r2.keptCount !== kept.count : false;
  const JOB: Record<string, string> = { queued: "排隊中", working: "轉換中", paused: "暫停（之後自動接著做）", failed: "失敗", done: "已完成" };
  return (
    <Screen header={false}>
      {/* Line儲存櫃逐字稿進度（杜杜龍 2026-12-17：後台要看得到哪個檔案正在轉、轉到哪） */}
      <Section title="Line儲存櫃逐字稿（統計與清單）">
        <Card>
          {data.jobSum ? <AppText tone="muted">已完成 {data.jobSum.done} 個・進行中 {data.jobSum.running} 個・失敗或暫停 {data.jobSum.failed} 個・共轉好 {data.jobSum.minutes} 分鐘</AppText> : null}
          {data.jobs?.length ? (
            data.jobs.map((j) => (
              <Pressable key={j.itemId} accessibilityRole="link" accessibilityLabel={`打開 ${j.name}`} onPress={() => router.push(`/f/${j.itemId}` as never)} style={{ gap: 4, paddingVertical: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.sm }}>
                  <AppText numberOfLines={1} style={{ flex: 1, fontWeight: "700" }}>{j.name || j.itemId}</AppText>
                  <AppText style={{ fontWeight: "700", color: j.status === "failed" ? c.danger : j.status === "done" ? c.textMuted : c.accentText }}>{JOB[j.status] ?? j.status}</AppText>
                </View>
                {j.status === "done" ? null : <Bar value={j.done} total={Math.max(1, j.total)} color={j.status === "failed" ? c.danger : c.accent} />}
                <AppText variant="caption" tone="muted">{[j.owner, `${j.done} / ${j.total || "?"} 分鐘`, j.tries ? `已重試 ${j.tries} 次` : "", `最後動靜 ${j.updatedAt.slice(5, 16).replace("T", " ")}（世界標準時間）`].filter(Boolean).join("・")}</AppText>
                {j.note ? <AppText variant="caption" style={{ color: j.status === "failed" ? c.danger : c.textMuted }}>{j.note}</AppText> : null}
              </Pressable>
            ))
          ) : (
            <AppText tone="muted">目前沒有儲存櫃的逐字稿工作。</AppText>
          )}
          <Button variant="secondary" label="重新整理進度" icon="refresh-outline" onPress={reload} fullWidth />
        </Card>
      </Section>

      <Section title="目前佔用">
        <Card>
          <AppText variant="display">{size(total)}</AppText>
          <AppText tone="muted">逐字稿聲音檔合計（{kept.count} 個永久保存{temp.partCount + temp.batchCount ? `＋${temp.partCount + temp.batchCount} 個暫存` : ""}）</AppText>
          <Bar value={total} total={freeBytes} color={c.accent} />
          <AppText variant="caption" tone="muted">佔全站雲端儲存每月免費額度 {price.freeGb} GB 的 {((total / freeBytes) * 100).toFixed(2)}%。免費額度是全站所有檔案（圖片、文件、影片…）一起算；超過後每 GB 每月約 {price.usdPerGb} 美元，這些聲音檔單獨算約每月 {((total / 1024 ** 3) * price.usdPerGb).toFixed(3)} 美元。</AppText>
        </Card>
      </Section>

      <Section title="分類">
        <Card>
          <Row label="永久保存的 YouTube 聲音檔" value={size(kept.bytes)} note={`${kept.count} 個、共 ${dur(kept.seconds)}。永遠不刪：縮小畫面時背景播放、之後再分析說話人都用這一份。`} />
          <Bar value={kept.bytes} total={total} color={c.accent} />
          <Row label="轉文字時的暫存檔" value={size(tempBytes)} note={`儲存櫃上傳的聲音段 ${temp.partCount} 個（${size(temp.partBytes)}）、批次下載暫存 ${temp.batchCount} 個（${size(temp.batchBytes)}）。轉完就自動刪掉，正常應該接近 0；一直不是 0 代表有工作卡住。`} />
          <Bar value={tempBytes} total={total} color="#E0A91A" />
          <AppText variant="caption" tone="muted">不算在這裡的：直接上傳的音檔教材、儲存櫃裡的影片與音檔本身（那是檔案本身，請看「儲存空間管理」）；Mux 影片的純聲音檔存在 Mux，不佔我們的空間。</AppText>
        </Card>
      </Section>

      <Section title="推估">
        <Card>
          {perHour > 0 ? (
            <>
              <Row label="平均每 1 小時聲音" value={size(perHour)} note={`依 ${known.length} 個知道長度的檔案算出來。`} />
              <Row label="每 100 小時大約" value={size(perHour * 100)} />
              <Row label="免費額度 10 GB 大約可放" value={`${Math.round(freeBytes / perHour)} 小時`} note="假設全站沒有其他檔案；實際要扣掉圖片、文件等已經用掉的空間。" />
            </>
          ) : (
            <AppText tone="muted">還沒有知道長度的聲音檔，暫時無法推估每小時佔多少。</AppText>
          )}
        </Card>
      </Section>

      <Section title="每個月新增">
        <Card>
          {kept.byMonth.length ? kept.byMonth.map((m) => (
            <View key={m.month} style={{ gap: 2 }}>
              <Row label={m.month} value={`${size(m.bytes)}（${m.count} 個）`} />
              <Bar value={m.bytes} total={maxMonth} color={c.accent} />
            </View>
          )) : <AppText tone="muted">還沒有資料。</AppText>}
        </Card>
      </Section>

      <Section title={`最大的檔案（前 ${Math.min(30, kept.files.length)} 個）`}>
        <Card>
          {kept.files.length ? kept.files.slice(0, 30).map((f) => (
            <View key={f.videoId} style={{ gap: 2, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: c.border }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.sm }}>
                <AppText numberOfLines={2} style={{ flex: 1, fontWeight: "600" }}>{f.title || `YouTube 影片 ${f.videoId}`}</AppText>
                <AppText style={{ fontWeight: "700" }}>{size(f.bytes)}</AppText>
              </View>
              <AppText variant="caption" tone="muted" numberOfLines={2}>{[f.where || "找不到對應的教材（可能已刪除）", dur(f.seconds), f.createdAt.slice(0, 10)].filter(Boolean).join("・")}</AppText>
            </View>
          )) : <AppText tone="muted">還沒有保存任何 YouTube 聲音檔。</AppText>}
        </Card>
      </Section>

      {r2 ? (
        <NoticeBox tone={diff ? "warning" : "info"} text={diff ? `對帳不一致：雲端實際有 ${r2.keptCount} 個檔、${size(r2.keptBytes)}，紀錄是 ${kept.count} 個、${size(kept.bytes)}。可能有下載到一半的檔案，請把這個畫面截圖給 AI 查。` : `已和雲端實際檔案對帳：${r2.keptCount} 個、${size(r2.keptBytes)}，和紀錄一致${r2.truncated ? "（檔案太多，只掃了前 10000 個）" : ""}。`} />
      ) : null}
    </Screen>
  );
}
