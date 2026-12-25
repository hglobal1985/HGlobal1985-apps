/** 最上面的提示條：用別人的身分看畫面、沒有網路、有新版。平常完全沒有，不佔位置。 */
import { lazy, Suspense } from "react";
import { useSession } from "@kit/session";
import { useOnline, useNewVersion } from "./watch";

const BarRows = lazy(() => import("./bar-rows"));

export function Bars() {
  const { viewAs, viewer } = useSession();
  const online = useOnline();
  const newer = useNewVersion();
  if (!viewAs && online && !newer) return null;
  return (
    <Suspense fallback={null}>
      <BarRows viewAs={viewAs} name={viewer?.name ?? null} online={online} newer={newer} />
    </Suspense>
  );
}
