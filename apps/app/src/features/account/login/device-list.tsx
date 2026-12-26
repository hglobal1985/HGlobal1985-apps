/** 登入中的裝置：同一支手機的好幾款 App 算一台。登入永遠有效，只有在這裡按登出才會失效。 */
import { useState } from "react";
import { View } from "react-native";
import { api, put, refresh, useApi } from "@kit/data";
import { signOut } from "@kit/session";
import { Button, ErrorView, flashText, FormBlock, ListRow, Pill, SkeletonRows, undoBar } from "@kit/ui";
import type { Device } from "@shared/id-api.ts";
import { deviceIcon, deviceNote } from "./devices.ts";

const PATH = "/session/list";
/** 先列這幾台，其他按了再展開（用很久的人會有一長串舊手機）。 */
const SHOW = 5;

async function outEverywhere(): Promise<void> {
  await api("POST", "/session/end", { which: "all" });
  await signOut();
  flashText("每一台裝置都登出了");
}
export function Devices() {
  const { data, fail, reload } = useApi<{ devices: Device[] }>(PATH);
  const [all, setAll] = useState(false);
  if (!data) return <FormBlock title="登入中的裝置">{fail ? <ErrorView compact fail={fail} onRetry={reload} /> : <SkeletonRows count={3} />}</FormBlock>;
  const list = all ? data.devices : data.devices.slice(0, SHOW);
  const rest = data.devices.length - list.length;
  const end = (d: Device) => {
    put(PATH, { devices: data.devices.filter((x) => x !== d) });
    undoBar(`登出「${d.name}」`, { undo: () => put(PATH, data), commit: () => api("POST", "/session/end", { which: d.id }).finally(() => refresh(PATH)) });
  };
  return (
    <FormBlock title="登入中的裝置" hint="登入會一直有效。看到不認得的裝置，按登出就好。">
      <View>
        {list.map((d, i) => (
          <ListRow
            key={d.id}
            icon={deviceIcon(d)}
            title={d.name}
            subtitle={deviceNote(d)}
            right={d.current ? <Pill tone="success" label="這一台" /> : <Button size="small" variant="ghost" label="登出" onPress={() => end(d)} />}
            line={i < list.length - 1 || rest > 0}
          />
        ))}
        {rest > 0 ? <ListRow title={`看另外 ${rest} 台`} icon="chevron-down" onPress={() => setAll(true)} /> : null}
      </View>
      <Button
        variant="secondary"
        fullWidth
        icon="log-out-outline"
        label="登出每一台裝置"
        sub="每一款寰宇 App、這一台也會登出"
        onPress={() => undoBar("要登出每一台裝置了", { undo: () => undefined, commit: outEverywhere })}
      />
    </FormBlock>
  );
}
