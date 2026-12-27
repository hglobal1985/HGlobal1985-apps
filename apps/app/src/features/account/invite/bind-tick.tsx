/**
 * 「讓對方與我綁定」：勾了，這一次的網址才帶邀請碼（平常的分享網址要短，不帶）。每次打開都是沒勾，只有事業經營者看得到。
 * 還沒填會員編號的人按了才請他填，不要一打開就問。
 */
import { go } from "@kit/layers";
import { useViewer } from "@kit/session";
import { Check } from "@kit/ui";
import { inviteCodeOf } from "@shared/invite.ts";

export function BindTick({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const viewer = useViewer();
  const code = inviteCodeOf(viewer);
  // 還沒通過審核、別的團隊的事業經營者也有自己的編號；會員消費者和訪客（無安麗會員）沒有這一項
  if (!viewer || viewer.kind === "consumer" || (viewer.kind === "outsider" && !code)) return null;
  return (
    <Check
      label="讓對方與我綁定"
      sub={code ? "他註冊時，系統、中心、上手會先帶入跟你填的一樣（他可以改）" : "要先填會員編號，按這裡去填"}
      value={value}
      onChange={(v) => (code ? onChange(v) : go("/me/settings/profile?open=member_number"))}
    />
  );
}
