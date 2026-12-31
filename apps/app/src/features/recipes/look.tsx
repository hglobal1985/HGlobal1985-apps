/** 找課在原地打開的一道食譜：其他照片、整篇作法。收藏、分享、編輯在它的整頁。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { radius, useTheme } from "@kit/theme";
import { ErrorView, fromPic, Img, lazyPart, PersonRow, Press, SkeletonRows, Slides } from "@kit/ui";
import { centerTitle } from "@shared/walk/center.ts";
import type { RecipePage } from "@shared/walk/recipe.ts";
import { RecipeBody } from "./body.tsx";

const Viewer = lazyPart(() => import("../albums/viewer.tsx"));
export default function RecipeLook({ id }: { id: string }) {
  const { sp } = useTheme();
  const { data: d, fail, reload } = useApi<RecipePage>(`/recipes/${id}`, { fresh: 30 });
  const [show, setShow] = useState<number | null>(null);
  useEffect(() => void api("POST", "/view", { kind: "recipe", id }).catch(() => undefined), [id]);
  if (!d) return fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={4} />;
  return (
    <View style={{ gap: sp(12) }}>
      {d.author ? <PersonRow person={{ id: d.author.id, code: d.author.code, name: d.author.name, avatar: d.author.avatar }} size={40} sub={["上傳", centerTitle(d.author.center)].filter(Boolean).join("・")} /> : null}
      {d.pics.length > 1 ? (
        <View style={{ borderRadius: radius.lg, overflow: "hidden" }}>
          <Slides
            count={d.pics.length}
            ratio={4 / 3}
            label={`${d.title}的照片`}
            render={(i) => (
              <Press squeeze="none" label={`放大第 ${i + 1} 張照片`} onPress={() => setShow(i)} style={{ flex: 1 }}>
                <Img {...fromPic(d.pics[i]!.pic)} w={390} fill eager={i === 0} />
              </Press>
            )}
          />
        </View>
      ) : null}
      <RecipeBody parts={d.parts} title={d.title} />
      {show !== null ? <Viewer shots={d.pics.map((x) => ({ id: x.id, src: x.pic.src, title: d.title, w: 390 }))} start={show} onClose={() => setShow(null)} /> : null}
    </View>
  );
}
