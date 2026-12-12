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
import { AppText, Button, Card, ErrorView, Icon, LoadingLadybug, NoticeBox, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { LockerBody } from "./locker-body";
import { LockerTermsText } from "./locker-sheets";
import { LockerNumberGate } from "./locker-number-gate";
import { openExternal } from "./locker-util";

/**
 * 「我 › Line儲存櫃」（杜杜龍 2026-12-11）：
 * ①還沒綁定 LINE：三個步驟（加官方帳號好友 → 傳自己的會員編號 → 回到這裡按「是我」，杜杜龍 2026-12-12）；有人傳了我的編號就在最上面跳出確認卡。
 * ②自己的儲存櫃（白金以上自動有）；自己是共同協作者的儲存櫃可以切換來看，也可以指定 LINE 傳進來要放哪一個。
 * ③不符合資格、也不是任何人的協作者：說明怎麼才能用。
 * 目前看哪個儲存櫃、哪個資料夾記在網址（?lo=、?lf=），瀏覽器上一頁可以退回上一層。
 */
export function LockerPanel() {
  const { member } = useSession();
  const lay = useLayout();
  const { data, error, loading, reload } = useApi<LockerMine>("/locker/mine");
  const { lo, lf } = useLocalSearchParams<{ lo?: string; lf?: string }>();
  const [busy, setBusy] = useState(false);
  const linked = (data?.lines.length ?? 0) > 0;
  // 綁定用的會員編號（杜杜龍 2026-12-12，取代 6 位數綁定碼）＝儲存櫃網址的第一段（夫妻共用編號會帶 -1／-2）。
  // 只顯示數字、不加國碼（杜杜龍 2026-12-12「移除國碼，只要數字部分，LINE 也一樣」）；夫妻共用編號保留 -1／-2。傳過去後伺服器自動找國家。
  const code = data?.codePath ? data.codePath.split("/")[0]!.replace(/^[A-Za-z]{2}/, "") : "";
  const requests = data?.bindRequests ?? [];
  // 還沒綁定：每 4 秒看一次有沒有新的綁定申請（傳完會員編號，這裡幾秒內就跳出「是我」確認）。
  useEffect(() => {
    if (!data || linked || !data.configured || !(data.eligible || data.collab.length)) return;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [!!data, linked]); // eslint-disable-line react-hooks/exhaustive-deps
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      flashText("已複製會員編號");
    } catch {
      flashText("複製失敗，請長按編號複製");
    }
  };
  // 傳送到 LINE：打開和官方帳號的聊天室，訊息框已經填好會員編號，按送出就好（不花官方帳號的訊息額度）。
  const sendCode = () => {
    const id = (data?.addFriendUrl ?? "").split("/").pop() ?? "";
    openExternal(`https://line.me/R/oaMessage/${id}/?${encodeURIComponent(code)}`);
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
      {requests.map((r) => (
        <BindRequestCard key={r.id} chatName={r.chatName} app={r.chat === "wechat" ? "微信" : "LINE"} busy={busy} onDecide={(accept) => void act(() => api("POST", `/locker/bind-requests/${r.id}`, { accept }), accept ? "綁定完成" : "已拒絕這個申請")} />
      ))}
      {!data.configured ? <NoticeBox tone="warning" text={`${LOCKER_NAME}的 LINE 官方帳號還在設定中，暫時收不到 LINE 傳來的檔案。`} /> : null}
      {!data.eligible && !data.collab.length ? (
        <NoticeBox text={`${LOCKER_NAME}目前開放給「${data.minRankName || "白金"}」以上的會員使用。還沒到這個獎銜的夥伴，可以請有儲存櫃的夥伴把你加為「共同協作者」，就能一起使用他的儲存櫃。`} />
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
        <Card>
          {bound ? (
            <>
            </>
          ) : (
            <>
              {/* 綁定三步驟（杜杜龍 2026-12-12 改成會員編號）：①加好友 ②傳自己的會員編號 ③回到這裡按「是我」。 */}
              <AppText variant="headline">綁定 LINE（只要一次）</AppText>
              <BindSteps step={requests.length ? 3 : 2} />
              <AppText variant="callout" style={{ fontWeight: "700" }}>① 加官方帳號好友</AppText>
              {data.addFriendUrl ? (
                <>
                  {Platform.OS === "web" && lay.size !== "compact" ? (
                    <View style={{ alignItems: "center", gap: space.xs }}>
                      <QrCode value={data.addFriendUrl} size={160} />
                      <AppText variant="caption" tone="muted">用手機的 LINE 掃描</AppText>
                    </View>
                  ) : null}
                  <Button variant="register" label="1. 加官方帳號好友" icon="chatbubble-ellipses-outline" disabled={!data.configured} onPress={() => openExternal(data.addFriendUrl!)} fullWidth />
                </>
              ) : null}
              <AppText variant="callout" style={{ fontWeight: "700" }}>② 把你的會員編號傳給官方帳號</AppText>
              {code ? (
                <>
                  <AppText selectable style={{ fontSize: 34, lineHeight: 44, fontWeight: "800", letterSpacing: 2, textAlign: "center" }}>
                    {code}
                  </AppText>
                  <View style={{ flexDirection: "row", gap: space.sm }}>
                    <View style={{ flex: 1 }}>
                      <Button variant="secondary" label="複製" icon="copy-outline" onPress={() => void copyCode()} fullWidth />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button variant="register" label="2. 傳到 LINE" icon="send-outline" disabled={!data.configured || !data.addFriendUrl} onPress={() => sendCode()} fullWidth />
                    </View>
                  </View>
                </>
              ) : (
                <NoticeBox tone="warning" text="會員中心還沒有你的會員編號，請先到「我 › 會員資料」填寫會員編號，再回來綁定。" />
              )}
              <AppText variant="callout" style={{ fontWeight: "700" }}>③ 回到這裡按「是我」</AppText>
              <AppText variant="caption" tone="muted">傳送後幾秒內，這裡會跳出確認；按「是我」就完成。別人知道你的會員編號也綁不上去。</AppText>
            </>
          )}
        </Card>
        )
      )}
      {choices.length > 1 ? <SegmentTabs options={choices} value={owner} onChange={setOwner} /> : null}
      {owner ? <LockerBody key={owner} lines={bound ? data.lines.map((l) => l.lineName || "LINE 帳號") : undefined} onUnbind={bound ? () => void unbind() : undefined} owner={owner} folderId={lf ?? ""} onFolder={(id) => router.push({ pathname: "/learning", params: { tab: "locker", lo: owner, lf: id } })} /> : null}
    </View>
  );
}

/** 三個綁定動作按鈕（加好友、傳到 LINE、是我）同一款紅色填滿、文字前面標 1. 2. 3.（杜杜龍 2026-12-12）。 */
/** 綁定步驟進度條：三個圓圈＋連線，目前這一步亮綠色、之前的打勾。 */
function BindSteps({ step }: { step: number }) {
  const { c } = useTheme();
  const labels = ["加好友", "傳會員編號", "按「是我」"];
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
      {labels.map((l, i) => {
        const n = i + 1;
        const done = n < step;
        const on = n === step;
        return (
          <View key={l} style={{ flex: 1, alignItems: "center", gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", width: "100%" }}>
              <View style={{ flex: 1, height: 3, backgroundColor: i === 0 ? "transparent" : n <= step ? c.accent : c.border }} />
              <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: done || on ? c.accent : c.surfaceMuted }}>
                {done ? <Icon name="checkmark" size={18} color={c.textOnAccent} /> : <AppText style={{ fontWeight: "800", color: on ? c.textOnAccent : c.textMuted }}>{n}</AppText>}
              </View>
              <View style={{ flex: 1, height: 3, backgroundColor: i === 2 ? "transparent" : n < step ? c.accent : c.border }} />
            </View>
            <AppText variant="caption" style={{ fontWeight: on ? "800" : "400", color: on ? c.accentText : c.textMuted }}>{l}</AppText>
          </View>
        );
      })}
    </View>
  );
}

/** 綁定申請確認卡（杜杜龍 2026-12-12）：有人在 LINE／微信傳了我的會員編號，本人按「是我」才綁定。 */
function BindRequestCard({ chatName, app, busy, onDecide }: { chatName: string; app: string; busy: boolean; onDecide: (accept: boolean) => void }) {
  const { c } = useTheme();
  return (
    <Card style={{ gap: space.sm, borderWidth: 2, borderColor: c.accent }}>
      <AppText variant="headline">收到 {app} 綁定申請</AppText>
      <AppText>
        {app} 帳號「{chatName || "（沒有名稱）"}」傳了你的會員編號，要綁定到你的儲存櫃。是你本人嗎？
      </AppText>
      <AppText variant="caption" tone="muted">不是你傳的，請按「不是我」，對方就綁不上去。</AppText>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button variant="cancel" label="不是我" disabled={busy} onPress={() => onDecide(false)} fullWidth />
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="register" label="3. 是我" icon="checkmark" disabled={busy} onPress={() => onDecide(true)} fullWidth />
        </View>
      </View>
    </Card>
  );
}
