/** 換大頭照：拍照、從相簿選、用登入帶來的那一張、拿掉。頭像一律公開（在會場要靠它認人）。 */
import { useState } from "react";
import { View } from "react-native";
import { errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, CropSheet, flashText, Lightbox, Loading, pickImages, SheetRow, shrinkImage, Text, useSheetDismiss } from "@kit/ui";
import type { ProfileView } from "@shared/id-api.ts";
import { saveMine } from "../data.ts";

const SIDE = 512;
export function AvatarSheet({ profile, onClose }: { profile: ProfileView; onClose: () => void }) {
  return (
    <BottomSheet title="大頭照" subtitle="大家都看得到；報到時工作人員會看照片認人" onClose={onClose}>
      <Choices profile={profile} />
    </BottomSheet>
  );
}
function Choices({ profile }: { profile: ProfileView }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [cut, setCut] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = async (camera: boolean) => {
    const [x] = await pickImages({ camera });
    if (x) setCut(x.uri);
  };
  const send = async (body: Blob | { use: "login" | "none" }, say: string) => {
    setBusy(true);
    try {
      await saveMine("me/avatar", body, say);
      close();
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  const has = !!profile.avatar;
  return (
    <View style={{ gap: sp(4) }}>
      <View style={{ alignItems: "center", paddingBottom: sp(10) }}>
        <Avatar name={profile.name} src={profile.avatar} size={120} onPress={has ? () => setBig(true) : undefined} />
      </View>
      {busy ? (
        <Loading />
      ) : (
        <>
          <SheetRow icon="images-outline" title="從相簿選一張" onPress={() => void pick(false)} />
          <SheetRow icon="camera-outline" title="拍一張" onPress={() => void pick(true)} />
          <SheetRow icon="person-circle-outline" title="用登入帶來的照片" subtitle="LINE、Google 帳號的大頭照" disabled={profile.avatarFrom === "login"} why={profile.avatarFrom === "login" ? "現在用的就是這一張" : undefined} onPress={() => void send({ use: "login" }, "換好了")} />
          <SheetRow icon="trash-outline" title="拿掉大頭照" danger disabled={!has} why={has ? undefined : "現在沒有照片"} onPress={() => void send({ use: "none" }, "拿掉了")} />
        </>
      )}
      {profile.identity === "business" && !has ? (
        <Text variant="callout" tone="muted">
          放一張看得清楚臉的照片，同一個團隊的人比較認得出你。
        </Text>
      ) : null}
      {cut ? <CropSheet title="剪大頭照" uri={cut} ratio={1} onDone={({ file }) => void shrinkImage(file, { max: SIDE }).then((x) => send(x.file, "換好了"))} onClose={() => setCut(null)} /> : null}
      {big ? <Lightbox items={[{ url: profile.avatar! }]} onClose={() => setBig(false)} /> : null}
    </View>
  );
}
