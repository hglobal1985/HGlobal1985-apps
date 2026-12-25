/** 紅色的「安裝至手機主畫面變成 App」提醒（通知設定、設定頁用）。不用提醒的時候什麼都不畫。`<InstallCard close />` 可以先關這一次。 */
import { lazy, Suspense, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Icon, IconButton, Text } from "@kit/ui";
import { pressInstall } from "./banner.tsx";
import { deviceNoun, useCanInstall } from "./state";

const Steps = lazy(() => import("./steps.tsx"));

export function InstallCard({ close }: { close?: boolean }) {
  const { c, sp, sz } = useTheme();
  const can = useCanInstall();
  const [off, setOff] = useState(false);
  const [teach, setTeach] = useState(false);
  if (!can || off) return null;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(60), paddingVertical: 8, paddingLeft: sp(14), paddingRight: close ? 4 : sp(12), borderRadius: 14, borderWidth: 2, borderColor: c.danger, backgroundColor: c.dangerSoft }}>
        <Icon name="phone-portrait-outline" size={30} color={c.danger} />
        <Text bold tone="danger" style={{ flex: 1 }}>{`安裝至${deviceNoun()}主畫面變成 App`}</Text>
        <Button label="安裝" size="small" variant="dangerSolid" onPress={() => void pressInstall().then((x) => x && setTeach(true))} />
        {close ? <IconButton icon="close" label="先關掉這一次" color={c.danger} onPress={() => setOff(true)} /> : null}
      </View>
      {teach ? (
        <Suspense fallback={null}>
          <Steps onClose={() => setTeach(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
