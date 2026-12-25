/** 灌溉小樹苗：整頁讀取的動畫（五款隨機一款，不會連續同一款）。圖比較大，等超過 0.35 秒才下載。 */
import { useEffect, useState } from "react";
import { useTheme } from "../theme/theme.tsx";

let last = -1;
export function Sapling({ size = 150 }: { size?: number }) {
  const { sz } = useTheme();
  const [art, setArt] = useState<{ css: string; svg: string } | null>(null);
  useEffect(() => {
    let alive = true;
    import("./sapling-scenes").then(
      ({ CSS, SCENES }) => {
        if (!alive) return;
        let i = Math.floor(Math.random() * SCENES.length);
        if (i === last) i = (i + 1) % SCENES.length;
        last = i;
        setArt({ css: CSS, svg: SCENES[i]! });
      },
      () => undefined,
    );
    return () => void (alive = false);
  }, []);
  const w = Math.min(sz(size), window.innerWidth - 48);
  return (
    <div className="hgls" aria-hidden style={{ width: w, height: Math.round((w * 164) / 160) }}>
      {art ? (
        <>
          <style>{art.css}</style>
          <svg viewBox="0 -8 160 164" width={w} height={Math.round((w * 164) / 160)} dangerouslySetInnerHTML={{ __html: art.svg }} />
        </>
      ) : null}
    </div>
  );
}
