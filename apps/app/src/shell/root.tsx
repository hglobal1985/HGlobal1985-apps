/** 最外層（app/_layout）。順序：安全區 → 資料 → 主題 → 錯誤保護 → 外框 → 頁面。 */
import { View } from "react-native";
import { DataProvider } from "@kit/data";
import { skinReady, useSkin } from "@kit/skin";
import { SafeArea, ThemeProvider } from "@kit/theme";
import { KitHosts } from "@kit/ui";
import { Always } from "./always.tsx";
import { RootCrash } from "./crash.tsx";
import { Frame } from "./frame.tsx";
import { PageStack } from "./pages";

export default function Root() {
  const skin = useSkin();
  // 過節的那一款還在下載：先不畫，伺服器先畫好的外框留著，不會先綠再變紅。
  if (!skinReady.use()) return null;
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
