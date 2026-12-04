/** 繳交內容的方格（照片、影片、檔案、連結、文字）與留言區。 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Image, Linking, Platform, Pressable, Text, View } from "react-native";
import { EdmLightbox } from "@/features/courses/lightbox";
import { VideoViewer } from "@/ui/video-viewer";
import type { CommentView, FileView } from "@homework/contract";
import { api, API_BASE, openFile } from "@/api/client";
import { PixelBox } from "@/farm/pixel-box";
import { useSkin } from "@/farm/themes";
import { useColors } from "@/kit";
import { Avatar, Btn, confirmSheet, Field, flash, flashError, Section, Sheet, T } from "@/kit";

/** 快速留言：預設的表情與短句，一點就送出；也可以在下面自己輸入文字。 */
const QUICK = ["👍 做得好", "🌱 加油", "🎉 太棒了", "💪 很用心", "😊 謝謝"];
const ICON: Record<FileView["kind"], keyof typeof Ionicons.glyphMap> = { photo: "image-outline", video: "play-circle-outline", file: "document-text-outline", link: "link-outline", text: "create-outline" };

const sizeText = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** 看圖程式的「照片詳細資訊」（驚嘆號鈕）：檔名、大小、格式、上傳時間、繳交者。 */
function photoDetails(f: FileView, owner?: string): { label: string; value: string }[] {
  const rows = [{ label: "檔名", value: f.name || "照片" }, { label: "大小", value: sizeText(f.size) }];
  if (f.contentType) rows.push({ label: "格式", value: f.contentType.replace("image/", "").toUpperCase() });
  if (f.createdAt) {
    const d = new Date(f.createdAt.includes("T") ? f.createdAt : `${f.createdAt.replace(" ", "T")}Z`);
    if (!Number.isNaN(d.getTime())) rows.push({ label: "上傳時間", value: d.toLocaleString("zh-TW", { hour12: false, timeZone: "Asia/Taipei" }) });
  }
  if (owner) rows.push({ label: "繳交者", value: owner });
  return rows;
}

export function FileGrid({ files, onRemove, owner }: { files: FileView[]; onRemove?: (f: FileView) => void; /** 繳交者名字（照片詳細資訊顯示）。 */ owner?: string }) {
  const sk = useSkin();
  const c = useColors();
  const [text, setText] = useState<FileView | null>(null);
  const [photo, setPhoto] = useState<number | null>(null);
  const [video, setVideo] = useState<{ uri: string; title: string } | null>(null);
  const photos = files.filter((f) => f.kind === "photo" && f.url);
  if (!files.length) return null;
  const open = async (f: FileView) => {
    try {
      if (f.kind === "photo" && f.url) setPhoto(Math.max(0, photos.findIndex((p) => p.id === f.id)));
      else if (f.kind === "link" && f.url) {
        if (Platform.OS === "web") window.open(f.url, "_blank", "noopener");
        else await Linking.openURL(f.url);
      } else if (f.kind === "text") setText(f);
      else if (f.kind === "video") {
        // 短影片：在畫面裡直接播放（共用的影片檢視元件 VideoViewer），不用離開 App
        const { url } = await api<{ url: string }>("POST", `/files/${f.id}/ticket`);
        setVideo({ uri: API_BASE + url, title: f.name });
      } else await openFile(f.id);
    } catch (e) {
      flashError(e);
    }
  };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {files.map((f) => (
        <Pressable
          key={f.id}
          accessibilityRole="button"
          accessibilityLabel={`打開 ${f.name}`}
          onPress={() => open(f)}
          style={{ width: "31%", aspectRatio: 1, borderRadius: sk.hand ? 14 : 0, borderWidth: 3, borderColor: sk.hand ? sk.edge : "#6e4322", overflow: "hidden", backgroundColor: f.kind === "photo" ? "#e8cf90" : f.kind === "video" ? "#2e1b10" : "#f2cb90", alignItems: "center", justifyContent: "center", padding: 6, gap: 4 }}
        >
          {f.kind === "photo" && f.url ? (
            <Image source={{ uri: API_BASE + f.url }} resizeMode="cover" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} accessibilityLabel={f.name} />
          ) : (
            <>
              <Ionicons name={ICON[f.kind]} size={28} color={f.kind === "video" ? c.bg : c.greenDark} />
              <Text numberOfLines={2} style={{ fontSize: 12, textAlign: "center", color: f.kind === "video" ? c.bg : c.fg }}>
                {f.name}
              </Text>
            </>
          )}
          {onRemove && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`移除 ${f.name}`}
              onPress={async () => {
                if (await confirmSheet("移除這個檔案？", f.name, "移除", true)) onRemove(f);
              }}
              style={{ position: "absolute", top: 2, right: 2, width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
            >
              <View style={{ width: 24, height: 24, backgroundColor: "#d9443a", borderWidth: 2, borderColor: "#2e1b10", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="close" size={16} color="#fff" />
              </View>
            </Pressable>
          )}
        </Pressable>
      ))}
      {video ? <VideoViewer uri={video.uri} title={video.title} onClose={() => setVideo(null)} /> : null}
      {photo !== null && photos.length ? (
        // 看圖程式：共用元件（與行動大學同一個；兩指放大、左右滑換張、下載、分享）
        <EdmLightbox uri={photos[0]!.url!} title={photos[photo]?.name ?? "照片"} items={photos.map((p) => ({ uri: p.url!, title: p.name, details: photoDetails(p, owner) }))} index={photo} onClose={() => setPhoto(null)} />
      ) : null}
      <Sheet open={!!text} onClose={() => setText(null)} title={text?.name} footer={<Btn label="關閉" kind="cancel" onPress={() => setText(null)} />}>
        <T>{text?.body ?? ""}</T>
      </Sheet>
    </View>
  );
}

export function Comments({ submissionId, comments, onChange, canModerate }: { submissionId: string; comments: CommentView[]; onChange: () => void; canModerate?: boolean }) {
  const sk = useSkin();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<CommentView | null>(null);
  const send = async (body: string) => {
    setBusy(true);
    try {
      await api("POST", `/submissions/${submissionId}/comments`, { body });
      setText("");
      flash("已留言", "對方會收到通知");
      onChange();
    } catch (e) {
      flashError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <Section title={`留言${comments.length ? `（${comments.length}）` : ""}`} />
      {comments.map((cm) => (
        <Pressable key={cm.id} onLongPress={() => setMenu(cm)} style={{ flexDirection: cm.mine ? "row-reverse" : "row", gap: 8, alignItems: "flex-start" }}>
          <Avatar name={cm.name} sizePx={30} />
          <PixelBox tone={cm.mine ? "green" : "cream"} bw={2} pad={8} gap={2} style={{ flexShrink: 1, maxWidth: "78%" }}>
            <T tiny muted={!cm.mine} style={cm.mine ? { color: "#fff" } : undefined}>
              {cm.name}・{cm.roleLabel}
            </T>
            <T small style={cm.mine ? { color: "#fff" } : undefined}>{cm.body}</T>
          </PixelBox>
          <Pressable accessibilityRole="button" accessibilityLabel="更多" onPress={() => setMenu(cm)} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="ellipsis-horizontal" size={18} color="#8a948e" />
          </Pressable>
        </Pressable>
      ))}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {QUICK.map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            accessibilityLabel={`快速留言：${q}`}
            disabled={busy}
            onPress={() => void send(q)}
            style={{ minHeight: 40, paddingHorizontal: 10, justifyContent: "center", backgroundColor: "#fff0c6", borderWidth: sk.hand ? 2.5 : 2, borderColor: sk.hand ? sk.edge : "#6e4322", borderRadius: sk.hand ? 12 : 0 }}
          >
            <Text style={{ fontSize: 14, fontWeight: "800", color: "#4a2c14" }}>{q}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <Field value={text} onChangeText={setText} placeholder="寫留言…" multiline style={{ minHeight: 44 }} />
        </View>
        <Btn
          small
          flex={false}
          label="送出"
          busy={busy}
          disabled={!text.trim()}
          onPress={() => void send(text)}
        />
      </View>
      <Sheet open={!!menu} onClose={() => setMenu(null)} title="這則留言" footer={<Btn label="關閉" kind="cancel" onPress={() => setMenu(null)} />}>
        {menu?.mine || canModerate ? (
          <Btn
            kind="grey"
            flex={false}
            label={menu?.mine ? "刪除我的留言" : "隱藏這則留言"}
            onPress={async () => {
              const m = menu!;
              setMenu(null);
              try {
                await api("POST", `/comments/${m.id}/hide`);
                flash(m.mine ? "已刪除" : "已隱藏");
                onChange();
              } catch (e) {
                flashError(e);
              }
            }}
          />
        ) : null}
        {!menu?.mine ? (
          <Btn
            kind="grey"
            flex={false}
            label="檢舉這則留言"
            onPress={async () => {
              const m = menu!;
              setMenu(null);
              try {
                await api("POST", "/reports", { target: `comment:${m.id}`, reason: "" });
                flash("已檢舉", "助教會處理");
              } catch (e) {
                flashError(e);
              }
            }}
          />
        ) : null}
      </Sheet>
    </View>
  );
}
