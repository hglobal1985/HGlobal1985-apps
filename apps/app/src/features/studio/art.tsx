/**
 * 封面和海報：課程、系列、區塊共用（杜杜龍 2027-01-01）。橫式封面、直式封面各一張：橫的可以自己傳，也可以從任何一張海報框一塊出來。
 * 課程和系列還可以放很多張海報，前台最上面會一起輪播（features/centers/reel.tsx）；順序就是這裡排的，第一張＝直式封面。
 */
import { type ReactNode, useRef, useState } from "react";
import { View } from "react-native";
import { upload } from "@kit/data";
import { useTheme } from "@kit/theme";
import { type Choice, choiceSheet, type CropBox, CropSheet, flashFail, flashText, fromPic, Icon, Img, Lightbox, Loading, pickImages, Press, SheetRow, Text } from "@kit/ui";
import type { Pic } from "@shared/content.ts";
import type { CoverItem } from "@shared/covers.ts";
import { LIMITS, type RectDoc } from "@shared/studio.ts";
import { CoverFrom } from "./cover-from.tsx";
import { TextCover } from "./head.tsx";
import { Hint } from "./parts.tsx";
import { picOf } from "./pics.ts";

export type Place = "cover" | "edm" | "lesson" | "series" | "logo" | "brand" | "person";
type Saved = { key: string; url: string; width: number; height: number; bytes: number };
/** 傳一張圖，回它的鑰匙。id＝放在誰底下（課程、系列編號）；新的還沒有編號就不給。 */
export const sendImage = (place: Place, id: string, file: Blob): Promise<Saved> => upload<Saved>(`/images/${place}${id ? `?for=${encodeURIComponent(id)}` : ""}`, file, { headers: { "content-type": file.type || "image/jpeg" } });

export type Art = { edm: string | null; cover: string | null; posters: string[]; rect: RectDoc | null; viewY: number };
/** 正在框橫式封面的那一張：from＝從哪一張海報框的（沒有＝另外選的照片）。 */
type Job = { uri: string; start: CropBox | null; from?: string };
/** 一次最多選幾張：一張一張傳，太多會等很久。 */
const ONCE = 12;

type ArtFieldProps = { id: string; place: "cover" | "series"; art: Art; /** 網站上現在會顯示的橫式封面。 */ now: Pic | null; /** 區塊只有一張海報，不輪播。 */ single?: boolean; why?: string; /** 什麼都沒有時，網站上會怎麼顯示。 */ none?: string; /** 沒有圖時寫在封面上的字。 */ name?: string; onChange: (a: Art) => void };
export function ArtField({ id, place, art, now, single = false, why, none = now ? "沒有自己的封面時，用系列的封面。" : "沒有封面時，網站上顯示課名。", name, onChange }: ArtFieldProps) {
  const { c, sp } = useTheme();
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState<number | null>(null);
  // 一張一張傳的時候，他可能又改了別的：每次都接在最新的後面。
  const last = useRef(art);
  last.current = art;
  const put = (patch: Partial<Art>) => onChange((last.current = { ...last.current, ...patch }));
  const all = art.edm ? [art.edm, ...art.posters] : [];
  const off = busy || !!why;
  const crop = (key: string) => setJob({ uri: picOf(key), start: key === art.edm ? art.rect : null, from: key });
  const work = async (run: () => Promise<void>) => {
    setBusy(true);
    try {
      await run();
    } catch (e) {
      flashFail(e);
    } finally {
      setBusy(false);
    }
  };
  /** 放進新的直式封面：原本那張留在輪播裡。還沒有橫式封面的，馬上從這一張框。 */
  const lead = (key: string) => {
    const now = last.current;
    const old = now.edm;
    put({ edm: key, posters: [...(old && old !== key && !single ? [old] : []), ...now.posters.filter((k) => k !== key)], rect: null, viewY: 0 });
    if (!now.cover) setJob({ uri: picOf(key), start: null, from: key });
  };
  const add = async (as: "lead" | "more") => {
    const room = single ? 1 : LIMITS.posters - all.length;
    if (room <= 0) return flashText(`海報最多放 ${LIMITS.posters} 張`, "bad");
    const got = (await pickImages({ max: 2400, many: as === "more" })).slice(0, Math.min(room, ONCE));
    if (!got.length) return;
    await work(async () => {
      for (const p of got) {
        const { key } = await sendImage("edm", id, p.file);
        p.forget();
        if (as === "lead" || !last.current.edm) lead(key);
        else if (key !== last.current.edm && !last.current.posters.includes(key)) put({ posters: [...last.current.posters, key] });
      }
    });
  };
  const pickWide = async () => {
    const [p] = await pickImages({ max: 2400 });
    if (p) setJob({ uri: p.uri, start: null });
  };
  /** 挑到的那一張本來有海報：問要不要連海報一起拿。 */
  const take = async (x: CoverItem) => {
    const way = x.whole ? await choiceSheet({ title: x.title, options: [{ key: "both", label: "海報和封面都用" }, { key: "cover", label: "只當橫式封面" }] }) : "cover";
    if (!way) return;
    if (way === "cover") return setJob({ uri: x.pic, start: null });
    await work(async () => {
      const file = await fetch(x.whole!).then((r) => r.blob(), () => null);
      if (!file) return flashText("這張圖打不開，請換一張", "bad");
      const { key } = await sendImage("edm", id, file);
      put({ cover: null });
      lead(key);
    });
  };
  const save = (j: Job, file: Blob, box: CropBox | null) =>
    work(async () => {
      const cover = await sendImage(place, id, file);
      put({ cover: cover.key, ...(j.from && j.from === last.current.edm ? { rect: box, viewY: box?.y ?? 0 } : { rect: null }) });
    });
  const wide = async () => {
    const way = await choiceSheet({
      title: "橫式封面",
      options: [
        { key: "pick", label: art.cover ? "換一張" : "選一張橫的照片", icon: "ph-image-bold" },
        ...(art.edm ? [{ key: "crop", label: "從直式封面框一塊", sub: "海報不變，只拿其中一塊當橫式封面", icon: "ph-crop-bold" } as Choice] : []),
        ...(art.cover ? [{ key: "drop", label: "拿掉", tone: "danger", icon: "ph-trash-bold" } as Choice] : []),
      ],
    });
    if (way === "pick") await pickWide();
    else if (way === "crop") crop(art.edm!);
    else if (way === "drop") put({ cover: null, rect: null, viewY: 0 });
  };
  const poster = async (key: string) => {
    const i = all.indexOf(key);
    const swap = (by: -1 | 1) => {
      const next = [...all];
      [next[i], next[i + by]] = [next[i + by]!, next[i]!];
      put({ edm: next[0]!, posters: next.slice(1), ...(next[0] === art.edm ? {} : { rect: null, viewY: 0 }) });
    };
    const way = await choiceSheet({
      title: i ? `第 ${i + 1} 張海報` : "直式封面",
      options: [
        { key: "see", label: "放大看", icon: "expand" },
        ...(i ? [{ key: "lead", label: "設成直式封面", sub: "排到最前面", icon: "ph-star-bold" } as Choice] : [{ key: "swap", label: "換一張", sub: single ? undefined : "原本這一張留在後面一起輪播", icon: "ph-upload-simple-bold" } as Choice]),
        { key: "crop", label: "框一塊當橫式封面", icon: "ph-crop-bold" },
        ...(i > 1 ? [{ key: "up", label: "往前移", icon: "ph-arrow-left-bold" } as Choice] : []),
        ...(i && i < all.length - 1 ? [{ key: "down", label: "往後移", icon: "ph-arrow-right-bold" } as Choice] : []),
        { key: "drop", label: "拿掉這一張", tone: "danger", icon: "ph-trash-bold" },
      ],
    });
    if (way === "see") setBig(i);
    else if (way === "lead") put({ edm: key, posters: all.filter((k) => k !== key), rect: null, viewY: 0 });
    else if (way === "swap") await add("lead");
    else if (way === "crop") crop(key);
    else if (way === "up") swap(-1);
    else if (way === "down") swap(1);
    else if (way === "drop") {
      const rest = all.filter((k) => k !== key);
      put({ edm: rest[0] ?? null, posters: rest.slice(1), ...(i ? {} : { rect: null, viewY: 0 }) });
    }
  };
  return (
    <View style={{ gap: sp(10) }}>
      <View style={{ flexDirection: "row", gap: sp(10), alignItems: "flex-end" }}>
        <Slot label="橫式封面" flex={16 / 9} why={why} disabled={off} onPress={() => void (art.cover || art.edm ? wide() : pickWide())}>
          <Img {...fromPic(now)} w={420} ratio={16 / 9} radius={14} eager fallback={<TextCover title={name ?? ""} w={300} />}>
            {busy ? (
              <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: c.glass }}>
                <Loading />
              </View>
            ) : null}
          </Img>
        </Slot>
        <Slot label="直式封面" flex={3 / 4} why={why} disabled={off} onPress={() => void (art.edm ? poster(art.edm) : add("lead"))}>
          {art.edm ? <Img src={picOf(art.edm)} w={160} ratio={3 / 4} radius={14} eager /> : <Plus ratio={3 / 4} />}
        </Slot>
      </View>
      {single ? null : (
        <View style={{ gap: sp(6) }}>
          <Text variant="callout" bold>
            {art.posters.length ? `其他海報（${art.posters.length} 張）` : "其他海報"}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
            {art.posters.map((key, i) => (
              <Press key={key} label={`第 ${i + 2} 張海報：打開可以做什麼`} disabled={off} onPress={() => void poster(key)} style={{ width: "22%" }}>
                <Img src={picOf(key)} w={120} ratio={3 / 4} radius={12} />
              </Press>
            ))}
            <Press label={why ? `新增海報（${why}）` : "新增海報"} disabled={off} onPress={() => void add("more")} style={{ width: "22%" }}>
              <Plus ratio={3 / 4} />
            </Press>
          </View>
          <Hint>{art.edm && art.posters.length ? "網站上會從封面開始，和這些海報一起自動輪播。" : "一次可以選很多張，直的、橫的都可以；有兩張以上就會自動輪播。"}</Hint>
        </View>
      )}
      <View>
        <CoverFrom look="row" start={place === "series" ? "series" : "list"} why={why} disabled={busy} onPick={(x) => void take(x)} />
        {art.edm || art.cover ? <SheetRow icon="ph-trash-bold" title={single ? "拿掉海報和封面" : "拿掉全部海報和封面"} danger why={why} disabled={busy} onPress={() => put({ edm: null, cover: null, posters: [], rect: null, viewY: 0 })} /> : null}
      </View>
      {!art.edm && !art.cover ? <Hint>{none}</Hint> : null}
      {job ? <CropSheet uri={job.uri} start={job.start} title="框出橫式封面" onDone={({ file, box }) => void save(job, file, box)} onClose={() => setJob(null)} /> : null}
      {big === null ? null : <Lightbox items={all.map((k) => ({ url: picOf(k) }))} start={big} onClose={() => setBig(null)} />}
    </View>
  );
}
/** 封面的一格：上面寫是哪一種，按了可以換、可以框。兩格一樣高。 */
function Slot({ label, flex, why, disabled, onPress, children }: { label: string; flex: number; why?: string; disabled: boolean; onPress: () => void; children: ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ flex, minWidth: 0, gap: sp(4) }}>
      <Text variant="callout" bold lines={1}>
        {label}
      </Text>
      <Press label={`${label}：${why ?? "打開可以做什麼"}`} disabled={disabled} onPress={onPress}>
        {children}
      </Press>
    </View>
  );
}
/** 還沒有圖的那一格。 */
function Plus({ ratio }: { ratio: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: "100%", aspectRatio: ratio, borderRadius: 14, borderWidth: 2, borderStyle: "dashed", borderColor: c.border, alignItems: "center", justifyContent: "center" }}>
      <Icon name="ph-plus-bold" size={26} color={c.textMuted} />
    </View>
  );
}
