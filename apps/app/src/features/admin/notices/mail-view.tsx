/** 信長什麼樣子（手機 App）。 */
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { useTheme } from "@kit/theme";

export function MailView({ html, title }: { html: string; title: string }) {
  const { sz } = useTheme();
  return (
    <View aria-label={title} style={{ height: sz(560), borderRadius: 14, overflow: "hidden" }}>
      <WebView originWhitelist={["about:blank"]} source={{ html }} javaScriptEnabled={false} />
    </View>
  );
}
