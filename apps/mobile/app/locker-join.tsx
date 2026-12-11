import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { api, LOCKER_NAME } from "@/api/client";
import { useApi, useSession } from "@/state/session";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Screen } from "@/ui";

type Join = { ok: boolean; ownerSub: string; ownerName: string; joined: boolean };

/** 共同協作者邀請頁（杜杜龍 2026-12-11）：儲存櫃的主人分享的連結（/locker-join?t=鑰匙），登入後按「加入」就成為協作者。任何獎銜都可以。 */
export default function LockerJoinScreen() {
  const { t } = useLocalSearchParams<{ t?: string }>();
  const { member, ready } = useSession();
  const info = useApi<Join>(t ? `/locker/join?t=${encodeURIComponent(t)}` : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/locker/join", { t });
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!ready || (t && info.loading && !info.data)) return <Screen header={false}><LoadingView /></Screen>;
  if (info.error && !info.data) return <Screen header={false}><ErrorView message={info.error} onRetry={info.reload} /></Screen>;
  const d = info.data;
  if (!t || !d?.ok) return <Screen header={false}><EmptyState icon="link-outline" title="這個邀請連結已經失效" body="請向儲存櫃的主人要新的邀請連結。" /></Screen>;
  if (!member)
    return (
      <Screen header={false}>
        <EmptyState icon="people-outline" title={`「${d.ownerName}」邀請你一起使用${LOCKER_NAME}`} body="請先登入寰宇行動大學，登入後會回到這一頁。" />
        <Button label="登入" icon="log-in-outline" onPress={() => router.push({ pathname: "/me", params: { next: `/locker-join?t=${t}` } })} fullWidth />
      </Screen>
    );
  const joined = done || d.joined;
  const open = () => router.replace({ pathname: "/learning", params: { tab: "locker", lo: d.ownerSub } });
  return (
    <Screen header={false}>
      <Card>
        <AppText variant="caption" tone="muted">
          共同協作者邀請
        </AppText>
        <AppText variant="title">「{d.ownerName}」的{LOCKER_NAME}</AppText>
        <AppText variant="callout" tone="muted">
          加入後，你可以在這個儲存櫃上傳、新增資料夾、整理檔案，也可以用 LINE 把照片、影片、檔案或網址傳進來。
        </AppText>
      </Card>
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {joined ? (
        <>
          <NoticeBox tone="success" text="你已經是這個儲存櫃的共同協作者了。" />
          <Button label="打開儲存櫃" icon="file-tray-full-outline" onPress={open} fullWidth />
        </>
      ) : (
        <Button label="加入" icon="person-add-outline" loading={busy} onPress={() => void join()} fullWidth />
      )}
    </Screen>
  );
}
