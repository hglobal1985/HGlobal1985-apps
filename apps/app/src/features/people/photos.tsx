/**
 * 一個人的人物照：可以放很多張，全站的頭像每秒輪流換。三張一列，每張下面兩顆小按鈕（裁切、移除），再下面切換公開、不公開（不公開的前台全部不出現，杜杜龍 2026-12-31）。
 * 換大頭照的面板、後台「上台的人」、編輯聲音教材、個人頁都放這一份，換大頭照也是放進這裡（杜杜龍 2026-12-31）：看到的和清單永遠一樣、整張原圖都留著。
 * person＝人物編號，或 "me"（沒有上過台就什麼都不顯示）。
 */
import { useState } from "react";
import { Image, View } from "react-native";
import { api, errorText, refresh, upload, useApi } from "@kit/data";
import { reloadSession, useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, type CropBox, CropSheet, ErrorLine, flashFail, flashText, Icon, IconButton, Img, lazyPart, Loading, pickImages, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { CoverItem } from "@shared/covers.ts";
import { boxOf, PERSON_PHOTO_MAX, type PersonPhoto, type PersonPhotos as Photos, type PhotoSave } from "@shared/people.ts";
import { CoverFrom } from "../studio/cover-from.tsx";

const PhotoViewer = lazyPart(() => import("../albums/viewer.tsx"));

/** 要剪的一張。whole＝剛選的整張（要一起上傳）；id＝重新裁切哪一張。 */
type Job = { id?: string; uri: string; start: CropBox | null; whole?: Blob; forget?: () => void };

type Props = { person: string; /** 多一顆「拍一張」（換大頭照用）。 */ camera?: boolean; /** 拿掉他自己換的那一張大頭照；沒給就只能看。 */ onDropOwn?: () => Promise<unknown> };
export default function PersonPhotos({ person, camera, onDropOwn }: Props) {
  const { c, sp } = useTheme();
  const { viewer } = useSession();
  const path = `/people/${person}/photos`;
  const { data, fail, reload } = useApi<Photos>(path, { fresh: 0 });
  const [jobs, setJobs] = useState<Job[]>([]);
  const [all, setAll] = useState(0);
  const [busy, setBusy] = useState(0);
  /** 正在換公開、不公開的那幾張（檔案要搬一下，別連按）。 */
  const [moving, setMoving] = useState<string[]>([]);
  const [big, setBig] = useState<number | null>(null);
  if (!data) return fail ? <ErrorLine message={errorText(fail)} onRetry={reload} /> : null;
  const who = data.person;
  if (!who) return null;
  const list = data.items;
  const more = data.more ?? [];
  /** 放大看：清單裡的在前面，不是從這裡放的接在後面。 */
  const views = [...list.map((x) => x.whole ?? x.url), ...more.map((x) => x.url)];
  const again = () => Promise.all([refresh(path, "/faces", "/people", "/admin/speakers", "/admin/members", "/find"), person === "me" || viewer?.avatar?.includes("/media/pub") ? reloadSession() : null]);
  const send = (file: Blob) => upload<{ key: string }>(`/images/person?for=${encodeURIComponent(who.id)}`, file, { headers: { "content-type": file.type || "image/jpeg" } });
  const save = async (j: Job, file: Blob, crop: CropBox | null) => {
    setBusy((n) => n + 1);
    try {
      const [cover, whole] = await Promise.all([send(file), j.whole ? send(j.whole) : null]);
      const body: PhotoSave = { ...(j.id ? { id: j.id } : {}), cover: cover.key, ...(whole ? { whole: whole.key } : {}), crop };
      const { undo } = await api<{ undo: UndoInfo }>("PUT", path, body);
      await again();
      // 好幾張接著剪時不出現「復原」：會蓋住下一張要拉的地方；放錯的，每一張下面都有移除。
      if (all === 1) undoBar(undo, again);
    } catch (e) {
      flashFail(e);
    } finally {
      setBusy((n) => n - 1);
    }
  };
  const pick = async (front?: "front") => {
    const got = await pickImages({ many: !front, camera: front, max: 2400 });
    const room = PERSON_PHOTO_MAX - list.length;
    if (got.length > room) flashText(`一個人最多 ${PERSON_PHOTO_MAX} 張，這次先放 ${Math.max(0, room)} 張`, "plain");
    const use = got.slice(0, Math.max(0, room));
    setAll(use.length);
    setJobs(use.map((p) => ({ uri: p.uri, start: null, whole: p.file, forget: p.forget })));
  };
  /** 從封面庫挑的：和剛選的照片一樣，整張留著、再框一塊。 */
  const take = async (x: CoverItem) => {
    if (list.length >= PERSON_PHOTO_MAX) return flashText(`一個人最多 ${PERSON_PHOTO_MAX} 張`, "plain");
    const uri = x.whole ?? x.pic;
    try {
      const whole = await (await fetch(uri)).blob();
      setAll(1);
      setJobs([{ uri, start: null, whole }]);
    } catch {
      flashText("這張圖打不開，請換一張", "bad");
    }
  };
  const crop = (x: PersonPhoto) => {
    const uri = x.whole ?? x.url;
    setAll(1);
    // 舊網站記的是「原圖的第幾點」，要先知道原圖多大才換算得出來。
    Image.getSize(uri, (w, h) => setJobs([{ id: x.id, uri, start: x.whole ? boxOf(x.crop, w, h) : null }]), () => flashText("這張照片打不開，請拿掉再重新上傳", "bad"));
  };
  const hide = async (x: PersonPhoto) => {
    setMoving((s) => [...s, x.id]);
    try {
      await api("PUT", `${path}/${x.id}`, { hidden: !x.hidden });
      await again();
      flashText(x.hidden ? "已公開，前台看得到這一張" : "已設為不公開，只有管理照片的人看得到");
    } catch (e) {
      flashFail(e);
    } finally {
      setMoving((s) => s.filter((id) => id !== x.id));
    }
  };
  const drop = async (x: PersonPhoto) => {
    try {
      const { undo } = await api<{ undo: UndoInfo }>("DELETE", `${path}/${x.id}`);
      await again();
      undoBar(undo, again);
    } catch (e) {
      flashFail(e);
    }
  };
  /** 這一張剪好或不要了，換下一張。 */
  const next = () =>
    setJobs(([done, ...rest]) => {
      done?.forget?.();
      return rest;
    });
  const job = jobs[0];
  return (
    <View style={{ gap: sp(12) }}>
      <Text bold>人物照{views.length ? `（${views.length} 張）` : ""}</Text>
      {views.length || busy ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: sp(8) }}>
          {list.map((x, i) => (
            <View key={x.id} style={{ width: "33.33%", alignItems: "center" }}>
              <Press label={`第 ${i + 1} 張${x.hidden ? "（不公開）" : ""}，放大看`} onPress={() => setBig(i)} style={{ width: "86%", opacity: x.hidden ? 0.45 : 1 }}>
                <Img src={x.url} w={110} ratio={1} radius={999} alt="" />
              </Press>
              <View style={{ flexDirection: "row" }}>
                <IconButton icon="ph-crop-bold" size={20} label={`裁切第 ${i + 1} 張`} onPress={() => crop(x)} />
                <IconButton icon="trash-outline" size={20} label={`移除第 ${i + 1} 張`} onPress={() => void drop(x)} />
              </View>
              <Press role="switch" aria-checked={!x.hidden} label={`公開第 ${i + 1} 張`} disabled={moving.includes(x.id)} onPress={() => void hide(x)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: sp(4), paddingHorizontal: sp(8) }}>
                <Icon name={x.hidden ? "eye-off-outline" : "eye-outline"} size={18} color={x.hidden ? c.textMuted : c.accentText} />
                <Text variant="caption" bold style={{ color: x.hidden ? c.textMuted : c.accentText }}>
                  {x.hidden ? "不公開" : "公開"}
                </Text>
              </Press>
            </View>
          ))}
          {more.map((x, i) => (
            <View key={x.url} style={{ width: "33.33%", alignItems: "center" }}>
              <Press label={`第 ${list.length + i + 1} 張，放大看`} onPress={() => setBig(list.length + i)} style={{ width: "86%" }}>
                <Img src={x.url} w={110} ratio={1} radius={999} alt="" />
              </Press>
              {x.from === "own" && onDropOwn ? (
                <IconButton icon="trash-outline" size={20} label="移除自己換的大頭照" onPress={() => void onDropOwn().then(again).catch(flashFail)} />
              ) : (
                <Text variant="caption" tone="muted" center>
                  {x.from === "own" ? "他換的大頭照" : "教材封面"}
                </Text>
              )}
            </View>
          ))}
          {busy ? (
            <View style={{ width: "33.33%", alignItems: "center" }}>
              <View style={{ width: "86%", aspectRatio: 1, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceMuted }}>
                <Loading />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
      <Button variant="secondary" icon="add" label={views.length ? "新增" : "上傳"} onPress={() => void pick()} />
      {camera ? <Button variant="secondary" icon="camera-outline" label="拍一張" onPress={() => void pick("front")} /> : null}
      <CoverFrom look="button" label="從封面照選" start="person" onPick={(x) => void take(x)} />
      {job ? <CropSheet key={job.uri} ratio={1} title={all > 1 ? `剪人物照（第 ${all - jobs.length + 1} 張，共 ${all} 張）` : "剪人物照"} uri={job.uri} start={job.start} onDone={({ file, box }) => void save(job, file, box)} onClose={next} /> : null}
      {big !== null && views[big] ? <PhotoViewer shots={views.map((src) => ({ src, title: who.name }))} start={big} onClose={() => setBig(null)} /> : null}
    </View>
  );
}
