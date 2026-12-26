/** 我的 → 設定 → 短影音：離開時聲音要不要繼續、字幕要不要顯示。記在這支手機，按了就生效；沒登入的人也能用。 */
import { useState } from "react";
import { View } from "react-native";
import { kv } from "@kit/store";
import { FormBlock, ListRow, Screen, SwitchRow } from "@kit/ui";
import { REEL_KEYS } from "@shared/stage.ts";

export default function ReelSettings() {
  const [back, setBack] = useState(() => kv.get(REEL_KEYS.back) === "1");
  const [cc, setCc] = useState(() => kv.get(REEL_KEYS.cc) !== "0");
  return (
    <Screen title="短影音" up="/me/settings">
      <FormBlock title="離開短影音的時候">
        <SwitchRow
          label="聲音繼續播"
          sub={back ? "切到別頁、關掉螢幕，聲音都繼續，播完自動接下一支。靜音的時候離開一樣會停。" : "現在離開就會停，回來從同一個地方接著看。"}
          value={back}
          onChange={(on) => (setBack(on), kv.set(REEL_KEYS.back, on ? "1" : "0"))}
        />
      </FormBlock>
      <FormBlock title="字幕">
        <View>
          <SwitchRow label="有字幕就顯示" sub="短影音右邊的 CC 也可以隨時開關" value={cc} onChange={(on) => (setCc(on), kv.set(REEL_KEYS.cc, on ? "1" : "0"))} />
          <ListRow title="字幕的樣子" subtitle="大小、顏色、字體" icon="text-outline" href="/me/settings/captions" />
        </View>
      </FormBlock>
    </Screen>
  );
}
