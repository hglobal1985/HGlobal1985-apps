/** 我的資料：搜尋引擎找不找得到、下載一份、隱私權政策。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { flashText, FormBlock, ListRow, saveMade, Spinner, SwitchRow } from "@kit/ui";
import { saveMine, useProfile } from "../data.ts";

export function MyData() {
  const { c } = useTheme();
  const { profile } = useProfile();
  const [busy, setBusy] = useState(false);
  const [want, setWant] = useState<boolean | null>(null);
  const setIndexable = async (indexable: boolean) => {
    setWant(indexable);
    try {
      await saveMine("me/save", { indexable }, indexable ? "搜尋引擎可以找到你的個人頁了" : "搜尋引擎不會再收錄你的個人頁");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setWant(null);
  };
  const download = async () => {
    setBusy(true);
    try {
      const { name, html } = await api<{ name: string; html: string }>("POST", "/id/me/export", {});
      await saveMade(html, name);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <FormBlock title="我的資料">
      <View>
        <SwitchRow icon="search-outline" label="讓搜尋引擎找得到我的個人頁" sub="打開以後，在 Google 搜你的名字可能會看到。平常是關的" value={want ?? profile?.indexable ?? false} disabled={!profile} onChange={(v) => void setIndexable(v)} />
        <ListRow icon="download-outline" title="下載我的資料" subtitle="會員中心存的、關於你的全部資料，打開就看得懂" right={busy ? <Spinner size={22} color={c.accent} /> : undefined} onPress={busy ? undefined : () => void download()} line />
        <ListRow icon="shield-checkmark-outline" title="隱私權政策" subtitle="收哪些資料、怎麼用、放多久" href="/privacy" />
      </View>
    </FormBlock>
  );
}
