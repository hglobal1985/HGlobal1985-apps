import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { api, LOCKER_NAME, type LockerMine } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { QrCode } from "@/features/invite-button";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, ErrorView, LoadingLadybug, NoticeBox, UpgradingView } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { LockerBody } from "./locker-body";
import { LockerNumberGate } from "./locker-number-gate";
import { LockerForever, LockerQualify } from "./locker-quota";
import { openExternal } from "./locker-util";
import { saveLockerSnap, warmLocker } from "./locker-snap";

/**
 * 「我 › Line儲存櫃」（杜杜龍 2026-12-11）：
 * ①還沒綁定 LINE（不論獎銜夠不夠、也不論問不問得到資格；杜杜龍 2026-12-18：「還沒綁定的人一進來第一個看到的就是加好友的紅色按鈕」）：
 *   兩個步驟一次只顯示一步（加官方帳號好友 → 在 LINE 點官方帳號回覆的綁定連結；杜杜龍 2026-12-15：會員、非會員一律按連結綁定，不再傳會員編號）；
 *   綁好後這裡幾秒內自動換成②或③。獎銜還沒到門檻的人，綁定步驟「下面」才接著說明獎銜到了才開始存檔＋資格表。
 * ②自己的儲存櫃（白金以上自動有）；LINE 傳進來一律放自己的（共同協作者 2026-12-16 已永久移除）。
 * ③已綁定、但獎銜還沒到門檻：顯示「LINE 已綁定」＋資格表＋「解除 LINE 綁定」（他們沒有儲存櫃設定 ⚙ 可以解除）。
 * ④已綁定、還不知道資格（`eligibleUnsure`＝會員中心一時沒回應）：不可以顯示資格表；顯示讀取中、每 4 秒自動再問，問到就換成②或③。
 *   超過 12 秒還問不到才顯示「網站正在升級中」。
 * 目前看哪個儲存櫃、哪個資料夾記在網址（?lo=、?lf=），瀏覽器上一頁可以退回上一層。
 */
export function LockerPanel() {
  const { member } = useSession();
  const lay = useLayout();
  const { c } = useTheme();
  // 秒開（杜杜龍 2026-12-16）：先放上次的資料、同時預先抓自己的儲存櫃內容（一定要在 useApi 之前）。
  useState(() => member && warmLocker(member.sub));
  const { data, error, loading, reload } = useApi<LockerMine>("/locker/mine");
  // 只記「確定符合資格」的狀態（杜杜龍 2026-12-18）：資格不符或還不知道的不記，下次進來才不會先閃出舊的資格表。
  useEffect(() => void (member && data?.eligible && saveLockerSnap(member.sub, "/locker/mine", data)), [data, member?.sub]); // eslint-disable-line react-hooks/exhaustive-deps
  const { lf } = useLocalSearchParams<{ lf?: string }>();
  const [, setBusy] = useState(false);
  const [wiz, setWiz] = useState(1);
  const linked = (data?.lines.length ?? 0) > 0;
  // 解除綁定過、仍是好友（杜杜龍 2026-12-16 建議二）：直接從第 2 步「取連結」開始，不用再按加好友。
  useEffect(() => void (data?.lineFriend && setWiz(2)), [!!data?.lineFriend]); // eslint-disable-line react-hooks/exhaustive-deps
  const unsure = !!data?.eligibleUnsure;
  const eligible = !!data?.eligible;
  const configured = !!data?.configured;
  // 自動再看一次（畫面不用離開再回來）：
  // ①還不知道資格（會員中心一時沒回應）：每 4 秒再問，問到就換成正確的畫面（杜杜龍 2026-12-18）。
  // ②還沒綁定（不論獎銜）：每 4 秒看一次綁好了沒（在 LINE 點了綁定連結、登入完成後，這裡幾秒內自動換畫面）。
  // ③已綁定、獎銜還沒到門檻：每 20 秒再問一次（剛補好獎銜、剛通過審核的人，不用離開這一頁就會換成儲存櫃）。
  const pollMs = !data ? 0 : unsure || (!linked && configured) ? 4000 : !eligible ? 20_000 : 0;
  useEffect(() => {
    if (!pollMs) return;
    const t = setInterval(reload, pollMs);
    return () => clearInterval(t);
  }, [pollMs]); // eslint-disable-line react-hooks/exhaustive-deps
  // 還不知道資格超過 12 秒：改顯示「網站正在升級中」（仍然每 4 秒自動再問）。
  const [unsureLong, setUnsureLong] = useState(false);
  useEffect(() => {
    if (!unsure) {
      setUnsureLong(false);
      return;
    }
    const t = setTimeout(() => setUnsureLong(true), 12_000);
    return () => clearTimeout(t);
  }, [unsure]);
  // 打開和官方帳號的聊天室，訊息框先填好「綁定」：按送出，官方帳號就會回綁定連結（回覆訊息不花額度）。
  const askLink = () => {
    const id = (data?.addFriendUrl ?? "").split("/").pop() ?? "";
    openExternal(`https://line.me/R/oaMessage/${id}/?${encodeURIComponent("綁定")}`);
  };
  if (error && !data) return <ErrorView compact message={error} onRetry={reload} />;
  if (!data || !member) return loading ? <LoadingLadybug /> : null;
  const mineOk = !!data.locker;
  // 共同協作者已永久移除（杜杜龍 2026-12-16）：只有自己的儲存櫃。
  const owner = mineOk ? member.sub : "";
  const bound = data.lines.length > 0;
  const act = async (job: () => Promise<LockerMine | unknown>, ok: string) => {
    setBusy(true);
    try {
      await job();
      flashText(ok);
      reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const unbind = async () => {
    if (!(await confirmSheet({ title: "解除 LINE 綁定？", message: "解除後，用 LINE 傳的東西不會再存進儲存櫃（已經存好的檔案不受影響）。之後可以再綁定。", confirmLabel: "解除綁定", danger: true }))) return;
    await act(() => api("DELETE", "/line/bind"), "已解除綁定");
  };
  // 第一次使用：先確認（或填寫）會員編號，儲存櫃網址要用它（杜杜龍 2026-12-12）。確認前不顯示其他內容。
  if (data.locker && data.codeOk === false) return <LockerNumberGate onDone={reload} />;
  // 「我已了解」規則確認步驟已移除（杜杜龍 2026-12-16）：直接進儲存櫃，規則改到右上角齒輪「儲存櫃設定」裡自己看。
  return (
    <View style={{ gap: space.md }}>
      {!data.configured ? <NoticeBox tone="warning" text={`${LOCKER_NAME}的 LINE 官方帳號還在設定中，暫時收不到 LINE 傳來的檔案。`} /> : null}
      {/* 已綁定但還不是官方帳號好友（杜杜龍 2026-12-22：LINE 登入時沒勾加好友，之後就找不到加好友按鈕）：最上面紅框提醒＋加好友；加了好友下次打開自動消失。 */}
      {bound && data.lineNotFriend && data.addFriendUrl ? (
        <Card style={{ borderWidth: 2, borderColor: c.danger, backgroundColor: c.dangerSoft, gap: space.sm }}>
          <AppText style={{ fontWeight: "800", color: c.danger }}>⚠️ 還沒加官方帳號好友</AppText>
          <AppText>從 LINE 傳的照片、影片和檔案目前收不到。加好友後就能直接用 LINE 傳進{LOCKER_NAME}。</AppText>
          {Platform.OS === "web" && lay.size !== "compact" ? (
            <View style={{ alignItems: "center", gap: space.xs }}>
              <QrCode value={data.addFriendUrl} size={140} />
              <AppText variant="caption" tone="muted">用手機的 LINE 掃描</AppText>
            </View>
          ) : null}
          <Button variant="register" label="加官方帳號好友" icon="person-add-outline" onPress={() => openExternal(data.addFriendUrl!)} fullWidth />
        </Card>
      ) : null}
      {/* 已綁定的人永遠有入口（杜杜龍 2026-12-22）：LINE 名稱旁「打開官方帳號」（是好友＝打開聊天室；不是好友＝先到加好友畫面）。 */}
      {bound && data.addFriendUrl ? (
        <Card style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.sm }}>
          <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: "#06C755", alignItems: "center", justifyContent: "center" }}>
            <AppText style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 11 }}>LINE</AppText>
          </View>
          <View style={{ flex: 1 }}>
            <AppText numberOfLines={1} style={{ fontWeight: "700" }}>{data.lines.map((l) => l.lineName || "LINE 帳號").join("、")}</AppText>
            <AppText variant="caption" tone="muted">已綁定 LINE</AppText>
          </View>
          <Button variant="secondary" label="打開官方帳號 ›" onPress={() => openExternal(data.addFriendUrl!)} />
        </Card>
      ) : null}
      {!bound ? (
        // 還沒綁定（杜杜龍 2026-12-18）：不論獎銜夠不夠、問不問得到資格，第一個看到的都是綁定步驟（紅色「加好友」）。
        <>
          {/* 還沒綁定的介紹（杜杜龍 2026-12-16）：綁定精靈上面先強調「永遠不會過期」。 */}
          <LockerForever />
          <Card style={{ paddingVertical: space.md }}>
            {/* 綁定兩步驟，一次只顯示一步（杜杜龍 2026-12-15）：①加好友 ②在 LINE 點綁定連結。 */}
            <BindWizard step={wiz} setStep={setWiz} configured={data.configured} addFriendUrl={data.addFriendUrl} qr={Platform.OS === "web" && lay.size !== "compact"} onAsk={askLink} />
          </Card>
          {/* 確定獎銜還沒到門檻（問不到資格時不顯示）：可以先綁，但要老實說獎銜到了才開始存；資格表放在綁定步驟下面。 */}
          {!unsure && !data.eligible ? (
            <>
              <NoticeBox text={`可以先綁定 LINE。獎銜達到「${data.minRankName || "指定獎銜"}」以上，用 LINE 傳的東西才會開始存進${LOCKER_NAME}。`} />
              <LockerQualify />
            </>
          ) : null}
        </>
      ) : unsure ? (
        // 已綁定、還不知道資格（杜杜龍 2026-12-18）：不顯示資格表；已經有儲存櫃的人照常看下面的儲存櫃，其他人先看讀取中。
        owner ? null : unsureLong ? <UpgradingView compact onRetry={reload} /> : <LoadingLadybug />
      ) : !data.eligible ? (
        // 已綁定、獎銜還沒到門檻：先大大強調「永遠不會過期」，再列出資格與各獎銜容量（杜杜龍 2026-12-16）。
        // 沒有儲存櫃的人（先綁定、獎銜還沒到）另外說明「已經綁好、獎銜到了自動開始存」，並把解除綁定放這裡（他們沒有儲存櫃設定 ⚙）。
        <>
          {owner ? null : <NoticeBox tone="success" text={`LINE 已綁定。獎銜達到「${data.minRankName || "指定獎銜"}」以上，用 LINE 傳的東西就會自動存進${LOCKER_NAME}。`} />}
          <LockerForever />
          <LockerQualify />
          {owner ? null : <Button variant="secondary" label="解除 LINE 綁定" onPress={() => void unbind()} disabled={!!data.bindLocked} fullWidth />}
        </>
      ) : null}
      {owner ? <LockerBody key={owner} lines={bound ? data.lines.map((l) => l.lineName || "LINE 帳號") : undefined} onUnbind={bound && !data.bindLocked ? () => void unbind() : undefined} owner={owner} folderId={lf ?? ""} onFolder={(id) => router.push({ pathname: "/learning", params: { tab: "locker", lo: owner, lf: id } })} /> : null}
    </View>
  );
}

/**
 * 綁定精靈（杜杜龍 2026-12-12「一次只顯示一步」；2026-12-15 改成兩步、一律按連結綁定；2026-12-16 壓扁成一頁看完）：
 * 標題與「只要一次・第 N／2 步」同一行、進度條，下面兩顆按鈕並排（紅色主要動作＋「下一步／上一步」）。不放大 emoji。
 * 字不可以縮小、要完整顯示（杜杜龍 2026-12-16）：按鈕文字一律寫短（加好友、下一步、取連結、上一步）。
 */
function BindWizard({ step, setStep, configured, addFriendUrl, qr, onAsk }: { step: number; setStep: (n: number) => void; configured: boolean; addFriendUrl: string | null | undefined; qr: boolean; onAsk: () => void }) {
  const { c } = useTheme();
  const center = { textAlign: "center" as const };
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <AppText variant="headline" style={{ flex: 1 }}>綁定 LINE</AppText>
        <AppText variant="caption" tone="muted">只要一次・第 {step}／2 步</AppText>
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {[1, 2].map((n) => (
          <View key={n} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: n <= step ? c.accent : c.border }} />
        ))}
      </View>
      {step === 1 ? (
        <>
          {addFriendUrl && qr ? (
            <View style={{ alignItems: "center", gap: space.xs }}>
              <QrCode value={addFriendUrl} size={140} />
              <AppText variant="caption" tone="muted">用手機的 LINE 掃描</AppText>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button variant="register" label="加好友" icon="person-add-outline" disabled={!configured || !addFriendUrl} onPress={() => { openExternal(addFriendUrl!); setStep(2); }} fullWidth />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="下一步 ›" sub="已是好友" onPress={() => setStep(2)} fullWidth />
            </View>
          </View>
        </>
      ) : (
        <>
          <AppText style={center}>按「取連結」→ 在 LINE 按送出 → 點官方帳號回的連結，就綁好了。</AppText>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="‹ 上一步" onPress={() => setStep(1)} fullWidth />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant="register" label="取連結" icon="send-outline" disabled={!configured || !addFriendUrl} onPress={onAsk} fullWidth />
            </View>
          </View>
        </>
      )}
    </View>
  );
}
