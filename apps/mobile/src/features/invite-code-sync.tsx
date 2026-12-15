import { useEffect } from "react";
import { refreshMyInvite, setMyInvite } from "@/lib/invite-link";
import { useSession } from "@/state/session";

/** 登入／換帳號時向伺服器要「我的邀請碼」（lib/invite-link.ts；杜杜龍 2026-12-15）；登出就清掉，分享回到一般網址。只放在根版面一處。 */
export function InviteCodeSync() {
  const { member } = useSession();
  const sub = member && !member.demo ? member.sub : null;
  useEffect(() => {
    if (sub) void refreshMyInvite();
    else setMyInvite({ code: null, needNumber: false });
  }, [sub]);
  return null;
}
