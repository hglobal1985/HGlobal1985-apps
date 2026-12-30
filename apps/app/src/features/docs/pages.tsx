/**
 * 文件每一頁的字，插圖上的字也在裡面：讀、找一句話、複製、下載。課程頁、檔案頁用 lazyPart 放：
 *   const DocPages = lazyPart(() => import("@/features/docs/pages"));
 *   <DocPages at={`/docs/lesson/${教材}/${附件}`} title={檔名} path={這一筆的網址} onOpen={打開原本的檔案} />
 *   <DocPages at={`/docs/file/${檔案}`} title={檔名} path={`/f/${檔案}`} />
 */
import { memo, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, copyText, EmptyState, ErrorView, Field, Icon, List, Menu, saveFile, shareIcon, shareLink, SkeletonRows, Text } from "@kit/ui";
import { type DocPage, type DocText, docFile, pageText } from "@shared/docs.ts";
import { speechMark } from "@shared/speech.ts";

export type DocPagesProps = {
  /** 讀哪一份：/docs/lesson/<教材>/<附件>、/docs/file/<雲端檔案>。 */
  at: string;
  title: string;
  /** 分享出去的網址。 */
  path: string;
  /** 從第幾頁開始看（搜尋帶過來的）。 */
  first?: number;
  onOpen?: () => void;
};
export default function DocPages({ at, title, path, first = 1, onOpen }: DocPagesProps) {
  const { data: d, fail, loading, reload } = useApi<DocText>(at);
  // 還在讀的時候每 20 秒看一次，讀好就停。
  useApi<DocText>(d && (d.state === "queued" || d.left) ? at : null, { poll: 20 });
  if (loading && !d) return <SkeletonRows count={4} />;
  if (!d) return <ErrorView compact fail={fail!} onRetry={reload} />;
  const open = onOpen ? <Button variant="secondary" icon="ph-file-text-fill" label="打開檔案" onPress={onOpen} /> : undefined;
  if (d.state === "queued") return <EmptyState compact icon="ph-file-text" title="正在讀這份文件的字" body="剛上傳的檔案，系統會在背景讀好每一頁，通常十幾分鐘內完成。" action={open} />;
  if (d.state === "off") return <EmptyState compact icon="ph-file-text" title="還沒讀這份文件的字" body="讀文件的功能現在先關著，打開以後會自動補上。" action={open} />;
  if (d.state === "failed") return <EmptyState compact icon="ph-file-text" title="系統讀不出這份文件的字" body={`${d.note || "試了兩次都沒有成功"}。${open ? "你可以自己打開看看。" : ""}`} action={open} />;
  if (d.state === "none" || !d.pages.length) return <EmptyState compact icon="ph-file-text" title="這份文件裡沒有字" body="可能整份都是照片或圖形。" action={open} />;
  return <Reader d={d} at={at} title={title} path={path} first={first} onOpen={onOpen} />;
}

function Reader({ d, at, title, path, first, onOpen }: DocPagesProps & { d: DocText; first: number }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const [from, setFrom] = useState(first);
  const say = q.trim();
  const hits = say ? d.pages.filter((p) => speechMark(pageText(p), say)) : d.pages.filter((p) => p.n >= from);
  const before = say ? 0 : d.pages.length - hits.length;
  return (
    <View style={{ gap: sp(12) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
        <View style={{ flex: 1 }}>
          <Field kind="search" value={q} onChange={setQ} placeholder="在這份文件裡找" />
        </View>
        <Menu
          label="文件文字的更多動作"
          items={[
            !!onOpen && { label: "打開檔案", icon: "ph-file-text-fill", onPress: onOpen! },
            { label: "複製全部的字", icon: "copy-outline", onPress: () => void copyText(docFile(d.pages), "已複製全部的字") },
            { label: "下載文字檔", icon: "download-outline", onPress: () => void saveFile(`${at}/text.txt`, `${title}－文字.txt`) },
            { label: "分享", icon: shareIcon(), onPress: () => void shareLink({ title, url: path }) },
          ]}
        />
      </View>
      <Text variant="callout" tone="muted">
        {say ? (hits.length ? `${hits.length} 頁有寫到` : `這份文件沒有寫到「${say}」`) : [d.total > 1 ? `共 ${d.total} 頁` : "", d.left ? `還有 ${d.left} 張圖等 AI 讀出上面的字` : ""].filter(Boolean).join("，")}
      </Text>
      {before > 0 ? <Button variant="ghost" icon="chevron-up" label={`前面還有 ${before} 頁`} onPress={() => setFrom(1)} /> : null}
      <List items={hits} keyOf={(p) => p.n} rowHeight={220} gap={sp(16)} render={(p) => <Page p={p} q={say} one={d.total <= 1} />} />
    </View>
  );
}
const READ = { fontSize: 17, lineHeight: 30 } as const;
const Page = memo(function Page({ p, q, one }: { p: DocPage; q: string; one: boolean }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ gap: sp(8) }}>
      {one ? null : (
        <Text variant="callout" bold tone="accent">
          第 {p.n} 頁
        </Text>
      )}
      {p.text.trim() ? <Marked text={p.text.trim()} q={q} /> : null}
      {p.pics.map((t, i) => (
        <View key={i} style={{ flexDirection: "row", gap: sp(10), backgroundColor: c.surfaceMuted, borderRadius: 14, padding: sp(12) }}>
          <Icon name="ph-image-fill" size={20} color={c.accentText} label="圖片上的字" />
          <View style={{ flex: 1 }}>
            <Marked text={t} q={q} />
          </View>
        </View>
      ))}
    </View>
  );
});
/** 找到的字畫上淡綠底。 */
function Marked({ text, q }: { text: string; q: string }) {
  const { c } = useTheme();
  const m = q ? speechMark(text, q) : null;
  return (
    <Text selectable style={READ}>
      {m ? m[0] : text}
      {m ? <Text bold style={{ ...READ, backgroundColor: c.accentSoft }}>{m[1]}</Text> : null}
      {m ? m[2] : null}
    </Text>
  );
}
