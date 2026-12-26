/** 改一段逐字稿：能改的人按了就生效（可以復原）；其他人是幫忙改，送出去等總部看過。時間都不會動。 */
import { useState } from "react";
import { View } from "react-native";
import { api, put } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, Field, flashText, Text, undoBar } from "@kit/ui";
import { SPEECH_FIX_MAX, type Speech, type SpeechFixed, type SpeechLine, speechText } from "@shared/speech.ts";
import { again, type SpeechOf, speechPath, stamp } from "./part.ts";

export default function FixSheet({ at, s, p, onSay, onClose }: { at: SpeechOf; s: Speech; p: SpeechLine[]; onSay: (sec: number) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const before = speechText(p);
  const [v, setV] = useState(before);
  const [first, last] = [p[0]!, p[p.length - 1]!];
  const own = s.can.edit;
  const save = async (): Promise<void> => {
    const r = await api<SpeechFixed>("PUT", `${speechPath(at)}/text`, { part: first[3], from: first[0], to: last[1], before, after: v });
    put(speechPath(at), { ...s, lines: r.lines });
    if (r.how === "sent") flashText("送出了，總部看過就會換掉，謝謝你");
    else {
      if (r.undo) undoBar(r.undo, () => again(at));
      again(at);
    }
  };
  return (
    <EditSheet title={own ? "改這一段" : "幫忙改錯字"} subtitle={`從 ${stamp(first[0], s.start)} 開始`} dirty={v.trim() !== before} onSave={save} onClose={onClose} saveLabel={own ? "儲存" : "送出"} why={!own && !v.trim() ? "不可以整段空白" : undefined}>
      <Field label="這一段的字" value={v} onChange={setV} multiline rows={7} max={SPEECH_FIX_MAX} hint="只改聽錯的字就好，影片的時間不會動。" />
      <View style={{ gap: sp(8) }}>
        <Button fullWidth variant="secondary" icon="play" label="從這裡聽一次" onPress={() => onSay(first[0])} />
        <Text variant="callout" tone="muted">
          {own ? "整段清空再儲存，就是拿掉這一段（AI 把雜音聽成字的時候用）。改到人名、產品名，會自動記進詞庫，別的影片也會一起改好。" : "總部採用以後，大家看到的就會換掉，也會通知你。"}
        </Text>
      </View>
    </EditSheet>
  );
}
