/**
 * 影片播不出來時的按鈕（杜杜龍 2026-12-30）：不叫會員一直重試，按了就通知網站管理員去換影片。
 * 只有兩種情形還是「再試一次」：手機現在沒有網路（通知也送不出去）、開的是檔案不是課程影片。讀到一半斷掉的，兩個都給。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { api } from "@kit/data";
import { createStore } from "@kit/store";
import { Button, flashFail } from "@kit/ui";
import { offline } from "./net";
import { player, playing } from "./store.ts";

/** 這次打開 App 通知過的：換到別支再回來，不會叫他再按一次。 */
const told = createStore<ReadonlySet<string>>(new Set());

export function BadKeys({ children }: { children?: ReactNode }) {
  const lesson = playing.use((n) => n.track?.info?.lesson ?? null);
  const net = playing.use((n) => n.bad?.why === "net");
  const done = told.use((s) => !!lesson && s.has(lesson));
  const [busy, setBusy] = useState(false);
  const again = <Button label="再試一次" variant={lesson && !offline() ? "secondary" : "primary"} icon="refresh" onPress={player.play} />;
  if (!lesson || offline()) return again;
  const tell = async () => {
    setBusy(true);
    try {
      await api("POST", `/lessons/${encodeURIComponent(lesson)}/broken`);
      told.set((s) => new Set([...s, lesson]));
    } catch (e) {
      flashFail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
      {children}
      {done ? <Button label="已經通知了，謝謝你" icon="checkmark-circle" variant="secondary" disabled onPress={() => undefined} /> : <Button label="通知網站管理員" icon="ph-megaphone-fill" loading={busy} onPress={() => void tell()} />}
      {net ? again : null}
    </View>
  );
}
