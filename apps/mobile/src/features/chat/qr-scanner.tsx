import { EmptyState } from "@/ui";

/** 手機 App 版還沒有相機掃描（網頁版在 qr-scanner.web.tsx）。 */
export function QrScanner(_: { onCode: (text: string) => void }) {
  return <EmptyState icon="qr-code-outline" title="請用網頁版掃描" body="這個版本還不能開相機掃描行動條碼。" />;
}
