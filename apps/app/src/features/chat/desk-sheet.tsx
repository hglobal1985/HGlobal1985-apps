/** 管好幾個中心的人：先選要看哪一個中心的信箱。自己負責的在前面，有人寫來還沒看的標數字。 */
import { useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { BottomSheet, CountPill, EmptyState, Field, SheetRow, useSheetDismiss } from "@kit/ui";
import { asOfUnit, type ChatDesk, CENTER_BOX_NAME } from "@shared/chat.ts";
import { norm } from "@shared/text.ts";

export default function DeskSheet({ desk, onClose }: { desk: ChatDesk; onClose: () => void }) {
  return (
    <BottomSheet title={CENTER_BOX_NAME} subtitle="要看哪一個中心？" tall={desk.units.length > 6} onClose={onClose}>
      <Units desk={desk} />
    </BottomSheet>
  );
}
function Units({ desk }: { desk: ChatDesk }) {
  const close = useSheetDismiss();
  const [text, setText] = useState("");
  const list = desk.units.filter((u) => norm(u.name).includes(norm(text)));
  return (
    <View>
      {desk.units.length > 12 ? <Field kind="search" icon="search" placeholder="找中心" value={text} onChange={setText} clearable /> : null}
      {list.map((u) => (
        <SheetRow key={u.id} icon="business-outline" title={u.name} right={u.unread ? <CountPill tone="danger" count={u.unread} /> : undefined} chevron onPress={() => close(() => go(`/chat?as=${asOfUnit(u.id)}`))} />
      ))}
      {list.length ? null : <EmptyState compact icon="search" title="找不到這個中心" />}
    </View>
  );
}
