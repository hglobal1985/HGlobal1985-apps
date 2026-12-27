/** 用別人的眼光看（超級管理員）：選一種身分、一個獎銜，或指定一位會員。只能看，不能改。「我的」和後台「人」共用。 */
import { setViewAs } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Section, SheetRow, useSheetDismiss } from "@kit/ui";
import { View } from "react-native";
import { KIND_LABEL, KINDS } from "@shared/member.ts";
import { useForm } from "@/features/account/data.ts";
import { PersonPick } from "@/features/admin/parts/person-pick.tsx";

const NOTE = { partner: "還沒有獎銜的", consumer: "有會員編號、沒有經營", outsider: "還不是安麗會員" } as const;
export default function LookSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="用別人的眼光看" subtitle="看得到什麼、什麼打不開。只能看不能改，按最上面的「結束檢視」就回來。" tall onClose={onClose}>
      <Body />
    </BottomSheet>
  );
}
function Body() {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const ranks = useForm().data?.ranks ?? [];
  const look = (who: string) => close(() => setViewAs(who));
  return (
    <View style={{ gap: sp(14) }}>
      <Section title="指定一位會員" look="plain" gap={4}>
        <PersonPick label="" onPick={(p) => look(`member:${p.id}`)} />
      </Section>
      <Section title="照身分" look="plain" gap={0}>
        <SheetRow icon="person-outline" title="還沒登入的人" subtitle="第一次來、沒有帳號" onPress={() => look("kind:guest")} />
        {KINDS.map((k) => (
          <SheetRow key={k} icon="person-outline" title={KIND_LABEL[k]} subtitle={NOTE[k]} onPress={() => look(`kind:${k}`)} />
        ))}
      </Section>
      {ranks.length ? (
        <Section title="照獎銜" look="plain" gap={8}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
            {[...ranks].sort((a, b) => b.level - a.level).map((r) => (
              <Button key={r.code} size="small" variant="secondary" label={r.name} onPress={() => look(`rank:${r.code}`)} />
            ))}
          </View>
        </Section>
      ) : null}
    </View>
  );
}
