/** 帳號與登入（/me/settings/account）：用哪幾種方式登入、哪些裝置登入中、下載我的資料、刪除帳號。 */
import { MemberOnly, Screen } from "@kit/ui";
import { Devices } from "./device-list.tsx";
import { DeleteMe } from "./delete-me.tsx";
import { MyData } from "./my-data.tsx";
import { Ways } from "./ways.tsx";

export default function AccountPage() {
  return (
    <MemberOnly title="登入後可以管理自己的帳號">
      <Screen title="帳號與登入" up="/me/settings">
        <Ways />
        <Devices />
        <MyData />
        <DeleteMe />
      </Screen>
    </MemberOnly>
  );
}
