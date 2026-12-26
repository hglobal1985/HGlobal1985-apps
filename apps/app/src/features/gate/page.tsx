/** 大門（登入）。沒登入成功時伺服器帶 ?why= 回來。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { leavePage } from "@kit/layers";
import { useSession } from "@kit/session";
import { safeBack, WHY } from "@kit/session/core.ts";
import { usePageTitle } from "@kit/ui/page-title";
import { Door } from "./door.tsx";

export default function GatePage() {
  const { back, why } = useLocalSearchParams<{ back?: string; why?: string }>();
  const { state } = useSession();
  usePageTitle("登入");
  const to = back ? safeBack(back) : "/home";
  // 已經登入的人（別的分頁剛登入、按上一頁回到這裡）：直接進去。
  useEffect(() => {
    if (state === "member" || state === "unsure") leavePage(to);
  }, [state, to]);
  return <Door to={to} note={(why && WHY[why]) || null} />;
}
