/**
 * Am-Card條碼（/me/pass，以前叫通行證；訪客看到的是「我的條碼」）：我的行動條碼、照片、名字、獎銜、中心。報到、點餐、簽到、加好友都掃這一張。
 * 安麗會員放的是從 Am-Card 截圖裁下來的原圖，還沒上傳就不顯示條碼、每次進來都提醒；上傳過就不再出現任何教學；訪客（無安麗會員）用系統配給他的編號（杜杜龍 2026-12-28）。
 * 看過一次就存在手機裡，沒有網路也打得開。條碼可以截圖、印出來。
 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { SkinPart } from "@kit/skin";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorView, ListRow, MemberOnly, personHref, Screen, shareIcon, TopBarButton } from "@kit/ui";
import { type AmCard, barcodeName, needsAmCard } from "@shared/am-card.ts";
import { KIND_LABEL, type Viewer } from "@shared/member.ts";
import { isAutoCode, passUrl } from "@shared/pass.ts";
import { ShareSheet } from "../share/share-button.tsx";
import { AM_CARD, AskCard, CardHelp, CardRows, useBind } from "./am-card.tsx";
import { passPicture } from "./picture";

const GAP = 10;
export default function PassPage() {
  const me = useViewer();
  const [room, setRoom] = useState(0);
  return (
    <Screen gap={GAP} onRoom={setRoom} title={barcodeName(me?.kind)} up="/me" right={<TopBarButton icon="scan-outline" label="掃別人的" href="/me/pass/scan" />}>
      <MemberOnly title="登入後就有你的條碼" body="要給人掃的時候，打開這一頁就好。" icon="qr-code-outline">
        <Mine room={room} />
      </MemberOnly>
    </Screen>
  );
}
/** 從「掃碼加好友」到「分享名片」要一個畫面看完（杜杜龍 2026-12-28）：上面的按鈕量出來，剩下的高度給卡片。 */
function Mine({ room }: { room: number }) {
  const me = useViewer()!;
  const { sp, sz } = useTheme();
  const [share, setShare] = useState(false);
  const [top, setTop] = useState(0);
  const left = room && top ? room - top - sp(14 + GAP + 10) : 0;
  const amway = needsAmCard(me.kind);
  const card = useApi<AmCard>(amway ? AM_CARD : null);
  useBind(card.data);
  const own = passOf(me);
  const photo = card.data?.img ?? null;
  const p = amway ? { ...own, code: null, photo, tip: "Am-Card 的 QR code" } : own;
  const ask = !amway || photo ? undefined : card.data ? <AskCard /> : card.error ? <ErrorView fail={card.fail} onRetry={() => void card.reload()} /> : undefined;
  return (
    <>
      <View onLayout={(e) => setTop(e.nativeEvent.layout.height)}>
        <Button fullWidth icon="scan-outline" label="掃碼加好友" href="/me/pass/friend" />
      </View>
      {/* 第一次打開要下載這一塊：先留好位置，下面的東西才不會跳一下 */}
      <View style={{ minHeight: left ? Math.min(left, sz(500)) : sz(500) }}>
        <SkinPart
          part="pass"
          {...p}
          ask={ask}
          stats={[]}
          room={left || undefined}
          actions={
            <View style={{ flexDirection: "row", gap: sp(10) }}>
              <View style={{ flex: 1 }}>
                <Button fullWidth size="small" variant="secondary" icon="download-outline" label="存成圖片" why={p.code || p.photo ? undefined : "還沒有條碼"} onPress={() => void passPicture(p)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button fullWidth size="small" icon={shareIcon()} label="分享名片" why={own.code ? undefined : "還沒有名片網址"} onPress={() => setShare(true)} />
              </View>
            </View>
          }
        />
      </View>
      {amway && card.data && !photo ? <CardHelp /> : null}
      <Card>
        <ListRow title="別人看到的我" subtitle="我的個人頁長什麼樣子" icon="eye-outline" href={personHref(me)} />
        <ListRow title="名片上要給人看什麼" subtitle="每一格都可以公開或隱藏" icon="options-outline" href="/me/settings/profile" />
        {photo ? <CardRows shared={!!card.data?.shared} /> : null}
        <ListRow title="掃別人的條碼" subtitle="對照片和名字，看是不是本人" icon="scan-outline" href="/me/pass/scan" line={false} />
      </Card>
      {share ? <ShareSheet title={`${me.name}的名片`} url={own.code!} onClose={() => setShare(false)} /> : null}
    </>
  );
}
/** 通行證上的字。系統先配的代碼只放在條碼裡，不印出來（會以為是他的會員編號）。 */
export const passOf = (me: Viewer) => ({
  photo: null as string | null, title: barcodeName(me.kind), name: me.name, avatar: me.avatar, rankName: me.rankName, badge: me.badge, center: me.center?.name ?? null, system: me.system, since: me.since,
  kindLabel: me.waiting.length ? "審核中" : KIND_LABEL[me.kind], code: me.code ? passUrl(me.code) : null, no: isAutoCode(me.code) ? null : me.code, tip: "用手機相機掃一下，就知道我是誰",
});
export type PassFace = ReturnType<typeof passOf>;
