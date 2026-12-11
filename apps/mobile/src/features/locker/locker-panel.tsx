import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { api, LOCKER_NAME, type LockerMine } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { QrCode } from "@/features/invite-button";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, ErrorView, LoadingLadybug, NoticeBox, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { LockerBody } from "./locker-body";
import { openExternal } from "./locker-util";

/**
 * 「我 › Line儲存櫃」（杜杜龍 2026-12-11）：
 * ①還沒綁定 LINE：兩個步驟（加官方帳號好友 → 在 LINE 裡點綁定連結）；已綁定：顯示綁定的 LINE 名稱與解除綁定。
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
  const [pair, setPair] = useState<string | null>(null);
  const linked = (data?.lines.length ?? 0) > 0;
  useEffect(() => {
    if (!pair || linked) return;
    const t = setInterval(reload, 4000);
    const stop = setTimeout(() => setPair(null), 10 * 60_000);
    return () => (clearInterval(t), clearTimeout(stop));
  }, [pair, linked]); // eslint-disable-line react-hooks/exhaustive-deps
  const makePair = async () => {
    setBusy(true);
    try {
      setPair((await api<{ code: string }>("POST", "/line/pair-code")).code);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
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
  return (
    <View style={{ gap: space.md }}>
      {!data.configured ? <NoticeBox tone="warning" text={`${LOCKER_NAME}的 LINE 官方帳號還在設定中，暫時收不到 LINE 傳來的檔案。`} /> : null}
      {!data.eligible && !data.collab.length ? (
        <NoticeBox text={`${LOCKER_NAME}目前開放給「${data.minRankName || "白金"}」以上的會員使用。還沒到這個獎銜的夥伴，可以請有儲存櫃的夥伴把你加為「共同協作者」，就能一起使用他的儲存櫃。`} />
      ) : (
        <Card>
          {bound ? (
            <>
              <AppText variant="headline">已綁定 LINE：{data.lines.map((l) => l.lineName || "LINE 帳號").join("、")}</AppText>
              <AppText variant="callout" tone="muted">
                把照片、影片、檔案或網址傳給「寰宇行動大學」官方帳號，就會自動存進儲存櫃。
              </AppText>
              {/* LINE 傳進來放哪一個儲存櫃：只有一個可以放時不用選，保持顯示、灰色（杜杜龍 2026-12-11）。 */}
              {choices.length > 1 ? (
                <View style={{ gap: space.xs }}>
                  <AppText variant="caption" tone="muted">
                    LINE 傳進來的東西放進：
                  </AppText>
                  <SegmentTabs options={choices} value={choices.some((x) => x.key === target) ? target : choices[0]!.key} onChange={(k) => void act(() => api("PUT", "/locker/target", { owner: k }), "已更新")} />
                </View>
              ) : null}
              <Button variant="ghost" label="解除 LINE 綁定" loading={busy} onPress={() => void unbind()} />
            </>
          ) : (
            <>
              <AppText variant="headline">先綁定 LINE（只要一次）</AppText>
              <AppText variant="callout" tone="muted">
                ① 加「寰宇行動大學」官方帳號為好友。{"\n"}② 按下面的「產生綁定碼」，把 6 位數字傳給官方帳號就完成。{"\n"}（也可以直接點官方帳號回覆的綁定連結。）
              </AppText>
              {data.addFriendUrl ? (
                <>
                  {/* 電腦、平板：顯示 QR Code 用手機掃；手機直接按按鈕。 */}
                  {Platform.OS === "web" && lay.size !== "compact" ? (
                    <View style={{ alignItems: "center", gap: space.xs }}>
                      <QrCode value={data.addFriendUrl} size={180} />
                      <AppText variant="caption" tone="muted">
                        用手機的 LINE 掃描加好友
                      </AppText>
                    </View>
                  ) : null}
                  <Button label="加官方帳號好友" icon="chatbubble-ellipses-outline" disabled={!data.configured} onPress={() => openExternal(data.addFriendUrl!)} fullWidth />
                </>
              ) : null}
              {/* 綁定碼（杜杜龍 2026-12-11 第二種綁定方式）：10 分鐘有效；顯示期間每 4 秒看一次綁好了沒，綁好自動換成已綁定。 */}
              {pair ? (
                <View style={{ alignItems: "center", gap: space.xs }}>
                  <AppText variant="caption" tone="muted">
                    把這 6 個數字用 LINE 傳給官方帳號（10 分鐘內有效）
                  </AppText>
                  <AppText selectable style={{ fontSize: 40, lineHeight: 48, fontWeight: "800", letterSpacing: 6 }}>
                    {pair}
                  </AppText>
                </View>
              ) : null}
              <Button variant={pair ? "secondary" : "primary"} label={pair ? "重新產生綁定碼" : "產生綁定碼"} icon="keypad-outline" loading={busy} disabled={!data.configured} onPress={() => void makePair()} fullWidth />
              <Button variant="secondary" label="我已經綁定好了，重新整理" icon="refresh-outline" onPress={reload} fullWidth />
            </>
          )}
        </Card>
      )}
      {choices.length > 1 ? <SegmentTabs options={choices} value={owner} onChange={setOwner} /> : null}
      {owner ? <LockerBody key={owner} owner={owner} folderId={lf ?? ""} onFolder={(id) => router.push({ pathname: "/learning", params: { tab: "locker", lo: owner, lf: id } })} /> : null}
    </View>
  );
}
