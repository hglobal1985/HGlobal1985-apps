/** 畫面壞掉時：說一句白話、可以重新載入，並且悄悄回報。一頁壞掉不會連分頁列一起壞。 */
import { usePathname } from "expo-router";
import { Component, useEffect, type ReactNode } from "react";
import { View } from "react-native";
import { reportCrash } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Text } from "@kit/ui";
import { reloadIfStale, tryAgain } from "./crash-report";

export function PageCrash({ error, retry }: { error: unknown; retry: () => unknown }) {
  const { c, sp } = useTheme();
  const path = usePathname();
  useEffect(() => {
    // 網站剛更新、舊網頁找不到新的程式檔：自動重新載入最新版，不算壞掉。
    if (!reloadIfStale(error)) reportCrash(error, "render", path);
  }, [error, path]);
  return (
    <View role="alert" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: sp(24), gap: sp(14), backgroundColor: c.background }}>
      <Text variant="title" center>
        這個畫面暫時出了點問題
      </Text>
      <Text tone="muted" center>
        已經自動回報給我們。請按下面的按鈕再試一次。
      </Text>
      <Button label="再試一次" onPress={() => tryAgain(error, retry)} />
    </View>
  );
}
/** 最外層的保護：連外框都壞掉時才會看到。 */
export class RootCrash extends Component<{ children: ReactNode }, { bad: unknown }> {
  override state = { bad: null as unknown };
  static getDerivedStateFromError(bad: unknown) {
    return { bad: bad ?? new Error("unknown") };
  }
  override render() {
    return this.state.bad ? <PageCrash error={this.state.bad} retry={() => this.setState({ bad: null })} /> : this.props.children;
  }
}
