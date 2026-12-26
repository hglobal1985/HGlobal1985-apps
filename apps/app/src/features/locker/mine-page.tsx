/** 我的雲端檔案（/me/space）：還沒綁 LINE 先帶著綁；資格夠了就是整櫃。 */
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { api, errorText, mutate, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, ErrorView, flashText, Loading, Press, Icon, ListRow, Screen, SkeletonRows, Text, TopBarButton, shareIcon } from "@kit/ui";
import { MemberOnly } from "@kit/ui";
import type { LockerMine, LockerOptions } from "@shared/locker.ts";
import { still } from "@/shell/still.ts";
import { ShareSheet } from "../share/share-button.tsx";
import { MINE } from "./acts.ts";
import { BindSteps } from "./bind-steps.tsx";
import { LockerBoard } from "./board.tsx";
import { lockerPath } from "./core.ts";
import { OaBar } from "./oa-bar.tsx";
import { Forever, TierRows } from "./quota.tsx";
import { TermsSheet } from "./terms.tsx";
import { useUnbind } from "./unbind.ts";

const TITLE = "我的雲端檔案";
const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

export default still(function MinePage() {
  const { state } = useSession();
  if (state === "guest")
    return (
      <Screen title={TITLE} up="/me">
        <MemberOnly>{null}</MemberOnly>
      </Screen>
    );
  return <Mine />;
});

function Mine() {
  const folder = one(useLocalSearchParams<{ d?: string }>().d);
  const [slow, setSlow] = useState(false);
  const first = useApi<LockerMine>(MINE, { fresh: 20 });
  const { data: d, fail, reload } = first;
  // 還沒綁好、問不到獎銜：每 15 秒自己再問一次，綁好了就換成整櫃，不用重新整理。
  const waiting = !!d && (!d.line.bound || d.can !== "ok");
  useApi<LockerMine>(waiting ? MINE : null, { poll: d?.can === "no" && d.line.bound ? 20 : 15 });
  const lost = d?.can === "unknown" && !d.view;
  useEffect(() => {
    if (!lost) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 20_000);
    return () => clearTimeout(t);
  }, [lost]);
  const [skip, setSkip] = useState(false);
  const [share, setShare] = useState(false);
  const again = useCallback(() => reload(), [reload]);
  if (!d)
    return (
      <Screen title={TITLE} up="/me" width="wide">
        {fail ? <ErrorView fail={fail} onRetry={() => void reload()} /> : <SkeletonRows count={8} picture />}
      </Screen>
    );
  const { view, line } = d;
  const some = !!view && (view.files.length > 0 || view.folders.length > 0);
  // 解除過綁定的人，以前存的檔案還在：照樣先看到自己的檔案。
  if (view && (d.can === "ok" || some) && (line.bound || some || skip)) {
    if (!d.codeOk && !folder)
      return (
        <Screen title={TITLE} up="/me">
          <CodeCheck code={view.locker.who.code} />
        </Screen>
      );
    return (
      <>
        <LockerBoard
          own
          view={view}
          folder={folder}
          title={view.folders.find((x) => x.id === folder)?.name ?? TITLE}
          up="/me"
          reload={again}
          right={<TopBarButton icon={shareIcon()} label="分享我的雲端檔案" onPress={() => setShare(true)} />}
          foot={<ListRow icon="list-outline" title="我的清單" subtitle="收藏的課程、教材、檔案，自己排成一份一份" href="/me/lists" />}
          top={
            <>
              {d.termsOk ? null : <NewTerms minRank={d.minRank} />}
              {line.bound ? <OaBar line={line} /> : <BindRow line={line} />}
            </>
          }
        />
        {share ? <ShareSheet title={`${view.locker.who.name}的頻道`} url={lockerPath(view.locker.who)} onClose={() => setShare(false)} /> : null}
      </>
    );
  }
  return (
    <Screen title={TITLE} up="/me">
      <Forever />
      {!line.bound ? (
        <>
          <BindSteps line={line} />
          {d.can === "ok" ? <Button variant="ghost" label="先不綁，直接在這裡放檔案" onPress={() => setSkip(true)} /> : d.can === "no" ? <NotYet minRank={d.minRank} /> : null}
        </>
      ) : lost ? (
        slow ? <EmptyState icon="cloud-offline-outline" title="暫時查不到你的獎銜" body="會員中心還沒有回應，這一頁會自己再試，不用重新整理。" /> : <Loading />
      ) : (
        <NotYet minRank={d.minRank} bound locked={line.locked} />
      )}
    </Screen>
  );
}

/** 獎銜還沒到：要到哪一級、到了有多少容量。 */
function NotYet({ minRank, bound, locked }: { minRank: string; bound?: boolean; locked?: boolean }) {
  const { sp } = useTheme();
  const { data } = useApi<LockerOptions>("/locker/options", { fresh: 600 });
  const unbind = useUnbind();
  return (
    <Card gap={10}>
      <Text variant="headline" bold>{`獎銜達到「${minRank}」以上就能使用`}</Text>
      <Text>{bound ? "LINE 已經綁好了。獎銜一到，用 LINE 傳的照片、影片、檔案就會自動存進來，不用再設定。" : "可以先綁定 LINE；獎銜一到，用 LINE 傳的東西就會開始存進來。"}</Text>
      {data ? <TierRows o={data} /> : <SkeletonRows count={3} />}
      {bound && !locked ? (
        <View style={{ paddingTop: sp(4) }}>
          <Button variant="ghost" label="解除 LINE 綁定" onPress={() => void unbind()} />
        </View>
      ) : null}
    </Card>
  );
}
/** 以前綁過又解除的：提醒一下，要綁再點開。 */
function BindRow({ line }: { line: LockerMine["line"] }) {
  const { c, sp } = useTheme();
  const [open, setOpen] = useState(false);
  if (open) return <BindSteps line={line} />;
  return (
    <Press squeeze="row" label="綁定 LINE" onPress={() => setOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 52, borderRadius: 14, paddingHorizontal: sp(14), backgroundColor: c.accentSoft }}>
      <Icon name="link-outline" size={22} color={c.accentText} />
      <Text bold tone="accent" style={{ flex: 1 }}>
        綁定 LINE，用 LINE 傳就會存進來
      </Text>
      <Icon name="chevron-forward" size={20} color={c.accentText} />
    </Press>
  );
}
/** 使用規則改過：請他看一次，看過就不再出現。 */
function NewTerms({ minRank }: { minRank: string }) {
  const { c, sp } = useTheme();
  const [open, setOpen] = useState(false);
  const { data } = useApi<LockerOptions>(open ? "/locker/options" : null, { fresh: 600 });
  const seen = () => {
    setOpen(false);
    void mutate<LockerMine>(MINE, (d) => ({ ...d, termsOk: true }), () => api("PUT", "/locker/settings", { terms: true })).catch(() => undefined);
  };
  return (
    <>
      <Press squeeze="row" label="使用規則有更新，看一下" onPress={() => setOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 48, borderRadius: 14, paddingHorizontal: sp(14), backgroundColor: c.warningSoft }}>
        <Icon name="reader-outline" size={22} color={c.text} />
        <Text bold style={{ flex: 1 }}>
          使用規則有更新，看一下
        </Text>
        <Icon name="chevron-forward" size={20} color={c.text} />
      </Press>
      {open ? <TermsSheet o={data} minRank={minRank} onClose={seen} /> : null}
    </>
  );
}
/** 第一次用：網址會寫會員編號，先確認是不是自己的。 */
function CodeCheck({ code }: { code: string | null }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const ok = async () => {
    setBusy(true);
    try {
      await mutate<LockerMine>(MINE, (d) => ({ ...d, codeOk: true }), () => api("PUT", "/locker/settings", { codeOk: true }));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <Card gap={14}>
      <Text variant="title" bold>
        {code ? "這是你的會員編號嗎？" : "先填你的會員編號"}
      </Text>
      <Text>{code ? "分享出去的網址會寫這個編號，請看一下對不對。" : "分享出去的網址會用「國碼＋會員編號」，第一次使用要先填，只要一次。"}</Text>
      {code ? (
        <>
          <Text center bold selectable style={{ fontSize: 32, lineHeight: 42, letterSpacing: 2 }}>
            {code}
          </Text>
          <View style={{ flexDirection: "row", gap: sp(10) }}>
            <View style={{ flex: 1 }}>
              <Button fullWidth variant="secondary" icon="create-outline" label="修改" href="/me/settings/profile" />
            </View>
            <View style={{ flex: 1 }}>
              <Button fullWidth icon="checkmark" label="正確" loading={busy} onPress={() => void ok()} />
            </View>
          </View>
        </>
      ) : (
        <Button fullWidth icon="create-outline" label="填會員編號" href="/me/settings/profile" />
      )}
    </Card>
  );
}
