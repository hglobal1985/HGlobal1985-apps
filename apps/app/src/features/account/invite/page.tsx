/** 邀請夥伴（/me/invite）：永遠不變的專屬註冊連結、先幫朋友填好的邀請卡、邀請了多少人。 */
import { useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { Button, EmptyState, FormBlock, MemberOnly, Screen, Skeleton, Text } from "@kit/ui";
import { inviteCodeOf, joinPath, type InviteStats } from "@shared/invite.ts";
import { ShareBody } from "@/features/share/share-button.tsx";
import { useProfile } from "../data.ts";
import { Cards } from "./cards.tsx";
import { Results } from "./results.tsx";
import { inviteText } from "./say.ts";

export default function InvitePage() {
  return (
    <MemberOnly title="登入後可以邀請朋友" body="每個人有一個自己的邀請連結，誰從你這裡來的，這裡都看得到。">
      <Page />
    </MemberOnly>
  );
}
function Page() {
  const stats = useApi<InviteStats>("/invite/mine");
  return (
    <Screen title="邀請夥伴" up="/me" crown onRefresh={stats.reload}>
      <MyLink />
      <Cards />
      <Results data={stats.data} fail={stats.fail} reload={stats.reload} />
    </Screen>
  );
}

/** 有會員編號＝專屬連結；還沒填編號的先請他填；訪客（無安麗會員）沒有邀請碼，分享網站就好。 */
function MyLink() {
  const viewer = useViewer();
  const { profile } = useProfile();
  const code = inviteCodeOf(viewer);
  if (code)
    return (
      <FormBlock title="我的註冊連結" hint="朋友從這裡註冊，你填過的系統、中心、上手會先幫他填好（他可以改）。這個連結永遠不會變。">
        <ShareBody title={`${viewer!.name} 邀請你加入`} url={joinPath(code)} say={(_t, url) => inviteText(viewer!.name, url)} />
        <Text variant="caption" tone="muted" center selectable>
          邀請碼 {code}
        </Text>
      </FormBlock>
    );
  if (!profile) return <Skeleton height={420} radius={16} />;
  if (profile.identity === "non_amway")
    return (
      <FormBlock title="把行動大學分享給朋友">
        <ShareBody title="寰宇行動大學" url="/" />
      </FormBlock>
    );
  return (
    <FormBlock title="我的註冊連結">
      <EmptyState compact icon="id-card-outline" title="先填你的會員編號" body="編號就是你的邀請碼，填好以後連結永遠不會變。" action={<Button label="填會員編號" href="/me/settings/profile?open=member_number" />} />
    </FormBlock>
  );
}
