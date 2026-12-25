/** 按鈕裡、送出中的小圈圈（網頁版：交給瀏覽器轉，不佔用程式）。 */
export function Spinner({ size = 20, color }: { size?: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ animation: "hg-spin .8s linear infinite", flex: "none" }}>
      <circle cx={12} cy={12} r={9} fill="none" stroke={color} strokeWidth={3} strokeOpacity={0.25} />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}
