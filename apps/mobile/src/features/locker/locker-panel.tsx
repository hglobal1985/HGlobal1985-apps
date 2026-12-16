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
import { AppText, Button, Card, ErrorView, LoadingLadybug, NoticeBox, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { LockerBody } from "./locker-body";
import { LockerTermsText } from "./locker-sheets";
import { LockerNumberGate } from "./locker-number-gate";
import { LockerForever, LockerQualify } from "./locker-quota";
import { openExternal } from "./locker-util";
import { saveLockerSnap, warmLocker } from "./locker-snap";

/**
 * 「我 › Line儲存櫃」（杜杜龍 2026-12-11）：
 * ①還沒綁定 LINE：兩個步驟一次只顯示一步（加官方帳號好友 → 在 LINE 點官方帳號回覆的綁定連結；杜杜龍 2026-12-15：會員、非會員一律按連結綁定，不再傳會員編號）；綁好後這裡幾秒內自動換成儲存櫃。
 * ②自己的儲存櫃（白金以上自動有）；自己是共同協作者的儲存櫃可以切換來看，也可以指定 LINE 傳進來要放哪一個。
 * ③不符合資格、也不是任何人的協作者：說明怎麼才能用。
 * 目前看哪個儲存櫃、哪個資料夾記在網址（?lo=、?lf=），瀏覽器上一頁可以退回上一層。
 */
export function LockerPanel() {
  const { member } = useSession();
  const lay = useLayout();
  // 秒開（杜杜龍 2026-12-16）：先放上次的資料、同時預先抓自己的儲存櫃內容（一定要在 useApi 之前）。
  useState(() => member && warmLocker(member.sub));
  const { data, error, loading, reload } = useApi<LockerMine>("/locker/mine");
  useEffect(() => void (member && data && saveLockerSnap(member.sub, "/locker/mine", data)), [data, member?.sub]); // eslint-disable-line react-hooks/exhaustive-deps
  const { lo, lf } = useLocalSearchParams<{ lo?: string; lf?: string }>();
  const [, setBusy] = useState(false);
  const [wiz, setWiz] = useState(1);
  const linked = (data?.lines.length ?? 0) > 0;
  // 解除綁定過、仍是好友（杜杜龍 2026-12-16 建議二）：直接從第 2 步「取連結」開始，不用再按加好友。
  useEffect(() => void (data?.lineFriend && setWiz(2)), [!!data?.lineFriend]); // eslint-disable-line react-hooks/exhaustive-deps
  // 還沒綁定：每 4 秒看一次綁好了沒（在 LINE 點了綁定連結、登入完成後，這裡幾秒內自動換成儲存櫃）。
  useEffect(() => {
    if (!data || linked || !data.configured || !(data.eligible || data.collab.length)) return;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [!!data, linked]); // eslint-disable-line react-hooks/exhaustive-deps
  // 打開和官方帳號的聊天室，訊息框先填好「綁定」：按送出，官方帳號就會回綁定連結（回覆訊息不花額度）。
  const askLink = () => {
    const id = (data?.addFriendUrl ?? "").split("/").pop() ?? "";
    openExternal(`https://line.me/R/oaMessage/${id}/?${encodeURIComponent("綁定")}`);
  };
  if (error && !data) return <ErrorView compact message={error} onRetry={reload} />;
  if (!data || !member) return loading ? <LoadingLadybug /> : null;
  const mineOk = !!data.locker;
  const choices = [...(mineOk ? [{ key: member.sub, label: "我的" }] : []), ...data.collab.map((x) => ({ key: x.ownerSub, label: x.ownerName }))];
  const owner = choices.some((x) => x.key === lo) ? lo! : (choices[0]?.key ?? "");
  const setOwner = (k: string) => router.setParams({ lo: k, lf: "" });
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
  const target = data.target || member.sub;
  // 第一次使用：先確認（或填寫）會員編號，儲存櫃網址要用它（杜杜龍 2026-12-12）。確認前不顯示其他內容。
  if (data.locker && data.codeOk === false) return <LockerNumberGate onDone={reload} />;
  // 第一次使用（或規則改版後）：先看使用規則，按「我已了解」才進儲存櫃（杜杜龍 2026-12-12）。之後按標題旁的驚嘆號隨時可以再看。
  if ((data.locker || data.collab.length) && data.termsOk === false)
    return (
      // 一頁看完（杜杜龍 2026-12-12）：同意鈕放最上面、標題列縮緊；展開的內文可以超過一頁。
      <Card style={{ gap: space.sm }}>
        <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "800" }}>{LOCKER_NAME}使用規則（點標題看說明）</AppText>
        <Button label="我已了解，開始使用" onPress={() => void act(() => api("POST", "/locker/terms"), "歡迎使用")} fullWidth />
        <LockerTermsText compact />
      </Card>
    );
  return (
    <View style={{ gap: space.md }}>
      {!data.configured ? <NoticeBox tone="warning" text={`${LOCKER_NAME}的 LINE 官方帳號還在設定中，暫時收不到 LINE 傳來的檔案。`} /> : null}
      {!data.eligible && !data.collab.length ? (
        // 不符合資格（杜杜龍 2026-12-16）：先大大強調「永遠不會過期」鼓勵使用，再列出資格與各獎銜容量。
        <>
          <LockerForever />
          <LockerQualify />
        </>
      ) : (
        // 綁定成功後整個綁定區塊隱藏（杜杜龍 2026-12-11）；解除綁定移到儲存櫃設定（⚙）。只剩「LINE 傳進來放哪個儲存櫃」（有兩個以上才出現）。
        bound ? (
          choices.length > 1 ? (
            <View style={{ gap: space.xs }}>
              <AppText variant="caption" tone="muted">
                LINE 傳進來的東西放進：
              </AppText>
              <SegmentTabs options={choices} value={choices.some((x) => x.key === target) ? target : choices[0]!.key} onChange={(k) => void act(() => api("PUT", "/locker/target", { owner: k }), "已更新")} />
            </View>
          ) : null
        ) : (
        <>
        {/* 還沒綁定的介紹（杜杜龍 2026-12-16）：綁定精靈上面先強調「永遠不會過期」。 */}
        <LockerForever />
        <Card style={{ paddingVertical: space.md }}>
          {bound ? (
            <>
            </>
          ) : (
            <>
              {/* 綁定兩步驟，一次只顯示一步（杜杜龍 2026-12-15）：①加好友 ②在 LINE 點綁定連結。 */}
              <BindWizard step={wiz} setStep={setWiz} configured={data.configured} addFriendUrl={data.addFriendUrl} qr={Platform.OS === "web" && lay.size !== "compact"} onAsk={askLink} />
            </>
          )}
        </Card>
        </>
        )
      )}
      {choices.length > 1 ? <SegmentTabs options={choices} value={owner} onChange={setOwner} /> : null}
      {owner ? <LockerBody key={owner} lines={bound ? data.lines.map((l) => l.lineName || "LINE 帳號") : undefined} onUnbind={bound ? () => void unbind() : undefined} owner={owner} folderId={lf ?? ""} onFolder={(id) => router.push({ pathname: "/learning", params: { tab: "locker", lo: owner, lf: id } })} /> : null}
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
