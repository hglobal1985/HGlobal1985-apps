import { AppText } from "@/ui";

/** 信件預覽：App 版沒有網頁框，請用「寄一封給我自己」看。 */
export function MailFrame(_: { html: string; height: number }) {
  return <AppText tone="muted">請用網頁版預覽，或按「寄一封給我自己」。</AppText>;
}
