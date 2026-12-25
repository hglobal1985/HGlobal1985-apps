/**
 * 「加入主畫面」教學：iPhone、iPad 一步一張圖，往左滑看下一步（杜杜龍 2026-12-15～17 定的樣子：字超級大、置中，第一步有「我已經安裝，不要再提醒」）；
 * 安卓等不到系統的安裝視窗時，用三句話說明。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, View } from "react-native";
import { useReducedMotion, useTheme } from "@kit/theme";
import { BottomSheet, Button, flashText, Icon, Press, Text } from "@kit/ui";
import { HOME_NAME } from "@shared/tab-title.ts";
import Picture, { type PicKind } from "./pictures";
import { isIos, isIpad, saidInstalled } from "./state";

export default function InstallSteps({ onClose }: { onClose: () => void }) {
  return isIos() ? <Apple onClose={onClose} /> : <Android onClose={onClose} />;
}

function Android({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="加入主畫面" onClose={onClose} closeLabel="我知道了">
      <View style={{ gap: 12 }}>
        <Text bold tone="danger">{`這支手機可能已經裝過了：先到桌面找找看有沒有「${HOME_NAME}」的圖示，點它打開就是 App。桌面上沒有，再照下面做：`}</Text>
        <Text>1. 點瀏覽器右上角的「⋮」。</Text>
        <Text>2. 選「加入主畫面」或「安裝應用程式」。</Text>
        <Text>{`3. 按「安裝」或「新增」，桌面就會出現「${HOME_NAME}」。`}</Text>
      </View>
    </BottomSheet>
  );
}

/** 一句話：單數格是要按的東西，畫成綠色「」。 */
type Step = { mark: string; say: string[]; pics: PicKind[] };
function Apple({ onClose }: { onClose: () => void }) {
  const { c, sz } = useTheme();
  const steps: Step[] = [
    isIpad() ? { mark: "1", say: ["點網址列右邊的", "分享"], pics: ["ipad-bar"] } : { mark: "1", say: ["點右下角", "⋯", "再點", "分享"], pics: ["iphone-bar", "iphone-menu"] },
    { mark: "2", say: ["往下滑，點", "加入主畫面"], pics: ["share"] },
    { mark: "3", say: ["按右上角", "加入"], pics: ["add"] },
    { mark: "✓", say: ["完成！主畫面出現", HOME_NAME], pics: ["home"] },
  ];
  const [at, setAt] = useState(0);
  const last = steps.length - 1;
  const x = useRef(new Animated.Value(0)).current;
  const now = useRef(0);
  const go = useMemo(
    () => (to: number) => {
      const next = Math.max(0, Math.min(last, to));
      x.setValue(next === now.current ? 0 : (next > now.current ? 1 : -1) * 60);
      now.current = next;
      setAt(next);
      Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
    },
    [x, last],
  );
  const drag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
        onPanResponderMove: (_, g) => x.setValue(g.dx),
        onPanResponderTerminate: () => go(now.current),
        onPanResponderRelease: (_, g) => go(now.current + (g.dx < -45 ? 1 : g.dx > 45 ? -1 : 0)),
      }),
    [x, go],
  );
  const step = steps[at]!;
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ gap: 12 }}>
        <Text center style={{ fontSize: 26, fontWeight: "900" }}>
          手動操作教學三步驟
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4 }}>
          {steps.map((s, i) => (
            <View key={s.mark} style={{ flexDirection: "row", alignItems: "center", flex: i < last ? 1 : undefined }}>
              <Press onPress={() => go(i)} label={i === last ? "完成" : `第 ${i + 1} 步`} aria-current={i === at ? "step" : undefined} style={{ width: sz(44), height: sz(44), borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: i > at ? c.border : i === last ? c.gold : c.accent, transform: [{ scale: i === at ? 1.12 : 1 }] }}>
                <Text bold style={{ fontSize: 20, color: i > at ? c.textMuted : i === last ? c.goldText : c.textOnAccent }}>
                  {s.mark}
                </Text>
              </Press>
              {i < last ? <View style={{ flex: 1, height: 3, marginHorizontal: 5, borderRadius: 2, backgroundColor: i < at ? c.accent : c.border }} /> : null}
            </View>
          ))}
        </View>
        <Animated.View {...drag.panHandlers} style={[{ gap: 12, transform: [{ translateX: x }] }, { touchAction: "pan-y" } as object]}>
          <Text center style={{ fontSize: 25, lineHeight: 34, fontWeight: "900" }}>
            {step.say.map((t, i) => (i % 2 ? <Text key={i} tone="accent" style={{ fontSize: 25, lineHeight: 34, fontWeight: "900" }}>{`「${t}」`}</Text> : t))}
          </Text>
          {step.pics.map((k) => (
            <Picture key={k} kind={k} name={HOME_NAME} />
          ))}
          {at < last ? <SwipeHint onPress={() => go(at + 1)} /> : null}
          {at === 0 ? (
            <Button
              label="我已經安裝，不要再提醒"
              fullWidth
              onPress={() => {
                saidInstalled();
                flashText("好的，不會再提醒安裝");
                onClose();
              }}
            />
          ) : null}
        </Animated.View>
      </View>
    </BottomSheet>
  );
}
/** 明顯的「向左滑」提示：箭頭左右晃；直接點也會到下一步。 */
function SwipeHint({ onPress }: { onPress: () => void }) {
  const { c, sz } = useTheme();
  const still = useReducedMotion();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(Animated.sequence([Animated.timing(x, { toValue: -12, duration: 600, useNativeDriver: true }), Animated.timing(x, { toValue: 0, duration: 600, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [x, still]);
  return (
    <Press onPress={onPress} style={{ minHeight: sz(56), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 999, borderWidth: 3, borderColor: c.accent, backgroundColor: c.accentSoft }}>
      <Animated.View style={{ flexDirection: "row", transform: [{ translateX: x }] }}>
        <Icon name="chevron-back" size={24} color={c.accentText} />
        <Icon name="ph-hand-swipe-left-fill" size={26} color={c.accentText} />
      </Animated.View>
      <Text tone="accent" style={{ fontSize: 22, fontWeight: "900" }}>
        向左滑，看下一步
      </Text>
    </Press>
  );
}
