/** 人名簿的人，在他的頁右邊：名字和其他寫法、他就是哪一位會員、上台的教材、刪除。 */
import { useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useViewer } from "@kit/session";
import { confirmDanger, FormBlock, ListRow } from "@kit/ui";
import { isSuper } from "@shared/member.ts";
import { act } from "../data.ts";
import { NameSheet } from "./name-sheet.tsx";

export function BookCard({ id, name, aliases }: { id: string; name: string; aliases: readonly string[] }) {
  const boss = isSuper(useViewer());
  const [open, setOpen] = useState(false);
  const wipe = async () => {
    if (!(await confirmDanger(`把${name}從人名簿刪掉？`, "他的資料、其他寫法都會刪掉，救不回來。別人填的上手會變回原來的字。", "刪除"))) return;
    if (await act("book/drop", { id, ok: "ok" }, "刪掉了")) go("/admin/book", "replace");
  };
  const at = encodeURIComponent(id);
  return (
    <FormBlock title="人名簿">
      <View>
        <ListRow icon="create-outline" title="名字和其他寫法" subtitle={aliases.length ? aliases.join("、") : "沒有其他寫法"} onPress={() => setOpen(true)} line />
        {boss ? <ListRow icon="git-merge-outline" title="他已經註冊了" subtitle="挑是哪一位會員，兩筆合成一個" href={`/admin/merge?a=${at}`} line /> : null}
        {boss ? <ListRow icon="mic-outline" title="上台的紀錄和照片" subtitle="在「上台的人」那一頁" href={`/admin/speakers?id=${at}`} line /> : null}
        {boss ? <ListRow icon="trash-outline" iconColor="danger" title="從人名簿刪掉" subtitle="救不回來" onPress={() => void wipe()} /> : null}
      </View>
      {open ? <NameSheet id={id} name={name} aliases={aliases} onClose={() => setOpen(false)} /> : null}
    </FormBlock>
  );
}
