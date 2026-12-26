/** 停下來多久才算「看結果」：這時才去問比較慢的那一支。還在打字就回空字串。 */
import { useEffect, useState } from "react";

export function useSettled(q: string, ms = 900): string {
  const [v, setV] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setV(q), ms);
    return () => clearTimeout(t);
  }, [q, ms]);
  return v === q ? v : "";
}
