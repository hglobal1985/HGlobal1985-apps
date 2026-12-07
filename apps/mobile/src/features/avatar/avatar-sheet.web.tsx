import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { EdmCropper } from "@/features/admin/edm-cropper.web";
import { cropCompress, loadImage, type Rect } from "@/features/admin/image-tools";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SheetRow } from "@/ui/sheet-row";

/** 中央規定：約 256 px 的方形 JPEG、不超過 128 KB（串接指令三、5）。 */
const SIDE = 256;
const MAX_BYTES = 128 * 1024;
const PREVIEW = 88;

/** 先用 0.9 的畫質，太大就逐步降低，保證不超過 128 KB。 */
async function avatarJpeg(img: HTMLImageElement, rect: Rect): Promise<Blob> {
  for (const q of [0.9, 0.8, 0.7, 0.55, 0.4]) {
    const b = await cropCompress(img, rect, SIDE, q);
    if (b.size <= MAX_BYTES) return b;
  }
  throw Error("照片處理後還是太大，請換一張");
}

/** 一開始的裁切框：圖片正中間最大的正方形。 */
const centerSquare = (w: number, h: number): Rect => {
  const s = Math.min(w, h);
  return { x: Math.round((w - s) / 2), y: Math.round((h - s) / 2), w: s, h: s };
};

/**
 * 更換大頭照（杜杜龍 2026-12-07）：點頭像 → 「拍照／從相簿選擇／改回 Google 大頭照」→ 裁切（拖框移動、拖四角或雙指縮放、－／＋鈕）→ 儲存。
 * 照片在手機上裁好、縮成 256 px 方形 JPEG（≤128 KB）才送出，經行動大學轉給會員中心（照片只存在會員中心）。
 * 裁切中按取消、瀏覽器上一頁或手機返回手勢：先問「放棄？」（EditSheet 內建）。
 */
export function AvatarSheet({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const { refreshMember } = useSession();
  const camera = useRef<HTMLInputElement | null>(null);
  const album = useRef<HTMLInputElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 手機瀏覽器的「拍照」：capture＝直接開相機（電腦上沒有相機時會變成選檔案）。
  useEffect(() => {
    const make = (cap: boolean) => {
      const el = document.createElement("input");
      el.type = "file";
      el.accept = "image/*";
      if (cap) el.setAttribute("capture", "user");
      el.style.display = "none";
      el.onchange = () => {
        const f = el.files?.[0];
        el.value = "";
        if (f) void pick(f);
      };
      document.body.appendChild(el);
      return el;
    };
    camera.current = make(true);
    album.current = make(false);
    return () => {
      camera.current?.remove();
      album.current?.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (f: File) => {
    setError(null);
    setBusy(true);
    try {
      const im = await loadImage(f);
      setImg(im);
      setRect(centerSquare(im.naturalWidth, im.naturalHeight));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const done = async (r: { avatarUrl: string | null }) => {
    await refreshMember(0).catch(() => undefined);
    flashText(r.avatarUrl ? "大頭照已更換" : "已更新");
    onClose();
  };

  const save = async () => {
    if (!img || !rect || busy) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await avatarJpeg(img, rect);
      await done(await api<{ avatarUrl: string | null }>("POST", "/me/avatar", blob));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const pickGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await done(await api<{ avatarUrl: string | null }>("POST", "/me/avatar/google"));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  // 選照片與裁切用同一個面板（不關掉再開新的）：瀏覽器上一頁／手機返回手勢才會穩定攔下（裁切中＝先問「放棄？」）。
  const k = img && rect ? PREVIEW / rect.w : 1;
  return (
    <EditSheet title={img ? "裁切大頭照" : "更換大頭照"} onClose={onClose} onSave={img ? save : undefined} hideSave={!img} dirty={!!img} busy={busy && !!img} error={error}>
      {img && rect ? (
        <>
          <AppText variant="caption" tone="muted">
            拖動方框移動位置；拖四個角、雙指捏合或按下方「－／＋」調整大小。框內就是大頭照。
          </AppText>
          <EdmCropper src={img.src} imgW={img.naturalWidth} imgH={img.naturalHeight} aspect={1} value={rect} onChange={setRect} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.md }}>
            <div
              aria-label="大頭照預覽"
              style={{ width: PREVIEW, height: PREVIEW, borderRadius: PREVIEW / 2, backgroundImage: `url(${img.src})`, backgroundRepeat: "no-repeat", backgroundSize: `${img.naturalWidth * k}px ${img.naturalHeight * k}px`, backgroundPosition: `${-rect.x * k}px ${-rect.y * k}px`, border: `2px solid ${c.border}` }}
            />
            <AppText variant="callout" tone="muted">
              預覽
            </AppText>
          </View>
        </>
      ) : (
        <View>
          <SheetRow leading={<Icon name="camera-outline" size={26} color={c.accentText} />} title="拍照" subtitle="用相機拍一張新的大頭照" onPress={() => camera.current?.click()} disabled={busy} />
          <SheetRow leading={<Icon name="images-outline" size={26} color={c.accentText} />} title="從相簿選擇" subtitle="選好後可以自己調整裁切範圍" onPress={() => album.current?.click()} disabled={busy} />
          <SheetRow leading={<Icon name="logo-google" size={26} color={c.accentText} />} title="改回 Google 大頭照" subtitle="使用登入的 Google 帳號照片" onPress={() => void pickGoogle()} disabled={busy} />
          {busy ? (
            <AppText tone="muted" style={{ textAlign: "center", paddingTop: space.sm }}>
              處理中…
            </AppText>
          ) : null}
        </View>
      )}
    </EditSheet>
  );
}
