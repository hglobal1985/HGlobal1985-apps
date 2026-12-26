/** App 的標誌（書本幼苗）。手機 App 用包在裡面的圖檔；網頁見 app-mark.web.tsx。 */
import { Image } from "react-native";
import { useTheme } from "../theme/theme.tsx";

export function AppMark({ size = 38 }: { size?: number }) {
  const { sz } = useTheme();
  return <Image source={require("../../assets/app-mark.webp") as number} style={{ width: sz(size), height: sz(size), borderRadius: sz(size) * 0.24 }} />;
}
