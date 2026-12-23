/** 信件預覽（網頁版）：原封不動顯示信的內容；連結另開視窗，不影響這一頁。 */
export function MailFrame({ html, height }: { html: string; height: number }) {
  return <iframe title="信件預覽" srcDoc={html.replace("<head>", '<head><base target="_blank">')} sandbox="allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height, border: 0, borderRadius: 12, background: "#f8f6ef" }} />;
}
