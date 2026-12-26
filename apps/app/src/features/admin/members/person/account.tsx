/** 他的帳號：用哪幾種登入、哪幾台裝置、用過哪幾款 App、誰邀請來的。拿掉登入方式只有超級管理員可以。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { Button, ErrorLine, flashText, Fold, FormBlock, ListRow, LoginMark, SkeletonRows, Text, undoBar } from "@kit/ui";
import type { Device, PersonOne, Saved } from "@shared/id-api.ts";
import type { MemberDevice } from "@shared/device.ts";
import { isSuper } from "@shared/member.ts";
import { agoText, dayText, twDay } from "@shared/time.ts";
import { deviceIcon, deviceNote } from "../../../account/login/devices.ts";
import { idGet } from "../data.ts";
import { kept, oneUrl } from "./data.ts";

const day = (at: string): string => dayText(twDay(Date.parse(at)));
export function Account({ d }: { d: PersonOne }) {
  const viewer = useViewer();
  const boss = !!viewer && isSuper(viewer);
  const { id, since } = d.profile;
  const [gone, setGone] = useState<string[]>([]);
  const logins = d.logins.filter((l) => !gone.includes(l.provider));
  // 拿掉了要請他重新連，沒辦法還原：等五秒沒按復原才真的做
  const unlink = (provider: string, name: string) => {
    setGone((x) => [...x, provider]);
    const back = () => setGone((x) => x.filter((y) => y !== provider));
    undoBar(`拿掉 ${name} 登入`, { undo: back, commit: () => api<Saved & PersonOne>("POST", "/id/people/unlink", { id, provider }).then((r) => (kept(oneUrl(id), r, "拿掉了"), back())).catch((e) => (back(), flashText(errorText(e), "bad"))) });
  };
  return (
    <FormBlock title="帳號">
      <View>
        {logins.map((l) => (
          <ListRow
            key={l.provider} title={`用 ${l.name} 登入`} subtitle={l.lastAt ? `${agoText(l.lastAt)}用過` : `${day(l.linkedAt)}連上的`} leading={<LoginMark via={l.provider} size={26} />}
            right={boss && logins.length > 1 ? <Button size="small" variant="ghost" label="拿掉" onPress={() => unlink(l.provider, l.name)} /> : undefined} line
          />
        ))}
        {logins.length ? null : <ListRow icon="alert-circle-outline" title="沒有任何登入方式" subtitle="他進不來了，請到「幫人接回帳號」處理" line />}
        <ListRow icon="calendar-outline" title={`${day(since)}加入`} subtitle={d.invitedBy ? `${d.invitedBy.name}邀請的` : undefined} href={d.invitedBy ? `/admin/people/${d.invitedBy.id}` : undefined} line />
        {d.apps.length ? <ListRow icon="apps-outline" title={d.apps.map((a) => a.name).join("、")} subtitle="用過的 App" /> : null}
      </View>
      {boss && d.profile.registered ? (
        <Fold title="用過的裝置" nest>
          <Devices id={id} />
        </Fold>
      ) : null}
    </FormBlock>
  );
}
/** 登入中的（會員中心記的）和用來開行動大學的（型號、系統，查「誰的手機有問題」用）。 */
function Devices({ id }: { id: string }) {
  const on = useApi<{ devices: Omit<Device, "current">[] }>(idGet("people/devices", { id }));
  const used = useApi<{ list: MemberDevice[] }>(`/members/${id}/devices`);
  if (on.loading || used.loading) return <SkeletonRows count={2} />;
  return (
    <View>
      {on.fail || used.fail ? <ErrorLine message="有一部分讀不到，等一下再試" onRetry={() => void Promise.all([on.reload(), used.reload()])} /> : null}
      {on.data?.devices.map((x) => <ListRow key={x.id} dense icon={deviceIcon(x)} title={x.name} subtitle={`登入中・${deviceNote({ ...x, current: false })}`} line />)}
      {used.data?.list.map((x) => (
        <ListRow
          key={`${x.model}${x.browser}${x.screen}${x.standalone}`} dense icon={deviceIcon({ name: x.model, platform: "" })} title={[x.model, x.os].filter(Boolean).join("・")}
          subtitle={[x.browser, x.standalone ? "從主畫面打開" : "", `螢幕 ${x.screen}`, `${agoText(x.lastAt)}用過`].filter(Boolean).join("・")} line
        />
      ))}
      {on.data?.devices.length || used.data?.list.length ? null : (
        <Text variant="callout" tone="muted">
          還沒有紀錄。
        </Text>
      )}
    </View>
  );
}
