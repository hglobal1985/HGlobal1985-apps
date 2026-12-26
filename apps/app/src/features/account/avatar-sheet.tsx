/**
 * 換大頭照：從相簿選、拍一張、用登入帶來的那一張、拿掉；換了可以復原。「我的」和基本資料頁共用這一份。
 * children 放在選項下面（上台的人物照）。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { api, errorText, upload } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, CropSheet, flashText, Lightbox, pickImages, type Picked, SheetRow, shrinkImage, useSheetDismiss } from "@kit/ui";
import type { ProfileView, Saved } from "@shared/id-api.ts";
import type { Card } from "@shared/member.ts";
import { took } from "./data.ts";

type Who = Pick<Card, "name" | "avatar" | "own">;
type Done = Saved & { profile: ProfileView };
const PATH = "/id/me/avatar";
/** 會員中心存的就是這麼大。 */
const SIDE = 512;

export default function AvatarSheet({ who, onClose, children }: { who: Who; onClose: () => void; children?: ReactNode }) {
  const [job, setJob] = useState<Picked | null>(null);
  const [big, setBig] = useState(false);
  const end = () => {
    job?.forget();
    onClose();
  };
  const send = async (file: Blob) => {
    flashText("正在換…", "plain");
    try {
      await took(await upload<Done>(PATH, (await shrinkImage(file, { max: SIDE })).file), "換好了");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  if (job) return <CropSheet uri={job.uri} ratio={1} title="剪大頭照" onDone={({ file }) => void send(file)} onClose={end} />;
  return (
    <BottomSheet title="大頭照" subtitle="大家都看得到；報到時工作人員會看照片認人" onClose={onClose}>
      <Choices who={who} onPicked={setJob} onBig={() => setBig(true)} />
      {children}
      {big && who.avatar ? <Lightbox items={[{ url: who.avatar, caption: who.name }]} onClose={() => setBig(false)} /> : null}
    </BottomSheet>
  );
}
function Choices({ who, onPicked, onBig }: { who: Who; onPicked: (p: Picked) => void; onBig: () => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const pick = async (camera?: "front") => {
    const [p] = await pickImages({ camera, max: 2400 });
    if (p) onPicked(p);
  };
  const use = (what: "login" | "none", say: string) =>
    close(() => void api<Done>("POST", PATH, { use: what }).then((r) => took(r, say)).catch((e) => flashText(errorText(e), "bad")));
  const now = who.avatar && !who.own ? "現在用的就是這一張" : undefined;
  return (
    <View style={{ gap: sp(2) }}>
      <View style={{ alignItems: "center", paddingBottom: sp(10) }}>
        <Avatar name={who.name} src={who.avatar} size={120} onPress={who.avatar ? onBig : undefined} />
      </View>
      <SheetRow icon="images-outline" title="從相簿選一張" subtitle={who.avatar ? undefined : "看得清楚臉的，同一個團隊的人比較認得出你"} onPress={() => void pick()} />
      <SheetRow icon="camera-outline" title="拍一張" onPress={() => void pick("front")} />
      <SheetRow icon="person-circle-outline" title="用登入帳號的照片" subtitle="LINE 或 Google 上的那一張" why={now} onPress={() => use("login", "換好了")} />
      <SheetRow icon="trash-outline" title="不放照片" subtitle="改用名字的第一個字" why={who.avatar ? undefined : "現在沒有照片"} onPress={() => use("none", "拿掉了")} />
    </View>
  );
}
