/** 主選單現在放大幾倍；外框（下面要留多高）和主選單自己用同一份。伺服器先畫的那一份在 stage/run/head.ts。 */
import { useMemo } from "react";
import { isDesk, useTablet } from "./device";
import { navFit } from "./fit.ts";
import { useTheme } from "./theme.tsx";
import { navHeight } from "./tokens.ts";

export function useNavFit(): { bar: number; text: number; pin: number; /** 下面那一排多高（不含手機底部的橫條）。 */ height: number } {
  const { fit } = useTheme();
  const tablet = useTablet();
  return useMemo(() => {
    const n = navFit(fit, tablet, isDesk());
    return { ...n, height: Math.round(navHeight * n.bar) };
  }, [fit, tablet]);
}
