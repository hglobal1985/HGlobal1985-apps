/** 聊天室左下角「＋」：照片、影片、檔案；我的雲端、我的上台、課程教材、好友名片。不能用的變灰，說清楚為什麼。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, flashText, Icon, lazyPart, pickFiles, pickImages, Press, Text, useSheetDismiss, type IconName } from "@kit/ui";
import type { LockerMine } from "@shared/locker.ts";
import { push } from "./outbox.ts";
import { Picker } from "./picker.tsx";
import { sendFiles, type At } from "./send-files.ts";

const CloudPick = lazyPart(() => import("./cloud-pick"));
const CoursePick = lazyPart(() => import("./course-pick"));
/** 只寫明確的文件類型：安卓只要遇到一個不認得的，就會改成先列出一大堆相片（杜杜龍 2026-12-19）。 */
const DOCS = "application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv,application/zip";
type Key = "photo" | "video" | "file" | "cloud" | "stage" | "course" | "person";
const ROWS: { key: Key; icon: IconName; label: string; cloud?: true }[][] = [
  [
    { key: "photo", icon: "image-outline", label: "照片", cloud: true },
    { key: "video", icon: "videocam-outline", label: "影片", cloud: true },
    { key: "file", icon: "document-outline", label: "檔案", cloud: true },
  ],
  [
    { key: "cloud", icon: "cloud-outline", label: "我的雲端", cloud: true },
    { key: "stage", icon: "mic-outline", label: "我的上台" },
    { key: "course", icon: "book-outline", label: "課程教材" },
    { key: "person", icon: "person-circle-outline", label: "好友名片" },
  ],
];
export default function Plus({ conv, sec, onClose, onSent }: At & { onClose: () => void; onSent: () => void }) {
  const at: At = { conv, sec };
  const [open, setOpen] = useState<Key | null>(null);
  const done = () => {
    onClose();
    onSent();
  };
  const { data } = useApi<LockerMine>("/locker/me", { fresh: 300 });
  const why = !data || data.can === "ok" ? "" : data.can === "unknown" ? "現在查不到你的獎銜，請過一會兒再試" : `照片、影片、檔案會存在自己的雲端檔案，要有「${data.minRank}」以上獎銜才能用`;
  if (open === "person")
    return (
      <Picker
        title="傳誰的名片"
        button="傳送"
        most={20}
        onClose={onClose}
        onDone={async (people) => {
          for (const p of people) push(at, { kind: "contact", body: p.name, person: p }, { person: p.id });
          done();
          return true;
        }}
      />
    );
  if (open === "cloud") return <CloudPick at={at} onClose={onClose} onSent={done} />;
  if (open === "stage" || open === "course") return <CoursePick mine={open === "stage"} at={at} onClose={onClose} onSent={done} />;
  return (
    <BottomSheet onClose={onClose}>
      <Grid
        why={why}
        onPick={async (k) => {
          if (k === "photo") return sendFiles(at, "image", await pickImages({ many: true }));
          if (k === "video") return sendFiles(at, "video", await pickFiles({ many: true, accept: "video/*" }));
          if (k === "file") return sendFiles(at, "file", await pickFiles({ many: true, accept: DOCS }));
          setOpen(k);
        }}
        onSent={onSent}
      />
    </BottomSheet>
  );
}
function Grid({ why, onPick, onSent }: { why: string; onPick: (k: Key) => Promise<void>; onSent: () => void }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  return (
    <View style={{ gap: sp(10) }}>
      {ROWS.map((row, i) => (
        <View key={i} style={{ flexDirection: "row" }}>
          {row.map((b) => {
            const off = b.cloud && why;
            return (
              <Press
                key={b.key}
                label={off ? `${b.label}（現在不能用）` : b.label}
                onPress={() => {
                  if (off) return flashText(why, "bad");
                  const run = onPick(b.key);
                  // 選檔案的畫面要在按下去的當下打開，所以先叫、再收面板。
                  if (b.key === "photo" || b.key === "video" || b.key === "file") close(() => void run.then(onSent));
                }}
                style={{ width: "25%", alignItems: "center", gap: 6, paddingVertical: sp(8), opacity: off ? 0.4 : 1 }}
              >
                <View style={{ width: sz(56), height: sz(56), borderRadius: 18, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={b.icon} size={28} color={c.accentText} />
                </View>
                <Text variant="callout" center lines={2}>
                  {b.label}
                </Text>
              </Press>
            );
          })}
        </View>
      ))}
      {why ? (
        <Text variant="caption" tone="muted">
          {why}
        </Text>
      ) : null}
    </View>
  );
}
