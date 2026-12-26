/** 照片和影片的縮圖格：五種大小（一張一張看 → 最小，一年一年分），兩指打開或捏起來換，記在這台裝置。 */
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import { useTheme } from "@kit/theme";
import { kv } from "@kit/store";
import { List, Text, usePinch } from "@kit/ui";
import type { LockerFile } from "@shared/locker.ts";
import { type SortBy, type TileRow, tileRows, ZOOM_START, ZOOMS, zoomOf } from "./core.ts";
import { type Mark, markIn, settle, useWheelZoom } from "./hold";
import { Tile } from "./parts.tsx";

const KEY = "locker:zoom";
const GAP = 3;
/** 縮圖大小：0＝一張一張看、4＝最小。 */
export function useZoom(): { zoom: number; setZoom: (n: number) => void } {
  const [zoom, set] = useState(() => {
    const had = Number(kv.get(KEY) ?? ZOOM_START);
    return had >= 0 && had < ZOOMS ? had : ZOOM_START;
  });
  const setZoom = useCallback((n: number) => {
    const to = Math.max(0, Math.min(ZOOMS - 1, n));
    kv.set(KEY, String(to));
    set(to);
  }, []);
  return { zoom, setZoom };
}

type Props = { files: readonly LockerFile[]; by: SortBy; room: number; zoom: number; onZoom: (n: number) => void; picked: ReadonlySet<string> | null; onPick: (f: LockerFile) => void; hold: boolean };
export const TileGrid = memo(function TileGrid({ files, by, room, zoom, onZoom, picked, onPick, hold }: Props) {
  const { sp } = useTheme();
  const box = useRef<HostInstance>(null);
  const mark = useRef<Mark | null>(null);
  const { cols, group } = zoomOf(zoom, room);
  const w = Math.floor((room - GAP * (cols - 1)) / cols);
  const whole = cols === 1;
  const head = sp(40);
  const rows = useMemo(() => tileRows(files, cols, group, by), [files, cols, group, by]);
  const step = useCallback(
    (byOne: 1 | -1) => {
      mark.current = markIn(box);
      onZoom(zoom - byOne);
    },
    [zoom, onZoom],
  );
  const pinch = usePinch(step);
  useWheelZoom(box, step);
  // 換了大小：剛才在看的那一張留在原位。
  useLayoutEffect(() => {
    const m = mark.current;
    mark.current = null;
    if (!m) return;
    let top = 0;
    for (const r of rows) {
      if ("files" in r && r.files.some((f) => f.id === m.id)) return settle(box, m, top);
      top += ("files" in r ? w : head) + GAP;
    }
  }, [rows, w, head]);
  const render = (r: TileRow<LockerFile>) =>
    "title" in r ? (
      <View style={{ minHeight: head, justifyContent: "flex-end", paddingBottom: sp(6) }}>
        <Text bold>{r.title}</Text>
      </View>
    ) : (
      <View style={{ flexDirection: "row", gap: GAP, paddingBottom: whole ? sp(12) : 0 }}>
        {r.files.map((f) => (
          <Tile key={f.id} file={f} w={w} whole={whole} picked={picked ? picked.has(f.id) : undefined} onPick={onPick} hold={hold} />
        ))}
        {Array.from({ length: cols - r.files.length }, (_, i) => (
          <View key={i} style={{ flex: 1 }} />
        ))}
      </View>
    );
  return (
    <View ref={box} {...pinch}>
      <List items={rows} keyOf={(r) => r.key} rowHeight={w} gap={GAP} render={render} />
    </View>
  );
});
