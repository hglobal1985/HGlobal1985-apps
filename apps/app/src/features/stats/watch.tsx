/** 每一頁都在跑的統計小程式（shell/always.tsx 載入），畫面上沒有東西。 */
import { usePathname } from "expo-router";
import { useEffect } from "react";
import { useSession } from "@kit/session";
import { markMine, notePage, startVisits } from "./track";

export default function StatsWatch() {
  const path = usePathname();
  const boss = useSession().viewer?.roles.some((r) => r.role === "super_admin") ?? false;
  useEffect(() => {
    if (boss) markMine();
  }, [boss]);
  useEffect(startVisits, []);
  useEffect(() => notePage(path), [path]);
  return null;
}
