/**
 * 管理中心的外框（app/admin/_layout）：手機下面五格、平板和電腦左邊八個房間、右邊上面一條搜尋。
 * 底色固定一套，安靜好讀；按鈕、膠囊、開關、連結跟著佈景的主色換（AdminTheme）。每一頁用 AdminScreen（screen.tsx）；新的一頁登記在 packages/shared/src/pages/<區>.ts，選單自動出現。
 */
import { usePathname } from "expo-router";
import { View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { AdminTheme, BoxWidth, Insets, shadow, useSetFloor, useTheme } from "@kit/theme";
import { useVisible } from "@kit/theme/visible";
import { Avatar, Button, EmptyState, Icon, lazyPart, Loading, LoginPrompt, Press, SoundKey, Text } from "@kit/ui";
import { canAdmin } from "@shared/pages/index.ts";
import { isSuper } from "@shared/member.ts";
import { PageStack } from "@/shell/pages";
import { AdminBar } from "./bar.tsx";
import { FULL_RAIL_MIN, Rail, railWidth, useRail } from "./rail.tsx";
import { panel } from "./slots.ts";
import { useTodayCount } from "./today/count.ts";

const FindSheet = lazyPart(() => import("./find-sheet"));
const AddSheet = lazyPart(() => import("@/features/studio/add-sheet"));

export default function AdminFrame() {
  return (
    <AdminTheme>
      <Door />
    </AdminTheme>
  );
}
/** 誰進得來。會員中心還沒回答時先等，不可以說沒有權限。 */
function Door() {
  const { c } = useTheme();
  const { state, viewer } = useSession();
  if (viewer && (canAdmin(viewer) || isSuper(viewer))) return <Rooms name={viewer.name} avatar={viewer.avatar} />;
  return (
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: c.background }}>
      {state === "unknown" ? <Loading /> : !viewer ? <LoginPrompt title="登入後才能進管理中心" /> : <EmptyState icon="shield-checkmark" title="這裡是管理中心" body="有職務的人才會用到。需要的話，請跟杜杜龍說一聲。" action={<Button label="回首頁" onPress={() => go("/home", "back")} />} />}
    </View>
  );
}
function Rooms({ name, avatar }: { name: string; avatar: string | null }) {
  const { c, fs, sz, sp } = useTheme();
  const { width } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const path = usePathname();
  const { typing } = useVisible();
  const open = panel.use();
  useTodayCount();
  const rail = useRail();
  const railW = rail ? railWidth(width, fs(100) / 100) + safe.left : 0;
  const bar = !rail && !typing;
  const barH = sz(74) + safe.bottom;
  useSetFloor(rail ? safe.bottom : barH, true);
  const shut = () => panel.set(null);
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: c.background }}>
      {rail ? <Rail path={path} wide={width >= FULL_RAIL_MIN} width={railW} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {rail ? (
          <View {...({ dataSet: { bar: "top" } } as object)} style={{ zIndex: 1, flexDirection: "row", alignItems: "center", gap: sp(14), paddingTop: safe.top + sp(16), paddingRight: sp(6) + safe.right, paddingLeft: sp(8), paddingBottom: sp(4) }}>
            <Press squeeze="row" label="找東西" onPress={() => panel.set("find")} style={{ flex: 1, minHeight: sz(50), borderRadius: 999, backgroundColor: c.surface, flexDirection: "row", alignItems: "center", gap: sp(11), paddingHorizontal: sp(20), boxShadow: shadow.card }}>
              <Icon name="ph-magnifying-glass-bold" size={21} color={c.accentText} />
              <Text tone="muted" lines={1} style={{ flex: 1 }}>
                找人、找課、找設定，直接講一句話也可以
              </Text>
            </Press>
            <Avatar name={name} src={avatar} size={46} href="/me" />
            <View style={{ marginLeft: -sp(10) }}>
              <SoundKey />
            </View>
          </View>
        ) : null}
        <BoxWidth.Provider value={rail ? width - railW : null}>
          <Insets {...(rail ? { top: 0, left: 0 } : { bottom: bar ? barH : safe.bottom })}>
            <View style={{ flex: 1, minHeight: 0 }}>
              <PageStack />
            </View>
          </Insets>
        </BoxWidth.Provider>
        {bar ? <AdminBar path={path} height={barH} /> : null}
      </View>
      {open === "find" ? <FindSheet onClose={shut} /> : null}
      {open === "add" ? <AddSheet onClose={shut} /> : null}
    </View>
  );
}
