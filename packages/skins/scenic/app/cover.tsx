/** 首頁最上面那張圖：風景一張，會動的東西疊在上面。可以玩：點不同的地方有不同的聲音和動作。伺服器先畫的同一張在 ../stage.ts。 */
import { useRef } from "react";
import { type HostInstance, View } from "react-native";
import { ring } from "../../../kit/src/feel/feel.ts";
import { burst, rain } from "../../../kit/src/skin/burst";
import { Pic } from "../../../kit/src/skin/pic";
import { useRoom } from "../../../kit/src/theme/layout.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { through } from "../../../kit/src/theme/through.ts";
import { Press } from "../../../kit/src/ui/press";
import { Text } from "../../../kit/src/ui/text.tsx";
import { HOME_H, MID, type Scenic, type Toy } from "../spec.ts";
import { act, photo } from "./parts.tsx";

const spot = (el: HostInstance | null) => {
  const r = (el as unknown as Element | null)?.getBoundingClientRect?.();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined;
};
const hop = (el: HostInstance | null) => (el as unknown as Element | null)?.animate?.([{ transform: "none" }, { transform: "translateY(-9px) rotate(-2deg)", offset: 0.22 }, { transform: "none", offset: 0.46 }, { transform: "translateY(-6px) rotate(2deg)", offset: 0.7 }, { transform: "none" }], { duration: 720, easing: "ease-in-out" });

export function Cover({ x }: { x: Scenic }) {
  const { c, sp } = useTheme();
  const wide = useRoom() > 440;
  const actors = useRef<(HostInstance | null)[]>([]);
  const toys = useRef<(HostInstance | null)[]>([]);
  const at = useRef<{ x: number; y: number } | null>(null);
  const bits = x.bits.map((svg, i) => ({ svg, size: i % 2 ? 14 : 20 }));
  const play = (t: Toy, i: number) => {
    ring(t.sound);
    const to = at.current ?? spot(toys.current[i] ?? null);
    at.current = null;
    if (t.who !== undefined) hop(actors.current[t.who] ?? null);
    if (t.act === "rain") rain({ bits, n: 26, ms: 2400 });
    else burst({ ...(to ? { at: to } : {}), bits, n: 14, reach: 84, fall: 50, ms: 1100 });
  };
  /** 設計圖上的位置 → 從中間算起的位置：寬螢幕兩邊多出來的風景不影響。 */
  const put = ([l, t, w, h]: readonly number[]) => ({ position: "absolute", left: l! - MID, top: t! + 1, width: w!, height: h! }) as const;
  return (
    <View style={[{ height: HOME_H, borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: x.ground }, photo(x, wide ? "home-wide" : "home")]}>
      <View style={[{ position: "absolute", left: "50%", top: 0, width: 0, height: HOME_H - 2 }, through]}>
        {(x.actors ?? []).map((a, i) => (
          <View key={a.name ?? i} ref={(el) => void (actors.current[i] = el)} style={[put(a.box), { pointerEvents: "none" }]}>
            <View {...act(a.move)} style={[{ width: "100%", height: "100%" }, { ...(a.secs ? { animationDuration: `${a.secs}s` } : {}), ...(a.late ? { animationDelay: `${a.late}s` } : {}) } as object, a.name ? photo(x, `act-${a.name}`, "0 0", "100% 100%") : null]}>
              {a.svg ? <Pic svg={a.svg} w="100%" h="100%" /> : null}
            </View>
          </View>
        ))}
        {x.toys.map((t, i) => (
          <View key={t.label} ref={(el) => void (toys.current[i] = el)} onPointerDown={(e) => void (at.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })} style={put(t.box)}>
            <Press label={t.label} sound={false} squeeze="none" onPress={() => play(t, i)} style={{ flex: 1 }} />
          </View>
        ))}
      </View>
      <View style={{ position: "absolute", top: 8, left: 9, paddingHorizontal: sp(10), paddingVertical: 2, borderRadius: 10, backgroundColor: x.tag[0], pointerEvents: "none" }}>
        <Text bold style={{ color: x.tag[1] }}>
          {x.title}
        </Text>
      </View>
    </View>
  );
}
