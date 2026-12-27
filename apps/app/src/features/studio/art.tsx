/** 海報（EDM）和封面：課程、系列共用。傳一張海報 → 框出一塊當封面；也可以只換封面、重新框一次。 */
import { useState } from "react";
import { View } from "react-native";
import { errorText, upload } from "@kit/data";
import { useTheme } from "@kit/theme";
import { choiceSheet, CropSheet, type CropBox, flashText, fromPic, Img, Lightbox, Loading, pickImages, Press, SheetRow } from "@kit/ui";
import type { Pic } from "@shared/content.ts";
import type { CoverItem } from "@shared/covers.ts";
import type { RectDoc } from "@shared/studio.ts";
import { CoverFrom } from "./cover-from.tsx";
import { TextCover } from "./head.tsx";
import { Hint } from "./parts.tsx";
import { picOf } from "./pics.ts";

export type Place = "cover" | "edm" | "lesson" | "series" | "logo" | "brand" | "person";
type Saved = { key: string; url: string; width: number; height: number; bytes: number };
/** 傳一張圖，回它的鑰匙。id＝放在誰底下（課程、系列編號）；新的還沒有編號就不給。 */
export const sendImage = (place: Place, id: string, file: Blob): Promise<Saved> => upload<Saved>(`/images/${place}${id ? `?for=${encodeURIComponent(id)}` : ""}`, file, { headers: { "content-type": file.type || "image/jpeg" } });

export type Art = { edm: string | null; cover: string | null; rect: RectDoc | null; viewY: number };
type Job = { uri: string; start: CropBox | null; /** 剛選的海報；沒有＝只換封面、或用原本的海報重新框。 */ poster?: Blob; again?: boolean };

type ArtFieldProps = { id: string; place: "cover" | "series"; art: Art; /** 網站上現在會顯示的圖。 */ now: Pic | null; why?: string; /** 什麼都沒有時，網站上會怎麼顯示。 */ none?: string; /** 沒有圖時寫在封面上的字。 */ name?: string; onChange: (a: Art) => void };
export function ArtField({ id, place, art, now, why, none = now ? "沒有自己的封面時，用系列的封面。" : "沒有封面時，網站上顯示課名。", name, onChange }: ArtFieldProps) {
  const { c, sp } = useTheme();
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState(false);
  const pick = async (poster: boolean) => {
    const [p] = await pickImages({ max: 2400 });
    if (p) setJob({ uri: p.uri, start: null, ...(poster ? { poster: p.file } : {}) });
  };
  /** 挑到的那一張本來有海報：問要不要連海報一起拿。 */
  const take = async (x: CoverItem) => {
    const way = x.whole ? await choiceSheet({ title: x.title, options: [{ key: "both", label: "海報和封面都用" }, { key: "cover", label: "只當封面" }] }) : "cover";
    if (!way) return;
    if (way === "cover") return setJob({ uri: x.pic, start: null });
    try {
      setJob({ uri: x.whole!, start: null, poster: await (await fetch(x.whole!)).blob() });
    } catch {
      flashText("這張圖打不開，請換一張", "bad");
    }
  };
  const save = async (j: Job, file: Blob, box: CropBox | null) => {
    setBusy(true);
    try {
      const [cover, edm] = await Promise.all([sendImage(place, id, file), j.poster ? sendImage("edm", id, j.poster) : null]);
      if (edm) onChange({ edm: edm.key, cover: cover.key, rect: box, viewY: box?.y ?? 0 });
      else if (j.again) onChange({ ...art, cover: cover.key, rect: box, viewY: box?.y ?? 0 });
      else onChange({ ...art, cover: cover.key, rect: null });
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: sp(8) }}>
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        <View style={{ flex: 1 }}>
          <Img {...fromPic(now)} w={420} ratio={16 / 9} radius={16} eager fallback={<TextCover title={name ?? ""} w={420} />}>
            {busy ? (
              <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: c.glass }}>
                <Loading />
              </View>
            ) : null}
          </Img>
        </View>
        {art.edm ? (
          <Press label="放大看海報" onPress={() => setBig(true)} style={{ width: "26%" }}>
            <Img src={picOf(art.edm)} w={120} fill fit="contain" radius={12} />
          </Press>
        ) : null}
      </View>
      <View>
        <SheetRow icon="ph-upload-simple-bold" title={art.edm ? "換一張海報" : "傳海報（EDM）"} subtitle="整張放在課程頁，再框出一塊當封面" why={why} disabled={busy} onPress={() => void pick(true)} />
        {art.edm ? <SheetRow icon="ph-crop-bold" title="重新框封面" subtitle="海報不變，換一塊當封面" why={why} disabled={busy} onPress={() => setJob({ uri: picOf(art.edm!), start: art.rect, again: true })} /> : null}
        <SheetRow icon="ph-image-bold" title={art.cover ? "只換封面" : "只傳封面"} subtitle="選一張橫的照片" why={why} disabled={busy} onPress={() => void pick(false)} />
        <CoverFrom look="row" start={place === "series" ? "series" : "list"} why={why} disabled={busy} onPick={(x) => void take(x)} />
        {art.edm || art.cover ? <SheetRow icon="ph-trash-bold" title={art.edm ? "拿掉海報和封面" : "拿掉封面"} danger why={why} disabled={busy} onPress={() => onChange({ edm: null, cover: null, rect: null, viewY: 0 })} /> : null}
      </View>
      {!art.edm && !art.cover ? <Hint>{none}</Hint> : null}
      {job ? <CropSheet uri={job.uri} start={job.start} onDone={({ file, box }) => void save(job, file, box)} onClose={() => setJob(null)} /> : null}
      {big && art.edm ? <Lightbox items={[{ url: picOf(art.edm) }]} onClose={() => setBig(false)} /> : null}
    </View>
  );
}
