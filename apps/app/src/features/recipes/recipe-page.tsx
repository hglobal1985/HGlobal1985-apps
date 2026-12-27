/** 一道食譜（/icook/001、/recipes/編號）：照片、名稱、上傳的人、整篇作法。功能鈕都在右上角。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go, leavePage } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Card, copyText, EditSheet, ErrorView, Field, flashText, fromPic, fullUrl, Img, lazyPart, Menu, PersonRow, Pill, Press, Screen, SkeletonRows, Slides, Text, undoBar, type UndoInfo } from "@kit/ui";
import { DEFAULT_SHARE, recipeText } from "@shared/share.ts";
import { centerTitle } from "@shared/walk/center.ts";
import type { RecipePage as Page } from "@shared/walk/recipe.ts";
import { useHeadName } from "@/features/find/head-name.ts";
import { AddButton } from "@/features/lists/add.tsx";
import { ShareButton } from "@/features/share/share-button.tsx";
import type { ShortProps } from "@/shell/short.tsx";
import { RecipeBody } from "./body.tsx";
import { freshRecipes } from "./say.ts";

const Viewer = lazyPart(() => import("@/features/albums/viewer.tsx"));
const Author = lazyPart(() => import("./author-sheet.tsx"));
export default function RecipePage({ id: given }: Partial<ShortProps>) {
  const p = useLocalSearchParams<{ id?: string }>();
  const id = given ?? p.id ?? "";
  const url = `/recipes/${id}`;
  const { sp } = useTheme();
  const { large } = useLayout();
  const name = useHeadName("recipes");
  const { data: d, fail, reload } = useApi<Page>(url, { fresh: 30 });
  const [show, setShow] = useState<number | null>(null);
  const [open, setOpen] = useState<"author" | "back" | null>(null);
  useEffect(() => void api("POST", "/view", { kind: "recipe", id }).catch(() => undefined), [id]);
  if (!d)
    return (
      <Screen title={name} up="/recipes">
        {fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={5} picture />}
      </Screen>
    );
  const say = { title: d.title, body: d.body, by: d.by, center: centerTitle(d.center) };
  const drop = async () => {
    try {
      const r = await api<{ undo: UndoInfo }>("DELETE", url);
      leavePage("/recipes");
      void freshRecipes();
      undoBar(r.undo, freshRecipes);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  const photos = d.pics.length ? (
    <Slides
      count={d.pics.length}
      ratio={4 / 3}
      label={`${d.title}的照片`}
      render={(i) => (
        <Press squeeze="none" label={`放大第 ${i + 1} 張照片`} onPress={() => setShow(i)} style={{ flex: 1 }}>
          <Img {...fromPic(d.pics[i]!.pic)} w={large ? 560 : 390} fill eager={i === 0} />
        </Press>
      )}
    />
  ) : null;
  const words = (
    <View style={{ gap: sp(12) }}>
      <State d={d} url={url} onBack={() => setOpen("back")} />
      <Text variant="display" role="heading" aria-level={1} lines={3} selectable>
        {d.title}
      </Text>
      {d.kind.name ? (
        <View style={{ flexDirection: "row" }}>
          <Pill label={d.kind.name} tone="accent" />
        </View>
      ) : null}
      {d.author ? <PersonRow person={{ id: d.author.id, code: d.author.code, name: d.author.name, avatar: d.author.avatar }} size={40} sub={["上傳", centerTitle(d.author.center)].filter(Boolean).join("・")} /> : null}
      <RecipeBody parts={d.parts} title={d.title} />
    </View>
  );
  return (
    <Screen
      title={name}
      pageTitle={d.title}
      up="/recipes"
      width="wide"
      onRefresh={reload}
      hero={large ? undefined : photos}
      right={
        <>
          {d.state === "on" ? (
            <>
              <AddButton what={{ kind: "recipe", id: d.id }} title={d.title} />
              <ShareButton title={d.title} url={d.path} say={(t, link) => recipeText(t, link, say)} />
            </>
          ) : null}
          <Menu
            items={[
              d.edit ? { label: "編輯", icon: "create-outline", onPress: () => go(`${url}/edit`) } : null,
              { label: "複製整篇", icon: "copy-outline", onPress: () => void copyText(recipeText(DEFAULT_SHARE, fullUrl(d.path), say)) },
              d.manage ? { label: "更換上傳者", icon: "person-circle-outline", onPress: () => setOpen("author") } : null,
              d.edit ? { label: "刪除", icon: "trash-outline", danger: true, onPress: () => void drop() } : null,
            ]}
          />
        </>
      }
    >
      {large && photos ? (
        <View style={{ flexDirection: "row", gap: sp(28), alignItems: "flex-start" }}>
          <View style={{ width: "46%", borderRadius: 18, overflow: "hidden" }}>{photos}</View>
          <View style={{ flex: 1 }}>{words}</View>
        </View>
      ) : (
        words
      )}
      {show !== null ? <Viewer shots={d.pics.map((x) => ({ id: x.id, src: x.pic.src, title: d.title, w: large ? 560 : 390 }))} start={show} onClose={() => setShow(null)} /> : null}
      {open === "author" ? <Author url={url} onClose={() => setOpen(null)} /> : null}
      {open === "back" ? <BackSheet url={url} title={d.title} onClose={() => setOpen(null)} /> : null}
    </Screen>
  );
}
/** 還沒上線的：等審核（總部可以直接處理）、退回來的原因、寫到一半。 */
function State({ d, url, onBack }: { d: Page; url: string; onBack: () => void }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  if (d.state === "on") return null;
  const pass = async () => {
    setBusy(true);
    try {
      const r = await api<{ undo: UndoInfo }>("POST", `${url}/review`, { ok: true });
      await freshRecipes();
      undoBar(r.undo, freshRecipes);
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card gap={10}>
      <Text bold>{d.state === "wait" ? (d.manage ? "這道食譜等你審核" : "等總部審核，通過以後大家就看得到") : d.why ? "這道食譜要再改一下" : "還沒送出，只有你看得到"}</Text>
      {d.why && d.state === "draft" ? <Text tone="danger">原因：{d.why}</Text> : null}
      {d.state === "wait" && d.manage ? (
        <View style={{ flexDirection: "row", gap: sp(10) }}>
          <View style={{ flex: 1 }}>
            <Button fullWidth variant="cancel" label="退回" onPress={onBack} />
          </View>
          <View style={{ flex: 1 }}>
            <Button fullWidth label="上線" loading={busy} onPress={() => void pass()} />
          </View>
        </View>
      ) : d.state === "draft" && d.edit ? (
        <Button icon="create-outline" label="繼續寫" href={`${url}/edit`} />
      ) : null}
    </Card>
  );
}
function BackSheet({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const [why, setWhy] = useState("");
  return (
    <EditSheet
      title="退回食譜"
      subtitle={title}
      saveLabel="退回"
      dirty={!!why.trim()}
      why={why.trim() ? undefined : "先寫原因，他會看到"}
      onClose={onClose}
      onSave={async () => {
        const r = await api<{ undo: UndoInfo }>("POST", `${url}/review`, { ok: false, why: why.trim() });
        void freshRecipes();
        undoBar(r.undo, freshRecipes);
      }}
    >
      <Field label="哪裡要再改" value={why} onChange={setWhy} multiline rows={3} max={200} autoFocus placeholder="例：作法少了火候，請補上" />
    </EditSheet>
  );
}
