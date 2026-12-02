import { useEffect, useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { Bob, Pop } from "./anim";
import type { ArtName } from "./art";
import { PixelBox, PixelButton } from "./pixel-box";
import { Sprite } from "./sprite";
import { GameText } from "./ui";

const KEY = "check.tour.v1";
async function seen(): Promise<boolean> {
  try {
    if (Platform.OS === "web") return window.localStorage.getItem(KEY) === "1";
    return (await SecureStore.getItemAsync(KEY)) === "1";
  } catch {
    return false;
  }
}
async function markSeen() {
  try {
    if (Platform.OS === "web") window.localStorage.setItem(KEY, "1");
    else await SecureStore.setItemAsync(KEY, "1");
  } catch {
    /* 存不起來就下次再看一次，不影響使用 */
  }
}

const STEPS: { art: ArtName; title: string; body: string }[] = [
  { art: "house", title: "歡迎來到花園！", body: "我是老園丁。這裡的每一份作業，都是一顆要種下的種子。我帶你認識一下。" },
  { art: "seed", title: "種子、發芽、開花、結果", body: "沒交是種子，存了草稿會發芽，送出會開花，班主任評分後就結出果實。被退回的作物會垂頭喪氣，改好再送出就能復活。" },
  { art: "letter", title: "上傳並送出作業", body: "照片、檔案、連結、心得都可以上傳，按「送出作業」就交出去了。截止前可以按「收回修改」。" },
  { art: "coin", title: "金幣可以逛商店", body: "完成任務就能領金幣，到商店買小動物和擺設把花園布置漂亮（金幣不影響成績）。每堂課是一座花圃，一起把整座花園種滿吧！" },
];

/** 新手導覽（老園丁，第一次進來會自動出現；「我的」頁可以再看一次）。 */
export function Tour({ forceOpen, onClose }: { forceOpen?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (forceOpen) {
      setI(0);
      setOpen(true);
      return;
    }
    let on = true;
    void seen().then((v) => on && !v && setOpen(true));
    return () => {
      on = false;
    };
  }, [forceOpen]);
  if (!open) return null;
  const st = STEPS[i];
  const last = i === STEPS.length - 1;
  const done = () => {
    void markSeen();
    setOpen(false);
    onClose?.();
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={done} statusBarTranslucent>
      <Pressable accessibilityRole="button" accessibilityLabel="略過導覽" onPress={done} style={{ flex: 1, backgroundColor: "rgba(46,27,16,0.6)", justifyContent: "center", padding: 20 }}>
        <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 420, alignSelf: "center" }}>
          <Pop key={i}>
            <PixelBox tone="cream" bw={4} pad={16} gap={10} innerStyle={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
                <Bob px={3}><Sprite name="farmer" px={4} /></Bob>
                <View style={{ flex: 1, alignItems: "flex-start", paddingBottom: 6 }}>
                  <Sprite name={st.art} px={st.art === "house" ? 2 : 4} />
                </View>
              </View>
              <GameText size={22}>{st.title}</GameText>
              <Text style={{ color: "#6e4f30", fontSize: 16, lineHeight: 24, fontWeight: "700" }}>{st.body}</Text>
              <View style={{ flexDirection: "row", gap: 6, justifyContent: "center" }}>
                {STEPS.map((_, k) => <View key={k} style={{ width: 10, height: 10, backgroundColor: k === i ? "#4a9a2c" : "#d9bf86" }} />)}
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                {i > 0 ? <PixelButton flex label="上一步" tone="cream" onPress={() => setI(i - 1)} /> : <PixelButton flex label="略過" tone="cream" onPress={done} />}
                <PixelButton flex label={last ? "開始逛花園！" : "下一步"} tone="green" onPress={() => (last ? done() : setI(i + 1))} />
              </View>
            </PixelBox>
          </Pop>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
