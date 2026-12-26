/** 舊網站的某一頁：用不同身分看的樣子、有哪些功能；想加回來就複製那一句貼給 AI。 */
import { useState } from "react";
import { View } from "react-native";
import { apiUrl } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, copyText, Img, SegmentTabs, Text } from "@kit/ui";
import { OLD_WHO, type OldPage, type OldWho } from "@shared/after.ts";
import { OLD_SITE } from "./part.ts";

export default function OldSheet({ p, onClose }: { p: OldPage; onClose: () => void }) {
  const { c, sp } = useTheme();
  const list = (Object.keys(OLD_WHO) as OldWho[]).filter((w) => p.shots[w]);
  const [who, setWho] = useState<OldWho>(list[0]!);
  const files = p.shots[who] ?? [];
  // 整頁往下捲的那一張（第二張）已經包含第一張。
  const file = files[1] ?? files[0]!;
  return (
    <BottomSheet title={p.name} subtitle={p.url} tall onClose={onClose} footer={<Button fullWidth label="想加回來：複製給 AI 的話" onPress={() => void copyText(`把舊版的「${p.name}」加回來（舊程式：${p.code}）`)} />}>
      <View style={{ gap: sp(12) }}>
        {p.what.map((t) => (
          <Text key={t} variant="callout" tone="muted">
            {t}
          </Text>
        ))}
        {list.length > 1 ? <SegmentTabs options={list.map((w) => ({ key: w, label: OLD_WHO[w] }))} value={who} onChange={setWho} perRow={4} /> : null}
        <Shot key={file} src={apiUrl(`${OLD_SITE}/${file}`)} border={c.border} />
      </View>
    </BottomSheet>
  );
}
function Shot({ src, border }: { src: string; border: string }) {
  // 往下捲的長圖每一張高度都不一樣，載好才知道。
  const [ratio, setRatio] = useState(390 / 844);
  return (
    <View style={{ borderWidth: 1, borderColor: border, borderRadius: 14, overflow: "hidden" }}>
      <Img src={src} w={390} ratio={ratio} onRatio={setRatio} alt="舊網站的畫面" fallback="none" />
    </View>
  );
}
