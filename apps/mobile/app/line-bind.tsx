import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { api, LOCKER_NAME, type LockerMine } from "@/api/client";
import { useApi, useSession } from "@/state/session";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Screen } from "@/ui";

/**
 * LINE 綁定頁（杜杜龍 2026-12-11）：從官方 LINE 帳號回覆的連結點進來（/line-bind?c=代碼）。
 * 已登入就直接綁定（越簡單越好，不另外按確認）；沒登入先登入，登入後回到這一頁自動完成。
 */
export default function LineBindScreen() {
  const { c } = useLocalSearchParams<{ c?: string }>();
  const { member, ready } = useSession();
  const info = useApi<{ ok: boolean; lineName: string; boundToMe: boolean; boundOther?: string | null; locked?: boolean }>(c ? `/line/bind?c=${encodeURIComponent(c)}` : null);
  const [done, setDone] = useState<LockerMine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const started = useRef(false);
  // 這個 LINE 已經綁在別的會員身上（杜杜龍 2026-12-15）：不自動綁，先問「確定要改綁到你嗎？」；那位是創辦人就不能改。
  const other = member ? (info.data?.boundOther ?? null) : null;
  const bind = (confirm = false) => {
    started.current = true;
    api<LockerMine>("POST", "/line/bind", { code: c, confirm }).then(setDone, (e: Error) => setError(e.message));
  };
  useEffect(() => {
    if (!member || !c || !info.data?.ok || started.current || other) return;
    bind();
  }, [member, c, info.data?.ok, other]); // eslint-disable-line react-hooks/exhaustive-deps
  const toLocker = () => router.replace({ pathname: "/learning", params: { tab: "locker" } });
  if (!ready || (c && info.loading && !info.data)) return <Screen header={false}><LoadingView /></Screen>;
  if (info.error && !info.data) return <Screen header={false}><ErrorView message={info.error} onRetry={info.reload} /></Screen>;
  if (!c || !info.data?.ok)
    return (
      <Screen header={false}>
        <EmptyState icon="link-outline" title="這個綁定連結已經失效" body="請回到 LINE，再傳一次訊息給「寰宇行動大學」官方帳號，就會收到新的綁定連結。" />
        <Button label={`前往${LOCKER_NAME}`} onPress={toLocker} fullWidth />
      </Screen>
    );
  if (!member)
    return (
      <Screen header={false}>
        <EmptyState icon="chatbubble-ellipses-outline" title={`綁定 LINE 帳號${info.data.lineName ? `「${info.data.lineName}」` : ""}`} body="請先登入寰宇行動大學，登入後會回到這一頁自動完成綁定。" />
        <Button label="登入" icon="log-in-outline" onPress={() => router.push({ pathname: "/me", params: { next: `/line-bind?c=${c}` } })} fullWidth />
      </Screen>
    );
  return (
    <Screen header={false}>
      <Card>
        <AppText variant="caption" tone="muted">
          {LOCKER_NAME}
        </AppText>
        <AppText variant="title">綁定 LINE 帳號{info.data.lineName ? `「${info.data.lineName}」` : ""}</AppText>
      </Card>
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {other && !done && !started.current ? (
        info.data.locked ? (
          <NoticeBox tone="danger" text={`這個 LINE 帳號已經綁定「${other}」，不能改綁到其他會員。`} />
        ) : (
          <>
            <NoticeBox tone="warning" text={`這個 LINE 帳號目前綁在「${other}」。確定要改綁到你（${member.legalName || member.name}）嗎？改綁後，這個 LINE 傳的東西會改存進你的儲存櫃。`} />
            <Button variant="danger" label="確定改綁到我" onPress={() => (bind(true), setTick((n) => n + 1))} fullWidth />
            <Button variant="cancel" label="不要，保持原樣" onPress={toLocker} fullWidth />
          </>
        )
      ) : done ? (
        <>
          <NoticeBox tone="success" text="綁定完成！" />
          <NoticeBox
            text={
              done.eligible || done.collab.length
                ? "現在回到 LINE，把照片、影片、檔案或網址傳給「寰宇行動大學」官方帳號，就會自動存進儲存櫃。剛剛先傳的內容也會一起存進去。"
                : `${LOCKER_NAME}目前開放給「${done.minRankName || "白金"}」以上的會員使用；也可以請有儲存櫃的夥伴把你加為共同協作者。`
            }
          />
          <Button label={`打開${LOCKER_NAME}`} icon="file-tray-full-outline" onPress={toLocker} fullWidth />
        </>
      ) : error ? null : (
        <LoadingView />
      )}
    </Screen>
  );
}
