import { router } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { api, FM_NAME, FM_TRASH_DAYS, resolveUrl, type FileCoverStatus, type FileExpiring, type FileHome, type FileLogRow, type FileNoCover, type FileScan, type FileSimilarGroup, type FileTrashRow, type FileUsage, type FileUsageRow } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { coverFrom, remoteSrc } from "@/features/files/file-cover";
import { FileLogList } from "@/features/files/file-log";
import { sizeOf } from "@/features/files/file-util";
import { dateOnly } from "@/features/locker/locker-util";
import { canUseSuperPage } from "@/features/perm/access";
import { UploadProgress } from "@/features/uploads/upload-progress";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Icon, LoadingView, NoticeBox, Screen, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SafeImage as Image } from "@/ui/safe-image";

/**
 * 設定 › 檔案總管管理（杜杜龍 2026-12-19；超級管理員，或被分配「可以用」的人＝檔案總管的管理員）。
 * 三塊：統計（幾個檔案、佔多少、省多少）、舊檔盤點（把課程裡傳過的檔案收進來，內容一樣的只留一份）、回收桶（30 天內可還原；永久刪除要打 ok）。
 */
export default function FilesAdminScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/files");
  const home = useApi<FileHome>(ok ? "/files/home" : null);
  const trash = useApi<{ rows: FileTrashRow[] }>(ok ? "/files/admin/trash" : null);
  const scan = useApi<FileScan>(ok ? "/files/admin/scan" : null);
  // 第五批：快到期與已到期、操作紀錄（這兩塊讀不到不擋整頁）。
  const expiring = useApi<{ rows: FileExpiring[] }>(ok ? "/files/admin/expiring" : null);
  const log = useApi<{ rows: FileLogRow[]; next: number | null }>(ok ? "/files/admin/log" : null);
  // 第六批：用量統計、疑似重複（讀不到不擋整頁）。
  const usage = useApi<FileUsage>(ok ? "/files/admin/usage" : null);
  const similar = useApi<{ groups: FileSimilarGroup[] }>(ok ? "/files/admin/similar" : null);
  // 補做封面（杜杜龍 2026-12-19「做得到的先做」）：已經在課程檔案下載、但還沒有封面的檔案。
  const noCover = useApi<{ rows: FileNoCover[] }>(ok ? "/files/admin/no-cover" : null);
  // 背景封面（杜杜龍 2026-12-19「上傳後由系統在背景自動讀第一頁當封面」）：PowerPoint／Word／PDF 由雲端瀏覽器做，這裡看進度、可以叫它現在就做。
  const covers = useApi<FileCoverStatus>(ok ? "/files/admin/covers" : null);
  const [srv, setSrv] = useState<FileCoverStatus | null>(null);
  const [cov, setCov] = useState<{ at: number; total: number; made: number; miss: number } | null>(null);
  const [run, setRun] = useState<FileScan | null>(null);
  const [busy, setBusy] = useState(false);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有課程檔案下載的管理員可以使用" /></Screen>;
  if (!home.data || !trash.data || !scan.data) return <Screen header={false}>{home.error || trash.error || scan.error ? <ErrorView message={(home.error || trash.error || scan.error)!} onRetry={() => (home.reload(), trash.reload(), scan.reload())} /> : <LoadingView />}</Screen>;
  const st = run ?? scan.data;
  const stats = home.data.stats;
  const reloadAll = () => (home.reload(), trash.reload(), scan.reload(), expiring.reload(), log.reload(), usage.reload(), similar.reload());
  // 舊檔盤點：一批一批做（每批最多約 20 秒），做到沒有剩下為止；中途離開也沒關係，下次接著做。
  const startScan = async (retry = false) => {
    setBusy(true);
    try {
      let cur = await api<FileScan>("POST", "/files/admin/scan", { retry });
      setRun(cur);
      for (let guard = 0; cur.left > 0 && guard < 400; guard++) {
        const next = await api<FileScan>("POST", "/files/admin/scan", {});
        if (next.done === cur.done) break; // 沒有進展就停（避免空轉）
        cur = next;
        setRun(cur);
      }
      flashText(cur.left ? `先做到這裡，還有 ${cur.left} 個，請再按一次` : "舊檔盤點完成");
    } catch (e) {
      flashText((e as Error).message);
    }
    setBusy(false);
    reloadAll();
  };
  // 一個一個做：在這台瀏覽器裡分段讀檔（簡報只讀預覽圖那一小段，PDF、影片只讀開頭），做好就存回去；做不出來的（舊版 Office、瀏覽器讀不了的影片）跳過。
  const makeCovers = async () => {
    const rows = noCover.data?.rows ?? [];
    if (!rows.length) return;
    setBusy(true);
    let made = 0;
    let miss = 0;
    for (let i = 0; i < rows.length; i++) {
      setCov({ at: i, total: rows.length, made, miss });
      const r = rows[i]!;
      try {
        const url = resolveUrl(r.url);
        const info = await coverFrom(remoteSrc(url, r.bytes), r.name, r.mime, url);
        if (!info.cover) throw Error("做不出來");
        await api("PUT", `/locker/items/${r.id}/thumb?auto=1`, info.cover);
        if (info.pages || info.durationSec) await api("PUT", `/locker/items/${r.id}`, { pages: info.pages || undefined, durationSec: info.durationSec || undefined }).catch(() => undefined);
        made++;
      } catch {
        miss++;
      }
    }
    setCov({ at: rows.length, total: rows.length, made, miss });
    flashText(`補好 ${made} 個封面${miss ? `，${miss} 個做不出來（維持類型圖示）` : ""}`);
    setBusy(false);
    noCover.reload();
    home.reload();
  };
  // 現在就做：一批一批叫（每批約 20 秒、最多 3 份），做到沒有排隊或沒有進展為止；離開這頁也沒關係，排程會接著做。
  const runSrvCovers = async (retry = false) => {
    setBusy(true);
    let made = 0;
    let err = 0;
    try {
      for (let guard = 0, first = true; guard < 100; guard++, first = false) {
        const r = await api<FileCoverStatus & { made: number; err: number }>("POST", "/files/admin/covers", { retry: retry && first });
        made += r.made;
        err += r.err;
        setSrv(r);
        if ((!r.queued && !r.links) || (!r.made && !r.err)) break;
      }
      flashText(`背景封面做好 ${made} 份${err ? `，${err} 份沒成功` : ""}`);
    } catch (e) {
      flashText((e as Error).message);
    }
    setBusy(false);
    covers.reload();
    home.reload();
  };
  const restore = (ids: string[]) => api("POST", "/files/admin/trash/restore", { ids }).then(() => (flashText(`已還原 ${ids.length} 個檔案`), reloadAll()), (e: Error) => flashText(e.message));
  const purge = async (rows: FileTrashRow[]) => {
    if (!(await confirmDanger(rows.length === 1 ? `永久刪除「${rows[0]!.name}」？` : `永久刪除回收桶裡的 ${rows.length} 個檔案？`, "檔案本體、留言、讚、逐字稿與舊版本會一起刪除，分享出去的連結也會失效，無法復原。", "永久刪除"))) return;
    await api("POST", "/files/admin/trash/purge", { ids: rows.map((r) => r.id) }).then(() => (flashText("已永久刪除"), reloadAll()), (e: Error) => flashText(e.message));
  };
  return (
    <Screen header={false}>
      <Section title="統計">
        <Card>
          <AppText>共 <AppText style={{ fontWeight: "800" }}>{stats?.files ?? 0}</AppText> 個檔案，實際佔用 <AppText style={{ fontWeight: "800" }}>{sizeOf(stats?.bytes ?? 0) || "0"}</AppText>。</AppText>
          <AppText tone="muted">同一份內容只存一份：{stats?.saved ? `舊檔盤點發現的重複檔案共 ${sizeOf(stats.saved)}，收進來時沒有多佔空間。` : "目前還沒有發現重複的檔案。"}</AppText>
          <Button variant="secondary" label={`打開${FM_NAME}`} icon="folder-open-outline" onPress={() => router.push("/files" as never)} fullWidth />
        </Card>
      </Section>
      <Section title="用量統計">
        <Card>
          {usage.data ? (
            <>
              <AppText tone="muted">各分類、各品牌有幾個檔案、佔多少空間、被看了幾次。一個檔案掛好幾個品牌時，每個品牌都會算到；連結不佔空間。</AppText>
              <UsageTable title="分類" rows={usage.data.types} />
              <UsageTable title="品牌" rows={usage.data.brands} onOpen={(r) => router.push(`/files?brand=${encodeURIComponent(r.key || "none")}` as never)} />
              <AppText style={{ fontWeight: "700", marginTop: space.sm }}>近 30 天最多人看</AppText>
              {usage.data.top.length ? (
                usage.data.top.map((r, i) => (
                  <Pressable key={r.id} accessibilityRole="link" accessibilityLabel={`打開 ${r.name}`} onPress={() => router.push(`/f/${r.id}` as never)} style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                    <AppText tone="muted" style={{ width: 22, textAlign: "center" }}>{i + 1}</AppText>
                    <AppText numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{r.name}</AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>看 {r.views30} · 下載 {r.downloads30}</AppText>
                  </Pressable>
                ))
              ) : (
                <AppText tone="muted">近 30 天還沒有人看過檔案。</AppText>
              )}
            </>
          ) : (
            <AppText tone="muted">{usage.error ? "讀不到，請重新整理再試。" : "讀取中…"}</AppText>
          )}
        </Card>
      </Section>
      <Section title={`疑似重複（${similar.data?.groups.length ?? 0} 組）`}>
        <Card>
          <AppText tone="muted">內容完全一樣的檔案，上傳時就已經自動擋下、不會存第二份。這裡列的是內容不一樣、但看起來像同一份的：檔名一樣，或影片／聲音的長度一樣（常見於同一支影片轉檔過）。只是提醒，不會自動處理；點一下打開檔案，確認多餘的再自己刪除（會進回收桶）。</AppText>
          {similar.data?.groups.length ? (
            similar.data.groups.map((g, gi) => (
              <View key={gi} style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: 6 }}>
                <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>{g.label}</AppText>
                {g.items.map((r) => (
                  <Pressable key={r.id} accessibilityRole="link" accessibilityLabel={`打開 ${r.name}`} onPress={() => router.push(`/f/${r.id}` as never)} style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm, opacity: pressed ? 0.6 : 1 })}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <AppText numberOfLines={1} style={{ fontWeight: "600" }}>{r.name}</AppText>
                      <AppText variant="caption" tone="muted" numberOfLines={1}>{[sizeOf(r.bytes), dateOnly(r.createdAt), r.byName ? `${r.byName} 上傳` : ""].filter(Boolean).join(" · ")}</AppText>
                    </View>
                    <Icon name="chevron-forward" size={18} color={c.textMuted} />
                  </Pressable>
                ))}
              </View>
            ))
          ) : (
            <AppText tone="muted">{similar.error ? "讀不到，請重新整理再試。" : similar.data ? "目前沒有看起來重複的檔案。" : "讀取中…"}</AppText>
          )}
        </Card>
      </Section>
      <Section title="舊檔盤點">
        <Card>
          <AppText tone="muted">把課程裡已經上傳過的附件、教材檔案、聲音教材收進{FM_NAME}：內容一模一樣的只留一份，並記下每個檔案是哪些課程在用。</AppText>
          <NoticeBox text="不會動到課程：課程照常讀原本的檔案，原本的檔案也不會刪。收進來的檔案先設成「只有管理員」看得到，品牌照課程的品牌帶入，之後可以整批改。" />
          <AppText>課程裡共 <AppText style={{ fontWeight: "800" }}>{st.total}</AppText> 個檔案：已盤點 {st.done} 個（新收進來 {st.added} 個、重複 {st.dups} 個{st.savedBytes ? `，省下 ${sizeOf(st.savedBytes)}` : ""}），還沒盤點 {st.left} 個{st.failed ? `，${st.failed} 個沒有成功` : ""}。</AppText>
          {busy ? <UploadProgress label="盤點中…（可以離開這一頁，下次接著做）" pct={st.total ? Math.round((st.done / st.total) * 100) : null} /> : null}
          <Button label={st.left ? (st.done ? "接著盤點" : "開始盤點") : "已全部盤點完"} icon="search-outline" disabled={busy || !st.left} onPress={() => void startScan()} fullWidth />
          {/* 不能用的保持顯示、灰色：沒有失敗的檔案時「重試」是灰的。 */}
          <Button variant="secondary" label="把沒成功的再試一次" icon="refresh-outline" disabled={busy || !st.failed} onPress={() => void startScan(true)} fullWidth />
        </Card>
      </Section>
      <Section title="背景封面">
        <Card>
          <AppText tone="muted">PowerPoint（.pptx .ppsx）、Word（.docx）、PDF 上傳後，系統會在背景用雲端瀏覽器照原本排版畫第一頁當封面，不用手動按；舊檔案每 10 分鐘自動補幾份。新增的社群媒體、Canva 連結也在背景看內容分類。想馬上做可以按下面的按鈕。</AppText>
          {(() => {
            const v = srv ?? covers.data;
            return v ? <AppText>已做好 <AppText style={{ fontWeight: "800" }}>{v.done}</AppText> 份，排隊中 {v.queued} 份{v.failed ? `，${v.failed} 份做不出來` : ""}{v.links ? `；連結類型判斷中 ${v.links} 個` : ""}。</AppText> : <AppText tone="muted">{covers.error ? "讀不到，請重新整理再試。" : "讀取中…"}</AppText>;
          })()}
          {busy && srv ? <UploadProgress label="背景封面製作中…（可以離開這一頁，排程會接著做）" pct={null} /> : null}
          <Button label={(srv ?? covers.data)?.queued || (srv ?? covers.data)?.links ? "現在就做" : "全部都做好了"} icon="image-outline" disabled={busy || !((srv ?? covers.data)?.queued || (srv ?? covers.data)?.links)} onPress={() => void runSrvCovers()} fullWidth />
          {/* 不能用的保持顯示、灰色：沒有失敗的時候是灰的。 */}
          <Button variant="secondary" label="失敗的再試一次" icon="refresh-outline" disabled={busy || !(srv ?? covers.data)?.failed} onPress={() => void runSrvCovers(true)} fullWidth />
        </Card>
      </Section>
      <Section title={`補做封面（${noCover.data?.rows.length ?? 0}）`}>
        <Card>
          <AppText tone="muted">PowerPoint、Word、PDF 以外的格式（影片、圖片、Keynote 等）：新上傳的會自動做封面；之前收進來、還沒有封面的，按一下就用這台電腦／手機的瀏覽器補做（只讀需要的那一小段，不用整個下載）。舊版 Office（.doc、.xls、.ppt）和瀏覽器讀不了的影片做不出來，會維持類型圖示。</AppText>
          {Platform.OS !== "web" ? <NoticeBox text="補做封面要在網頁版（瀏覽器）操作，App 裡沒辦法做。" /> : null}
          {cov && busy ? <UploadProgress label={`補做封面中…（${cov.at + 1}/${cov.total}，請留在這一頁）`} pct={Math.round((cov.at / cov.total) * 100)} /> : null}
          {cov && !busy ? <AppText>上次補好 {cov.made} 個{cov.miss ? `，${cov.miss} 個做不出來` : ""}。</AppText> : null}
          <Button label={noCover.data?.rows.length ? `補做 ${noCover.data.rows.length} 個封面` : "全部都有封面了"} icon="image-outline" disabled={busy || Platform.OS !== "web" || !noCover.data?.rows.length} onPress={() => void makeCovers()} fullWidth />
        </Card>
      </Section>
      <Section title={`快到期與已到期（${expiring.data?.rows.length ?? 0}）`}>
        <Card>
          <AppText tone="muted">有設到期日的素材：已經過期的，和 30 天內會到期的。過期後一般會員就看不到（管理員照樣看得到）；點一下可以打開檔案，在「設定 › 到期日」延長或取消。</AppText>
          {expiring.data?.rows.length ? (
            expiring.data.rows.map((r) => (
              <Pressable key={r.id} accessibilityRole="link" accessibilityLabel={`打開 ${r.name}`} onPress={() => router.push(`/f/${r.id}` as never)} style={({ pressed }) => ({ minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                <Icon name={r.expired ? "hourglass" : "hourglass-outline"} size={22} color={r.expired ? c.danger : c.accent} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText numberOfLines={1} style={{ fontWeight: "600" }}>{r.name}</AppText>
                  <AppText variant="caption" numberOfLines={1} style={{ color: r.expired ? c.danger : c.textMuted }}>{r.expired ? `已過期 ${-r.daysLeft} 天（${r.expireOn}）` : r.daysLeft === 0 ? `今天到期（${r.expireOn}）` : `還有 ${r.daysLeft} 天到期（${r.expireOn}）`}</AppText>
                </View>
                <Icon name="chevron-forward" size={18} color={c.textMuted} />
              </Pressable>
            ))
          ) : (
            <AppText tone="muted">{expiring.error ? "讀不到，請重新整理再試。" : "目前沒有快到期或已過期的素材。"}</AppText>
          )}
        </Card>
      </Section>
      <Section title={`回收桶（${trash.data.rows.length}）`}>
        <Card>
          <AppText tone="muted">刪除的檔案會先放在這裡 {FM_TRASH_DAYS} 天，期間可以還原（編號、分享網址、留言、逐字稿都還在）；時間到了自動永久刪除。</AppText>
          {trash.data.rows.length ? (
            <>
              {trash.data.rows.map((r) => (
                <View key={r.id} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.border }}>
                  <View style={{ width: 48, height: 48, borderRadius: radius.sm, overflow: "hidden", backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
                    {r.thumbUrl ? <Image source={{ uri: resolveUrl(r.thumbUrl) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : <Icon name="document-outline" size={22} color={c.textMuted} />}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText numberOfLines={1} style={{ fontWeight: "600" }}>{r.name}</AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>{[sizeOf(r.bytes), `${r.byName} 刪除`, `${dateOnly(r.purgeAt)} 自動清除`].filter(Boolean).join(" · ")}</AppText>
                  </View>
                  <Button variant="secondary" label="還原" onPress={() => void restore([r.id])} />
                  <Button variant="cancel" label="刪除" onPress={() => void purge([r])} />
                </View>
              ))}
              <Button variant="cancel" label="清空回收桶（永久刪除）" icon="trash-outline" onPress={() => void purge(trash.data!.rows)} fullWidth />
            </>
          ) : (
            <AppText tone="muted">回收桶是空的。</AppText>
          )}
        </Card>
      </Section>
      <Section title="操作紀錄">
        <Card>
          <AppText tone="muted">誰在什麼時候上傳、改名、改誰看得到、換新版、刪除、還原。紀錄只能看，不能修改或刪除（檔案被永久刪除後紀錄仍然留著）。</AppText>
          {log.data ? <FileLogList key={log.data.rows[0]?.id ?? 0} initial={log.data} /> : <AppText tone="muted">{log.error ? "讀不到，請重新整理再試。" : "讀取中…"}</AppText>}
        </Card>
      </Section>
    </Screen>
  );
}

/** 用量統計的一張小表：名稱｜幾個｜大小｜觀看。onOpen 有給＝整列可以點。 */
function UsageTable({ title, rows, onOpen }: { title: string; rows: FileUsageRow[]; onOpen?: (r: FileUsageRow) => void }) {
  const { c } = useTheme();
  const cell = { width: 64, textAlign: "right" as const };
  return (
    <View style={{ marginTop: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingBottom: 4 }}>
        <AppText style={{ flex: 1, fontWeight: "700" }}>{title}</AppText>
        <AppText variant="caption" tone="muted" style={{ width: 44, textAlign: "right" }}>個數</AppText>
        <AppText variant="caption" tone="muted" style={cell}>大小</AppText>
        <AppText variant="caption" tone="muted" style={cell}>觀看</AppText>
      </View>
      {rows.length ? (
        rows.map((r) => {
          const row = (
            <>
              <AppText numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{r.name}</AppText>
              <AppText variant="caption" numberOfLines={1} style={{ width: 44, textAlign: "right" }}>{r.files}</AppText>
              <AppText variant="caption" numberOfLines={1} style={cell}>{sizeOf(r.bytes) || "0"}</AppText>
              <AppText variant="caption" numberOfLines={1} style={cell}>{r.views}</AppText>
            </>
          );
          const st = { minHeight: 40, flexDirection: "row" as const, alignItems: "center" as const, gap: space.sm, borderTopWidth: 1, borderTopColor: c.border };
          return onOpen ? (
            <Pressable key={r.key || "none"} accessibilityRole="link" accessibilityLabel={`打開 ${r.name}`} onPress={() => onOpen(r)} style={({ pressed }) => [st, { opacity: pressed ? 0.6 : 1 }]}>{row}</Pressable>
          ) : (
            <View key={r.key} style={st}>{row}</View>
          );
        })
      ) : (
        <AppText tone="muted">還沒有檔案。</AppText>
      )}
    </View>
  );
}
