/**
 * 封面和海報：課程、系列、區塊共用（杜杜龍 2027-01-01）。橫式封面、直式封面各一張：橫的可以自己傳，也可以從任何一張海報框一塊出來。
 * 課程和系列還可以放很多張海報，前台最上面會一起輪播（features/centers/reel.tsx）；順序就是這裡排的，第一張＝直式封面。
 * 海報那一區的操作和中心相簿一樣：點了放大、長按選起來、下面一排可以做的事（同一個 HoldBar）；上傳在背後做，可以離開（art-send.ts）。
 */
import { lazy, type ReactNode, Suspense, useState } from "react";
import { View } from "react-native";
import { useLayer } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { type Choice, choiceSheet, type CropBox, CropSheet, flashFail, flashText, fromPic, HoldBar, type HoldItem, Icon, Img, Lightbox, Loading, pickImages, Press, saveImages, SheetRow, Text } from "@kit/ui";
import type { Pic } from "@shared/content.ts";
import type { CoverItem } from "@shared/covers.ts";
import { LIMITS } from "@shared/studio.ts";
import { Frame } from "../albums/parts.tsx";
import { uploads } from "../files/uploads.ts";
import { type Art, dropPosters, leadPoster, postersIn, setPosters, shiftPosters } from "./art-list.ts";
import { type ArtHome, sendPosters } from "./art-send.ts";
import { CoverFrom } from "./cover-from.tsx";
import { TextCover } from "./head.tsx";
import { Hint } from "./parts.tsx";
import { picOf } from "./pics.ts";
import { sendImage } from "./send-image.ts";

const OrderPosters = lazy(() => import("./art-order.tsx"));
/** 正在框橫式封面的那一張：from＝從哪一張海報框的（沒有＝另外選的照片）。 */
type Job = { uri: string; start: CropBox | null; from?: string };
/** 一次最多選幾張：手機要先一張一張縮小，太多會等很久。 */
const ONCE = 20;

type ArtFieldProps = {
  id: string;
  place: "cover" | "series";
  art: Art;
  /** 網站上現在會顯示的橫式封面。 */
  now: Pic | null;
  /** 海報可以好幾張、在背後上傳；不給＝區塊只有一張，不輪播。 */
  home?: ArtHome;
  why?: string;
  /** 什麼都沒有時，網站上會怎麼顯示。 */
  none?: string;
  /** 沒有圖時寫在封面上的字。 */
  name?: string;
  /** 一律從最新的改：在背後傳好的隨時會加進來。 */
  onChange: (make: (a: Art) => Art) => void;
};
export function ArtField({ id, place, art, now, home, why, none = now ? "沒有自己的封面時，用系列的封面。" : "沒有封面時，網站上顯示課名。", name, onChange: put }: ArtFieldProps) {
  const { c, sp } = useTheme();
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState<number | null>(null);
  const all = postersIn(art);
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
  const lead = (key: string, ask = !art.cover) => {
    put((a) => leadPoster(a, key, !home));
    if (ask) setJob({ uri: picOf(key), start: null, from: key });
  };
  const add = async (as: "lead" | "more") => {
    const room = home ? LIMITS.posters - all.length : 1;
    if (room <= 0) return flashText(`海報最多放 ${LIMITS.posters} 張`, "bad");
    const got = (await pickImages({ max: 2400, many: as === "more" })).slice(0, Math.min(room, ONCE));
    if (!got.length) return;
    if (as === "more" && home) return sendPosters(home, got, !art.cover && !all.length ? (key) => setJob({ uri: picOf(key), start: null, from: key }) : undefined);
    await work(async () => {
      const { key } = await sendImage("edm", id, got[0]!.file);
      got[0]!.forget();
      lead(key);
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
      put((a) => ({ ...a, cover: null }));
      lead(key, true);
    });
  };
  const save = (j: Job, file: Blob, box: CropBox | null) =>
    work(async () => {
      const cover = await sendImage(place, id, file);
      put((a) => ({ ...a, cover: cover.key, ...(j.from && j.from === a.edm ? { rect: box, viewY: box?.y ?? 0 } : { rect: null }) }));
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
    else if (way === "drop") put((a) => ({ ...a, cover: null, rect: null, viewY: 0 }));
  };
  const tall = async (key: string) => {
    const way = await choiceSheet({
      title: "直式封面",
      options: [
        { key: "see", label: "放大看", icon: "expand" },
        { key: "swap", label: "換一張", sub: home ? "原本這一張留在後面一起輪播" : undefined, icon: "ph-upload-simple-bold" },
        { key: "crop", label: "框一塊當橫式封面", icon: "ph-crop-bold" },
        { key: "drop", label: "拿掉這一張", tone: "danger", icon: "ph-trash-bold" },
      ],
    });
    if (way === "see") setBig(0);
    else if (way === "swap") await add("lead");
    else if (way === "crop") crop(key);
    else if (way === "drop") put((a) => dropPosters(a, new Set([key])));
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
        <Slot label="直式封面" flex={3 / 4} why={why} disabled={off} onPress={() => void (art.edm ? tall(art.edm) : add("lead"))}>
          {art.edm ? <Img src={picOf(art.edm)} w={160} ratio={3 / 4} radius={14} eager /> : <Plus ratio={3 / 4} />}
        </Slot>
      </View>
      {home ? <Posters all={all} off={off} why={why} put={put} onAdd={() => void add("more")} onZoom={(key) => setBig(all.indexOf(key))} onCrop={crop} /> : null}
      <View>
        <CoverFrom look="row" start={place === "series" ? "series" : "list"} why={why} disabled={busy} onPick={(x) => void take(x)} />
        {art.edm || art.cover ? <SheetRow icon="ph-trash-bold" title={home ? "拿掉全部海報和封面" : "拿掉海報和封面"} danger why={why} disabled={busy} onPress={() => put((a) => ({ ...a, edm: null, cover: null, posters: [], rect: null, viewY: 0 }))} /> : null}
      </View>
      {!art.edm && !art.cover ? <Hint>{none}</Hint> : null}
      {job ? <CropSheet uri={job.uri} start={job.start} title="框出橫式封面" onDone={({ file, box }) => void save(job, file, box)} onClose={() => setJob(null)} /> : null}
      {big === null || big < 0 ? null : <Lightbox items={all.map((k) => ({ url: picOf(k) }))} start={big} onClose={() => setBig(null)} />}
    </View>
  );
}
type PostersProps = { all: readonly string[]; off: boolean; why: string | undefined; put: ArtFieldProps["onChange"]; onAdd: () => void; onZoom: (key: string) => void; onCrop: (key: string) => void };
/** 一起輪播的海報：和中心相簿同一種格子和操作。 */
function Posters({ all, off, why, put, onAdd, onZoom, onCrop }: PostersProps) {
  const { c, sp } = useTheme();
  const [wide, setWide] = useState(0);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [order, setOrder] = useState(false);
  const sending = uploads.use((l) => l.some((u) => !u.done));
  useLayer(!!picked, () => setPicked(null));
  const cols = Math.max(3, Math.floor(wide / sp(104)));
  const w = Math.floor((wide - 4 * (cols - 1)) / cols);
  const on = picked && new Set(all.filter((k) => picked.has(k)));
  const toggle = (key: string) => {
    if (why) return flashText(why);
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };
  return (
    <View style={{ gap: sp(6) }} onLayout={(e) => setWide(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 44 }}>
        <Text variant="callout" bold style={{ flex: 1 }}>
          {on ? (on.size ? `選了 ${on.size} 張` : "點海報就會選起來") : all.length ? `輪播的海報（${all.length} 張）` : "輪播的海報"}
        </Text>
        {all.length && !why ? (
          <Press label={on ? "不選了" : "選取海報"} onPress={() => setPicked(on ? null : new Set())} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: sp(8) }}>
            <Text bold tone="accent">{on ? "完成" : "選取"}</Text>
          </Press>
        ) : null}
      </View>
      {wide ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {all.map((key, i) => (
            <View key={key} style={{ width: w }}>
              <Frame pic={{ src: picOf(key) }} w={w} ratio={3 / 4} verb="放大" name={i ? `第 ${i + 1} 張海報` : "直式封面"} note={i ? String(i + 1) : "直式封面"} picked={on ? on.has(key) : undefined} onPress={() => (on ? toggle(key) : onZoom(key))} onLongPress={() => toggle(key)} />
            </View>
          ))}
          {on ? null : (
            <Press label={why ? `新增海報（${why}）` : "新增海報"} disabled={off} onPress={onAdd} style={{ width: w }}>
              <Plus ratio={3 / 4} />
            </Press>
          )}
        </View>
      ) : null}
      {on ? (
        <View style={{ borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, padding: 4 }}>
          <HoldBar items={keysFor(all, on, { put, onZoom, onCrop, onOrder: () => setOrder(true), done: () => setPicked(null) })} />
        </View>
      ) : null}
      <Hint>{sending ? "正在上傳，可以先離開這一頁：傳好會自動放上去。" : all.length > 1 ? "網站上會從封面開始，和這些海報一起自動輪播。長按一張可以移動順序、換封面、拿掉。" : "一次可以選很多張，直的、橫的都可以；有兩張以上就會自動輪播。"}</Hint>
      {order ? (
        <Suspense fallback={null}>
          <OrderPosters all={all} onDone={(list) => put((a) => setPosters(a, list))} onClose={() => setOrder(false)} />
        </Suspense>
      ) : null}
    </View>
  );
}
type Acts = { put: ArtFieldProps["onChange"]; onZoom: (key: string) => void; onCrop: (key: string) => void; onOrder: () => void; done: () => void };
/** 選了海報以後那一排：不能用的照樣在，按了說原因。 */
function keysFor(all: readonly string[], on: ReadonlySet<string>, x: Acts): HoldItem[] {
  const list = all.filter((k) => on.has(k));
  const [first] = list;
  const none = first ? undefined : "先點要的海報";
  const one = none ?? (list.length > 1 ? "一次只能選一張" : undefined);
  const then = (run: () => void) => () => (run(), x.done());
  return [
    { key: "up", label: "往前", icon: "ph-arrow-left-bold", why: none ?? (all.slice(0, list.length).every((k) => on.has(k)) ? "已經在最前面了" : undefined), act: () => x.put((a) => shiftPosters(a, on, -1)) },
    { key: "down", label: "往後", icon: "ph-arrow-right-bold", why: none ?? (all.slice(-list.length).every((k) => on.has(k)) ? "已經在最後面了" : undefined), act: () => x.put((a) => shiftPosters(a, on, 1)) },
    { key: "order", label: "排順序", icon: "ph-sort-ascending-bold", why: all.length < 2 ? "只有一張，不用排" : undefined, act: x.onOrder },
    { key: "lead", label: "直式封面", icon: "ph-star-bold", why: one ?? (first === all[0] ? "這一張就是直式封面" : undefined), act: then(() => x.put((a) => leadPoster(a, first!))) },
    { key: "crop", label: "橫式封面", icon: "ph-crop-bold", why: one, act: then(() => x.onCrop(first!)) },
    { key: "drop", label: "拿掉", icon: "ph-trash-bold", danger: true, why: none, act: then(() => x.put((a) => dropPosters(a, on))) },
    { key: "save", label: "下載", icon: "download-outline", why: none, act: () => void saveImages(list.map((k) => ({ url: picOf(k), name: `海報 ${all.indexOf(k) + 1}` }))) },
    { key: "see", label: "放大看", icon: "expand", why: one, act: () => x.onZoom(first!) },
  ];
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
