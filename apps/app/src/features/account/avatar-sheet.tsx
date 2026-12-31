/**
 * 換大頭照：從相簿選、拍一張、用登入帶來的那一張、拿掉；換了可以復原。「我的」和基本資料頁共用這一份。
 * 上過台的人，新照片一律放進「人物照」那份清單（整張原圖留著、每個人都能打開看），不另外存一份：以前這裡存的只有輪播看得到、清單找不到（杜杜龍 2026-12-31 回報）。
 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, CropSheet, flashFail, flashText, lazyPart, Lightbox, Loading, type Picked, pickImages, SheetRow, shrinkImage, useSheetDismiss } from "@kit/ui";
import type { Card } from "@shared/member.ts";
import type { PersonPhotos as Photos } from "@shared/people.ts";
import { useWhose } from "./whose.tsx";

const PersonPhotos = lazyPart(() => import("../people/photos"));
type Who = Pick<Card, "name" | "avatar" | "own">;
/** 會員中心存的就是這麼大。 */
const SIDE = 512;

export default function AvatarSheet({ who: mine, onClose }: { who: Who; onClose: () => void }) {
  const whose = useWhose();
  const person = whose.id ?? "me";
  const { data: said, loading } = useApi<Photos>(`/people/${person}/photos`);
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
      await whose.avatar((await shrinkImage(file, { max: SIDE })).file, "換好了");
    } catch (e) {
      flashFail(e);
    }
  };
  if (job) return <CropSheet uri={job.uri} ratio={1} title="剪大頭照" onDone={({ file }) => void send(file)} onClose={end} />;
  return (
    <BottomSheet title="大頭照" subtitle="大家都看得到；報到時工作人員會看照片認人" onClose={onClose}>
      {loading ? (
        <Loading />
      ) : (
        <>
          <Choices who={who} stage={!!said?.person} said={!!first} onPicked={setJob} onBig={() => setBig(true)} />
          {said?.person ? <PersonPhotos camera person={person} onDropOwn={() => whose.avatar("none", "拿掉了")} /> : null}
        </>
      )}
      {big && who.avatar ? <Lightbox items={[{ url: who.avatar, caption: who.name }]} onClose={() => setBig(false)} /> : null}
    </BottomSheet>
  );
}
function Choices({ who, stage, said, onPicked, onBig }: { who: Who; /** 上過台：選照片在下面的人物照。 */ stage: boolean; /** 上台的人物照正在當頭像。 */ said: boolean; onPicked: (p: Picked) => void; onBig: () => void }) {
  const { sp } = useTheme();
  const whose = useWhose();
  const close = useSheetDismiss();
  const pick = async (camera?: "front") => {
    const [p] = await pickImages({ camera, max: 2400 });
    if (p) onPicked(p);
  };
  const use = (what: "login" | "none", say: string) =>
    close(() => void whose.avatar(what, say).catch(flashFail));
  const over = said && !who.own ? `${whose.name ?? "你"}有人物照，頭像會先用下面的人物照` : undefined;
  const now = over ?? (who.avatar && !who.own ? "現在用的就是這一張" : undefined);
  return (
    <View style={{ gap: sp(2) }}>
      <View style={{ alignItems: "center", paddingBottom: sp(10) }}>
        <Avatar name={who.name} src={who.avatar} size={120} onPress={who.avatar ? onBig : undefined} />
      </View>
      {stage ? null : <SheetRow icon="images-outline" title="從相簿選一張" subtitle={who.avatar ? undefined : "看得清楚臉的，同一個團隊的人比較認得出你"} onPress={() => void pick()} />}
      {stage ? null : <SheetRow icon="camera-outline" title="拍一張" onPress={() => void pick("front")} />}
      <SheetRow icon="person-circle-outline" title="用登入帳號的照片" subtitle="LINE 或 Google 上的那一張" why={now} onPress={() => use("login", "換好了")} />
      <SheetRow icon="trash-outline" title="不放照片" subtitle="改用名字的第一個字" why={over ?? (who.avatar ? undefined : "現在沒有照片")} onPress={() => use("none", "拿掉了")} />
    </View>
  );
}
