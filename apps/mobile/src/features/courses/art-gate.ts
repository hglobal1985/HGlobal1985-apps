import { GATE_GUEST_TEXT, GATE_MEMBER_TEXT } from "@/api/client";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { flashText } from "@/ui/flash-notice";

/**
 * 非寰宇限制（杜杜龍 2026-12-16）：中心卡的課表、EDM、中心封面等大圖，訪客與非寰宇會員看得到小圖但不能點開放大。
 * 回傳擋下的原因（「請先註冊登入」／「本內容只限寰宇夥伴瀏覽」），不受限回 null。設定在 設定 › 非寰宇可瀏覽內容。
 */
export function useArtGate(): string | null {
  const { config } = useUiConfig();
  const { member } = useSession();
  const g = config.app.contentGate;
  if (!g?.on || !g.centerArt) return null;
  if (!member) return GATE_GUEST_TEXT;
  return member.nonHglobal ? GATE_MEMBER_TEXT : null;
}

/** 點大圖時先檢查：被擋下就跳一句話說明原因並回 true。 */
export const artBlocked = (reason: string | null): boolean => (reason ? (flashText(reason), true) : false);
