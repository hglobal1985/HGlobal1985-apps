/** 信長什麼樣子（網頁）：放在隔開的框裡，不會跑程式，也不會影響到外面的畫面。 */
import { useTheme } from "@kit/theme";

export function MailView({ html, title }: { html: string; title: string }) {
  const { sz } = useTheme();
  return <iframe title={title} srcDoc={html} sandbox="allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height: sz(560), border: 0, borderRadius: 14, display: "block" }} />;
}
