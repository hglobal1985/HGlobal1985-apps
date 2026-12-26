import { useEffect, useState } from "react";

/** 停下來一會兒才算數的字：搜尋不用每打一個字就問一次伺服器。清空馬上生效。 */
export function useLate(text: string, ms = 280): string {
  const [late, setLate] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setLate(text), text ? ms : 0);
    return () => clearTimeout(t);
  }, [text, ms]);
  return text ? late : "";
}
