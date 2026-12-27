/** 寫食譜、改食譜（整頁）：最上面固定「取消｜儲存」，內容在下面捲（杜杜龍 2026-11-26）。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go, pressBack, useUnsaved } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Chips, EditSheet, ErrorView, Field, flashText, lazyPart, pasteText, Screen, SkeletonRows, Text, TopBar, undoBar, type UndoInfo } from "@kit/ui";
import { videoLink } from "@shared/links.ts";
import { RECIPE_BODY_MAX, RECIPE_TITLE_MAX, type RecipePage, type RecipesPage, type RecipeState } from "@shared/walk/recipe.ts";
import { freshRecipes } from "./say.ts";

const Photos = lazyPart(() => import("./photos.tsx"));
export default function EditRecipePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, fail, reload } = useApi<RecipePage>(`/recipes/${id}`, { fresh: 5 });
  if (!data)
    return (
      <Screen title="編輯食譜" up="/recipes">
        {fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={5} picture={false} />}
      </Screen>
    );
  return <Editor key={data.id} d={data} />;
}
function Editor({ d }: { d: RecipePage }) {
  const { sp } = useTheme();
  const url = `/recipes/${d.id}`;
  const page = d.path.startsWith("/icook") ? d.path : url;
  const { data: all } = useApi<RecipesPage>("/recipes", { fresh: 60 });
  const draft = d.state === "draft";
  const was = { title: draft && !d.no && d.title === "還沒取名的食譜" ? "" : d.title, body: d.body, kind: d.kind.id };
  const [title, setTitle] = useState(was.title);
  const [body, setBody] = useState(was.body);
  const [kind, setKind] = useState(was.kind);
  const [link, setLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const dirty = !saved && (title !== was.title || body !== was.body || kind !== was.kind);
  /** 按右上角＝給別人看（草稿）或存起來；離開時選「存起來」只是先留著，不送出。 */
  const save = async (send: boolean): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await api<{ state: RecipeState; undo: UndoInfo }>("PUT", url, { title, body, kind, send });
      setSaved(true);
      await freshRecipes();
      undoBar(r.undo, freshRecipes);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    } finally {
      setBusy(false);
    }
  };
  useUnsaved(dirty, { save: () => save(false), saveLabel: "先存起來", up: draft ? "/recipes" : page });
  const paste = async () => {
    const text = await pasteText();
    if (!text?.trim()) return flashText("沒有可以貼的文字，請在下面的格子長按貼上", "bad");
    // 整篇從別的地方貼過來：第一行當名稱，其他是作法。
    const [first = "", ...rest] = text.trim().split("\n");
    if (!title.trim() && first.trim().length <= RECIPE_TITLE_MAX && rest.join("").trim()) {
      setTitle(first.trim());
      setBody([body.trim(), rest.join("\n").trim()].filter(Boolean).join("\n\n"));
    } else setBody([body.trim(), text.trim()].filter(Boolean).join("\n\n"));
  };
  const main = draft ? (d.manage ? "發布" : "送出") : "儲存";
  return (
    <Screen
      title={draft ? "新增食譜" : "編輯食譜"}
      bar={
        <TopBar
          up={false}
          title={draft ? "新增食譜" : "編輯食譜"}
          leading={<Button size="small" variant="cancel" label="取消" onPress={() => pressBack(draft ? "/recipes" : page)} />}
          right={<Button size="small" label={main} loading={busy} disabled={!draft && !dirty} onPress={() => void save(true).then((ok) => ok && go(url, "replace"))} />}
        />
      }
    >
      {draft && !d.manage ? <Text tone="muted">寫好按右上角「送出」，總部看過就會上線。</Text> : null}
      {d.why ? <Text tone="danger">上次退回的原因：{d.why}</Text> : null}
      <Field label="食譜名稱" value={title} onChange={setTitle} max={RECIPE_TITLE_MAX} placeholder="例：番茄炒蛋" />
      {all?.kinds.length ? (
        <View style={{ gap: sp(6) }}>
          <Text bold>分類</Text>
          <Chips scroll={false} label="分類" value={kind} onChange={(k) => setKind(k === kind ? "" : k)} options={all.kinds.map((k) => ({ key: k.id, label: k.name }))} />
        </View>
      ) : null}
      <Photos url={url} pics={d.pics} />
      <View style={{ gap: sp(8) }}>
        <Field label="材料和作法" value={body} onChange={setBody} multiline rows={14} max={RECIPE_BODY_MAX} placeholder={"材料：\n雞蛋 2 顆\n番茄 1 顆\n\n做法：\n1. 番茄切塊…"} hint="「材料：」「做法：」自己一行會變成小標題；影片網址自己一行會變成影片。" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          <Button size="small" variant="secondary" icon="clipboard-outline" label="一鍵貼上整篇" onPress={() => void paste()} />
          <Button size="small" variant="secondary" icon="logo-youtube" label="插入影片連結" onPress={() => setLink(true)} />
        </View>
      </View>
      {link ? <LinkSheet onClose={() => setLink(false)} onAdd={(x) => setBody([body.trimEnd(), x].filter(Boolean).join("\n\n") + "\n")} /> : null}
    </Screen>
  );
}
function LinkSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (link: string) => void }) {
  const [v, setV] = useState("");
  const ok = ["youtube", "gj", "gj-short"].includes(videoLink(v.trim())?.type ?? "");
  return (
    <EditSheet title="插入影片連結" saveLabel="插入" dirty={ok} why={v.trim() && !ok ? "這個網址不是 YouTube 或乾淨世界的影片" : undefined} onClose={onClose} onSave={() => onAdd(v.trim())}>
      <Field label="影片網址" kind="url" value={v} onChange={setV} autoFocus placeholder="貼上 YouTube 或乾淨世界的網址" />
    </EditSheet>
  );
}
