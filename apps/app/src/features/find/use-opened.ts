/** 找課現在打開哪一格（網址的 ?in=）。換到別的分頁再回來，分頁列只會給乾淨的 /find：照剛剛那一格放回去，不會被收起來。 */
import { useLocalSearchParams, usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLayer } from "@kit/layers";
import { type Opened, openedOf } from "./memory.ts";

export function useOpened(): { opened: Opened | null; shut: () => void } {
  const p = useLocalSearchParams<{ in?: string; head?: string; tab?: string; by?: string }>();
  const here = usePathname() === "/find";
  const router = useRouter();
  /** back＝剛從別的分頁回來，網址還沒補上。 */
  const [was, setWas] = useState({ here, at: p.in, back: false });
  const clean = !p.in && !p.head && !p.tab && !p.by;
  const back = here && clean && !!was.at && (was.back || !was.here);
  const at = !here || back ? (was.at ?? p.in) : p.in;
  if (was.here !== here || was.at !== at || was.back !== back) setWas({ here, at, back });
  useEffect(() => {
    if (back) router.setParams({ in: at });
  }, [back, at, router]);
  const opened = useMemo(() => openedOf(at), [at]);
  const shut = useCallback(() => router.setParams({ in: undefined }), [router]);
  // 手機的上一頁先關掉打開的那一格；從裡面的課退回來，那一格還開著。
  useLayer(!!opened && here, shut, { inside: true });
  return { opened, shut };
}
