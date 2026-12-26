/** 換大頭照：拍照或選一張 → 框出要的那一塊 → 存好，可以復原。「我的」和基本資料頁共用。 */
import { useState } from "react";
import { api, errorText, upload } from "@kit/data";
import { BottomSheet, CropSheet, flashText, Lightbox, pickImages, SheetRow, shrinkImage, useSheetDismiss, type Picked } from "@kit/ui";
import type { ProfileView, Saved } from "@shared/id-api.ts";
import type { Card } from "@shared/member.ts";
import { took } from "@/features/account/data.ts";

type Done = Saved & { profile: ProfileView };
const PATH = "/id/me/avatar";
/** 大頭照最大這麼寬就夠清楚。 */
const SIDE = 800;

export default function AvatarSheet({ who, onClose }: { who: Pick<Card, "name" | "avatar">; onClose: () => void }) {
  const [job, setJob] = useState<Picked | null>(null);
  const [big, setBig] = useState(false);
  const end = () => {
    job?.forget();
    onClose();
  };
  const send = async (file: Blob) => {
    flashText("正在換…", "plain");
    try {
      const small = await shrinkImage(file, { max: SIDE });
      await took(await upload<Done>(PATH, small.file), "換好了");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  if (job) return <CropSheet uri={job.uri} ratio={1} title="框出大頭照" onDone={({ file }) => void send(file)} onClose={end} />;
  if (big && who.avatar) return <Lightbox items={[{ url: who.avatar, caption: who.name }]} onClose={onClose} />;
  return (
    <BottomSheet title="大頭照" onClose={onClose}>
      <Rows who={who} onPicked={setJob} onBig={() => setBig(true)} />
    </BottomSheet>
  );
}
function Rows({ who, onPicked, onBig }: { who: Pick<Card, "avatar">; onPicked: (p: Picked) => void; onBig: () => void }) {
  const close = useSheetDismiss();
  const pick = async () => {
    const [p] = await pickImages({ many: false, max: 2400 });
    if (p) onPicked(p);
  };
  const use = (what: "login" | "none") =>
    close(() => void api<Done>("POST", PATH, { use: what }).then((r) => took(r, "換好了")).catch((e) => flashText(errorText(e), "bad")));
  return (
    <>
      <SheetRow icon="camera-outline" title="拍照或選一張" onPress={() => void pick()} />
      {who.avatar ? <SheetRow icon="expand-outline" title="放大看" onPress={onBig} /> : null}
      <SheetRow icon="person-circle-outline" title="用登入帳號的照片" subtitle="LINE 或 Google 上的那一張" onPress={() => use("login")} />
      {who.avatar ? <SheetRow icon="trash-outline" title="不放照片" subtitle="改用名字的第一個字" onPress={() => use("none")} /> : null}
    </>
  );
}
