/**
 * 閒置到期的關機流程（杜杜龍 2026-12-24：容器收到關機訊號沒有結束，閒置照樣一直計費；規則見 docs/old-rules/file-manager.md「轉檔容器的關機」）。
 * 1. 還有檔案在轉（或剛收到）→ 不關。
 * 2. 先好好請它關機（stop＝SIGTERM），最多等 graceMs。
 * 3. 時間到還在跑 → 再確認一次沒有檔案在轉，就強制關閉（destroy＝SIGKILL）。
 */
export type IdleContainer = {
  running(): boolean;
  /** 有沒有已經交給容器、還沒回完的請求。 */
  busy(): boolean;
  stop(): Promise<void>;
  destroy(): Promise<void>;
};
export type IdleResult = "off" | "busy" | "stopped" | "destroyed" | "failed";

export async function closeIdle(c: IdleContainer, graceMs: number, pollMs = 250): Promise<IdleResult> {
  if (!c.running()) return "off";
  if (c.busy()) return "busy";
  // stop 自己出錯也要往下走：重點是最後一定要關掉。
  await c.stop().catch((e: unknown) => console.error("通知容器關機失敗", e));
  const end = Date.now() + graceMs;
  while (c.running() && Date.now() < end) await new Promise((ok) => setTimeout(ok, pollMs));
  if (!c.running()) return "stopped";
  if (c.busy()) return "busy";
  console.warn(`容器 ${graceMs / 1000} 秒內沒有自己關機，強制關閉`);
  try {
    await c.destroy();
    return "destroyed";
  } catch (e) {
    console.error("強制關閉失敗，下次閒置到期再試", e);
    return "failed";
  }
}
