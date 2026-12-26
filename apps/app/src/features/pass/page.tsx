/**
 * 通行證（/me/pass）：我的行動條碼、照片、名字、獎銜、中心。報到、點餐、簽到、加好友都掃這一張。
 * 條碼永久不變，可以截圖、印出來。畫面上的都在自己的名片裡，不用另外問伺服器，所以沒有網路也打得開。
 */
import { useState } from "react";
import { View } from "react-native";
import { useViewer } from "@kit/session";
import { SkinPart } from "@kit/skin";
import { useTheme } from "@kit/theme";
import { Button, Card, ListRow, MemberOnly, personHref, Screen, shareIcon, TopBarButton } from "@kit/ui";
import { KIND_LABEL, type Viewer } from "@shared/member.ts";
import { isAutoCode, passUrl } from "@shared/pass.ts";
import { ShareSheet } from "../share/share-button.tsx";
import { passPicture } from "./picture";

export default function PassPage() {
  return (
    <Screen title="通行證" up="/me" right={<TopBarButton icon="scan-outline" label="掃別人的" href="/me/pass/scan" />}>
      <MemberOnly title="登入後就有你的通行證" body="報到、點餐、加好友，給人掃一下就好。" icon="qr-code-outline">
        <Mine />
      </MemberOnly>
    </Screen>
  );
}
function Mine() {
  const me = useViewer()!;
  const { sp, sz } = useTheme();
  const [share, setShare] = useState(false);
  const p = passOf(me);
  return (
    <>
      {/* 第一次打開要下載這一塊：先留好位置，下面的東西才不會跳一下 */}
      <View style={{ minHeight: sz(500) }}>
        <SkinPart
          part="pass"
          {...p}
          stats={[]}
          actions={
            <View style={{ flexDirection: "row", gap: sp(10) }}>
              <View style={{ flex: 1 }}>
                <Button fullWidth variant="secondary" icon="download-outline" label="存成圖片" why={p.code ? undefined : "還沒有條碼"} onPress={() => void passPicture(p)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button fullWidth icon={shareIcon()} label="分享名片" why={p.code ? undefined : "還沒有名片網址"} onPress={() => setShare(true)} />
              </View>
            </View>
          }
        />
      </View>
      <Card>
        <ListRow title="別人看到的我" subtitle="我的個人頁長什麼樣子" icon="eye-outline" href={personHref(me)} />
        <ListRow title="名片上要給人看什麼" subtitle="每一格都可以公開或隱藏" icon="options-outline" href="/me/settings/profile" />
        <ListRow title="掃別人的通行證" subtitle="對照片和名字，看是不是本人" icon="scan-outline" href="/me/pass/scan" line={false} />
      </Card>
      {share ? <ShareSheet title={`${me.name}的名片`} url={p.code!} onClose={() => setShare(false)} /> : null}
    </>
  );
}
/** 通行證上的字。系統先配的代碼只放在條碼裡，不印出來（會以為是他的會員編號）。 */
export const passOf = (me: Viewer) => ({
  name: me.name, avatar: me.avatar, rankName: me.rankName, badge: me.badge, center: me.center?.name ?? null, system: me.system, since: me.since,
  kindLabel: me.waiting.length ? "審核中" : KIND_LABEL[me.kind], code: me.code ? passUrl(me.code) : null, no: isAutoCode(me.code) ? null : me.code,
});
export type PassFace = ReturnType<typeof passOf>;
