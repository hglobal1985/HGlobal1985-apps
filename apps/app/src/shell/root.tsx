/** 最外層（app/_layout）。順序：安全區 → 資料 → 主題 → 錯誤保護 → 外框 → 頁面。 */
import { View } from "react-native";
import { DataProvider } from "@kit/data";
import { useSkin } from "@kit/skin";
import { SafeArea, ThemeProvider } from "@kit/theme";
import { KitHosts } from "@kit/ui";
import { Always } from "./always.tsx";
import { RootCrash } from "./crash.tsx";
import { Frame } from "./frame.tsx";
import { PageStack } from "./pages";

export default function Root() {
  const skin = useSkin();
  return (
    <SafeArea>
      <DataProvider>
        <ThemeProvider look={skin.look}>
          <RootCrash>
            <View style={{ flex: 1 }}>
              <Frame>
                <PageStack />
              </Frame>
              <Always />
              <KitHosts />
            </View>
          </RootCrash>
        </ThemeProvider>
      </DataProvider>
    </SafeArea>
  );
}
