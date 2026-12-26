/**
 * 換大頭照：從相簿選、拍一張、用登入帶來的那一張、拿掉；換了可以復原。「我的」和基本資料頁共用這一份。
 * 上過台的人，下面多一塊人物照：頭像先用人物照，沒有才用登入帳號帶來的（自己傳的大頭照永遠排第一張）。
 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, upload, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, CropSheet, flashText, lazyPart, Lightbox, pickImages, type Picked, SheetRow, shrinkImage, useSheetDismiss } from "@kit/ui";
import type { ProfileView, Saved } from "@shared/id-api.ts";
import type { Card } from "@shared/member.ts";
import type { PersonPhotos as Photos } from "@shared/people.ts";
import { took } from "./data.ts";

const PersonPhotos = lazyPart(() => import("../people/photos"));
type Who = Pick<Card, "name" | "avatar" | "own">;
type Done = Saved & { profile: ProfileView };
const PATH = "/id/me/avatar";
/** 會員中心存的就是這麼大。 */
const SIDE = 512;

export default function AvatarSheet({ who: mine, onClose }: { who: Who; onClose: () => void }) {
  const { data: said } = useApi<Photos>("/people/me/photos");
  const first = said?.items[0]?.url;
  /** 現在別人看到的那一張。 */
  const who: Who = first && !mine.own ? { ...mine, avatar: first } : mine;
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
      <Choices who={who} said={!!first} onPicked={setJob} onBig={() => setBig(true)} />
      {said?.person ? <PersonPhotos person="me" /> : null}
      {big && who.avatar ? <Lightbox items={[{ url: who.avatar, caption: who.name }]} onClose={() => setBig(false)} /> : null}
    </BottomSheet>
  );
}
function Choices({ who, said, onPicked, onBig }: { who: Who; /** 上台的人物照正在當頭像。 */ said: boolean; onPicked: (p: Picked) => void; onBig: () => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const pick = async (camera?: "front") => {
    const [p] = await pickImages({ camera, max: 2400 });
    if (p) onPicked(p);
  };
  const use = (what: "login" | "none", say: string) =>
    close(() => void api<Done>("POST", PATH, { use: what }).then((r) => took(r, say)).catch((e) => flashText(errorText(e), "bad")));
  const over = said && !who.own ? "你有人物照，頭像會先用下面的人物照" : undefined;
  const now = over ?? (who.avatar && !who.own ? "現在用的就是這一張" : undefined);
  return (
    <View style={{ gap: sp(2) }}>
      <View style={{ alignItems: "center", paddingBottom: sp(10) }}>
        <Avatar name={who.name} src={who.avatar} size={120} onPress={who.avatar ? onBig : undefined} />
      </View>
      <SheetRow icon="images-outline" title="從相簿選一張" subtitle={who.avatar ? undefined : "看得清楚臉的，同一個團隊的人比較認得出你"} onPress={() => void pick()} />
      <SheetRow icon="camera-outline" title="拍一張" onPress={() => void pick("front")} />
      <SheetRow icon="person-circle-outline" title="用登入帳號的照片" subtitle="LINE 或 Google 上的那一張" why={now} onPress={() => use("login", "換好了")} />
      <SheetRow icon="trash-outline" title="不放照片" subtitle="改用名字的第一個字" why={over ?? (who.avatar ? undefined : "現在沒有照片")} onPress={() => use("none", "拿掉了")} />
    </View>
  );
}
