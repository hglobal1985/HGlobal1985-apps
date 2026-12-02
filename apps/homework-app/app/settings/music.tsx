import * as DocumentPicker from "expo-document-picker";
import { useState } from "react";
import { View } from "react-native";
import { api, upload } from "@/api/client";
import { reloadMusic } from "@/lib/sound";
import { useData, useSession } from "@/state/session";
import { Btn, Card, Empty, Note, Screen, Section, T, confirmSheet, flash, flashError } from "@/kit";
import { LoadingView } from "@/ui/state-views";
import type { MusicTrack } from "../../../homework-api/src/contract";

const mb = (n: number) => (n / 1048576).toFixed(1) + " MB";

/** 背景音樂（超級管理員）：新增的音樂存在 R2，所有人在遊戲裡隨機播放，音量固定為原曲的 20% 再降 30%、再降 50%。 */
export default function MusicPage() {
  const { data, reload } = useData<{ tracks: MusicTrack[] }>("/music");
  const { me } = useSession();
  const [busy, setBusy] = useState(false);
  const add = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true });
      if (r.canceled || !r.assets[0]) return;
      const a = r.assets[0];
      setBusy(true);
      const raw = await (await fetch(a.uri)).blob();
      const type = a.mimeType || raw.type || "audio/mp4";
      const title = (a.name || "新音樂").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_\d+$/, "").replace(/_/g, " ");
      await upload(`/admin/music?title=${encodeURIComponent(title)}`, new Blob([raw], { type }));
      reloadMusic();
      await reload();
      flash("已新增音樂", "所有人會隨機播放，音量是原曲的 20%");
    } catch (e) {
      flashError(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (t: MusicTrack) => {
    if (!(await confirmSheet(`刪除「${t.title}」？`, "刪除後所有人都不會再播放這首，檔案也會從儲存空間移除。", "刪除", true, true))) return;
    try {
      await api("DELETE", `/admin/music/${t.id}`);
      reloadMusic();
      await reload();
      flash("已刪除");
    } catch (e) {
      flashError(e);
    }
  };
  return (
    <Screen title="背景音樂">
      {me && me.superAdmin === false ? <Note tone="wait">只有超級管理員可以新增或刪除音樂。</Note> : null}
      <Note>遊戲裡的背景音樂會從這份清單隨機播放，音量固定為原曲的 20% 再降 30%、再降 50%。支援 m4a、mp3、aac、ogg、wav，每首上限 20 MB。</Note>
      <Btn icon="musical-notes-outline" label={busy ? "上傳中…" : "新增音樂"} busy={busy} disabled={busy} onPress={() => void add()} />
      <Section title={`音樂清單（${data?.tracks.length ?? 0} 首）`} />
      {!data ? (
        <LoadingView />
      ) : data.tracks.length === 0 ? (
        <Empty title="還沒有音樂" note="目前沒有背景音樂，請新增音樂。" />
      ) : (
        data.tracks.map((t) => (
          <Card key={t.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T bold numberOfLines={1}>{t.title}</T>
              <T tiny muted>{mb(t.size)}</T>
            </View>
            <Btn small flex={false} kind="grey" label="刪除" onPress={() => void remove(t)} />
          </Card>
        ))
      )}
    </Screen>
  );
}
