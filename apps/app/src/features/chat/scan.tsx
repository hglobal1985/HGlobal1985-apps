import { Text } from "@kit/ui";

/** 手機 App 版還沒有相機掃描（網頁版在 scan.web.tsx）。 */
export default function Scan(_: { onCode: (text: string) => void; help?: string }) {
  return <Text tone="muted">請用手機的相機直接掃對方的行動條碼。</Text>;
}
