/** 不管在哪一頁都要跑的：先開在別的分頁時，閒下來就把短影音準備好；換了人就請離線程式清掉上一個人的。 */
import { useEffect } from "react";
import { useSession } from "@kit/session";
import { tellSw } from "../../../stage/run/offline.ts";
import { openStage, stageNow } from "./open-stage.web.ts";

/** 這一頁自己的東西先載完，過幾秒才準備。 */
const IDLE_MS = 3500;
type Net = { connection?: { saveData?: boolean; effectiveType?: string } };
const cheap = (): boolean => {
  const n = (navigator as Net).connection;
  return !n?.saveData && !/2g|3g/.test(n?.effectiveType ?? "");
};

export default function ReelsPart() {
  const { state, viewer, viewAs } = useSession();
  const id = viewer?.id ?? null;
  useEffect(() => {
    if (!viewAs && (state === "guest" || state === "member")) tellSw({ hg: "who", id });
  }, [state, id, viewAs]);
  useEffect(() => {
    if (stageNow() || !cheap()) return;
    const t = setTimeout(() => void openStage().catch(() => undefined), IDLE_MS);
    return () => clearTimeout(t);
  }, []);
  return null;
}
