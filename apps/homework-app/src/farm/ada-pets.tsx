/**
 * 大花園的小動物（杜杜龍 2026-12-02）：預設小雞＋商店買的所有小動物「同時」出現（不是擇一、不取代），
 * 在花園裡自己慢慢走來走去（走走停停、會轉頭），點牠會跳起來並冒出對話泡泡。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { butterflyXml, chickXml } from "./ada-art";
import type { ArtName } from "./art";
import { Sprite } from "./sprite";
import { INK } from "./util";

/** "chick"＝預設小雞、ArtName＝有像素素材的小動物、"emoji:🐹"＝商店新增的小動物（表情符號）。 */
export type PetKind = string;
const SAY: Record<string, string[]> = {
  chick: ["嗶嗶！", "咕咕～", "今天也加油！"],
  butterfly: ["拍拍翅膀～", "花園好香！", "來追我呀！", "今天心情好好", "找到花蜜了！", "別抓我～"],
  cat: ["喵～", "呼嚕呼嚕", "摸摸我！"],
  bunny: ["蹦蹦！", "吃紅蘿蔔～", "好開心！"],
  dog: ["汪汪！", "陪我玩！", "尾巴搖搖～"],
};
/** 商店新增的小動物各自的互動文字（點牠會隨機說一句；沒有列到的用通用台詞）。 */
const SAY_EMOJI: Record<string, string[]> = {
  "🐹": ["瓜子呢？", "臉頰塞滿了！", "吱吱～"], "🦆": ["呱呱！", "我會游泳喔", "搖搖擺擺～"], "🐢": ["慢慢來…", "我不急～", "殼裡好舒服"],
  "🐸": ["呱呱呱！", "下雨了嗎？", "跳！"], "🦊": ["嘿嘿，聰明吧", "狐狐～", "有什麼好玩的？"], "🐼": ["竹子呢？", "滾來滾去～", "好想睡覺"],
  "🐨": ["抱抱樹～", "呼嚕…", "尤加利好吃"], "🐧": ["搖搖晃晃～", "好熱喔", "企企！"], "🦉": ["咕咕～", "夜晚才是我的時間", "我什麼都看到了"],
  "🐑": ["咩～", "軟綿綿！", "數我一隻羊"], "🐷": ["哼哼哼", "好餓喔", "滾泥巴！"], "🐿️": ["堅果～", "藏好了！", "咻咻跑"],
  "🦔": ["小心有刺！", "縮成一團", "刺刺但溫柔"], "🦄": ["夢幻～", "閃閃發亮！", "許個願吧"],
};
const GENERIC_SAY = ["你好呀！", "陪我玩！", "今天也加油！", "好開心～"];

function Pet({ kind, bounds, seed }: { kind: PetKind; bounds: { w: number; minY: number; maxY: number }; seed: number }) {
  // 活的東西一定要會動：不跟系統「減少動態效果」停止（杜杜龍 2026-12-02：買了鴨子卻不會動）
  const reduce = false;
  const flier = kind === "butterfly";
  const size = flier ? 28 : 38;
  const start = { x: ((seed * 97) % 100) / 100 * Math.max(10, bounds.w - size), y: bounds.minY + (((seed * 53) % 100) / 100) * Math.max(10, bounds.maxY - bounds.minY) };
  const pos = useRef(new Animated.ValueXY(start)).current;
  const hop = useRef(new Animated.Value(0)).current;
  const cur = useRef(start);
  const [face, setFace] = useState<1 | -1>(1);
  const [say, setSay] = useState("");
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bubble = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const wander = useCallback(() => {
    if (!alive.current) return;
    const tx = Math.random() * Math.max(10, bounds.w - size);
    const ty = bounds.minY + Math.random() * Math.max(10, bounds.maxY - bounds.minY);
    const dist = Math.hypot(tx - cur.current.x, ty - cur.current.y);
    const ms = Math.max(flier ? 700 : 900, (dist / (flier ? 70 : 34)) * 1000);
    setFace(tx >= cur.current.x ? 1 : -1);
    Animated.parallel([
      Animated.timing(pos, { toValue: { x: tx, y: ty }, duration: ms, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      Animated.sequence(Array.from({ length: Math.max(1, Math.round(ms / 380)) }, () => Animated.sequence([Animated.timing(hop, { toValue: -5, duration: 190, useNativeDriver: false }), Animated.timing(hop, { toValue: 0, duration: 190, useNativeDriver: false })])).flat()),
    ]).start(({ finished }) => {
      if (!alive.current) return;
      if (!finished) {
        timer.current = setTimeout(wander, 600); // 被打斷就再走一次，不會停在原地
        return;
      }
      cur.current = { x: tx, y: ty };
      hop.setValue(0);
      timer.current = setTimeout(wander, (flier ? 200 : 500) + Math.random() * (flier ? 900 : 2200));
    });
  }, [bounds.w, bounds.minY, bounds.maxY, pos, hop, flier]);

  useEffect(() => {
    alive.current = true;
    if (!reduce) timer.current = setTimeout(wander, 400 + seed * 350);
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      clearTimeout(bubble.current);
      pos.stopAnimation();
      hop.stopAnimation();
    };
  }, [wander, reduce, seed, pos, hop]);

  const poke = () => {
    const words = SAY[kind] ?? (kind.startsWith("emoji:") ? SAY_EMOJI[kind.slice(6)] : undefined) ?? (kind.startsWith("emoji:") ? GENERIC_SAY : SAY.chick!);
    setSay(words[Math.floor(Math.random() * words.length)]);
    clearTimeout(bubble.current);
    bubble.current = setTimeout(() => setSay(""), 1500);
    Animated.sequence([Animated.timing(hop, { toValue: -22, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: false }), Animated.timing(hop, { toValue: 0, duration: 220, easing: Easing.bounce, useNativeDriver: false })]).start();
  };

  return (
    <Animated.View style={{ position: "absolute", left: 0, top: 0, transform: pos.getTranslateTransform() }} pointerEvents="box-none">
      <Pressable onPress={poke} hitSlop={8} accessibilityRole="button" accessibilityLabel="小動物，點一下互動">
        <Animated.View style={{ transform: [{ translateY: hop }, { scaleX: face }] }}>
          {kind === "butterfly" ? <SvgXml xml={butterflyXml} width={26} height={21} /> : kind === "chick" ? <SvgXml xml={chickXml} width={size} height={size} /> : kind.startsWith("emoji:") ? <Text style={{ fontSize: 32 }}>{kind.slice(6)}</Text> : <Sprite name={kind as ArtName} px={2.4} />}
        </Animated.View>
        {say ? (
          <View pointerEvents="none" style={{ position: "absolute", left: -14, top: -30, minWidth: 66, alignItems: "center" }}>
            <View style={{ backgroundColor: "#fffdf0", borderWidth: 2.5, borderColor: INK, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: "900", color: INK }}>{say}</Text>
            </View>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

export function GardenPets({ pets, width, minY, maxY, fliers = [], flyMinY = 0 }: { pets: PetKind[]; width: number; minY: number; maxY: number; /** 會飛的昆蟲（蝴蝶）：在 flyMinY～maxY 之間（天空到草地）隨機飛。 */ fliers?: PetKind[]; flyMinY?: number }) {
  const bounds = { w: width, minY, maxY };
  const air = { w: width, minY: flyMinY, maxY };
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, width, height: maxY + 60 }}>
      {pets.map((k, i) => (
        <Pet key={k} kind={k} bounds={bounds} seed={i + 1} />
      ))}
      {fliers.map((k, i) => (
        <Pet key={`fly-${k}-${i}`} kind={k} bounds={air} seed={i + 7} />
      ))}
    </View>
  );
}
