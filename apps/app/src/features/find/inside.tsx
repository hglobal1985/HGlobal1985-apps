/** 在原地打開的一格：封面長大變成上面的標題，下面列出裡面的每一堂課（點一位人物也一樣：他是誰、講過哪些）；左邊不動。中心只放課表和地址停車（杜杜龍 2026-12-30）；食譜、檔案直接把內容放在下面。右上角的「全部」去它自己的整頁。返回鈕和手機的上一頁都回到剛剛那一格。 */
import { useEffect, useLayoutEffect, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { api, useApi, useMore, withQuery } from "@kit/data";
import { Cover, TileLine, TitleBlock } from "@kit/content";
import { mix, radius, shadow, useTheme } from "@kit/theme";
import { EmptyState, ErrorView, lazyPart, List, LoadingRow, LoginPrompt, Pane, Press, SkeletonRows } from "@kit/ui";
import { useSession } from "@kit/session";
import { BELL } from "@shared/title-block.ts";
import type { FindInside, MenuTile } from "@shared/walk/find.ts";
import type { CenterPage } from "@shared/walk/center.ts";
import type { Tile } from "@shared/walk/tile.ts";
import { Covers } from "../centers/covers.tsx";
import { Reel } from "../centers/reel.tsx";
import { Schedule } from "../centers/schedule.tsx";
import { AddButton } from "../lists/add.tsx";
import { EditKey } from "../share/edit-key.tsx";
import { AllButton, BackButton } from "./all-button.tsx";
import { FollowButton } from "./follow.tsx";
import { focusBack, focusIn, growIn, shrinkOut } from "./grow";
import type { Opened } from "./memory.ts";
import type { Shape } from "./menu-shape.ts";
import { AskStar, Jobs, StarFace } from "./star.tsx";

const RecipeLook = lazyPart(() => import("../recipes/look.tsx"), <SkeletonRows count={4} />);
const FileLook = lazyPart(() => import("../locker/look.tsx"), <SkeletonRows count={2} picture />);

type Props = {
  at: Opened;
  /** 剛剛那一格：資料還沒到之前先用它的封面和名稱。 */
  tile: MenuTile | null;
  shape: Shape;
  /** 這一區的顏色。 */
  ink: string;
  /** 正在縮回去。 */
  leaving: boolean;
  onBack: () => void;
};
export function Inside({ at, tile, shape, ink, leaving, onBack }: Props) {
  const { c, fs, sp, sz } = useTheme();
  const { viewer } = useSession();
  const url = withQuery("/find/in", { kind: at.kind, id: at.id });
  const { data: d, fail, loading, reload } = useApi<FindInside>(url);
  const home = `/centers/${at.id}`;
  const center = useApi<CenterPage>(at.kind === "center" ? home : null);
  // 一次給 60 筆，幾乎都一次就有；還有下一頁的才一頁一頁拿。
  const rest = useMore<Tile>(d?.next ? url : null);
  const items = rest.items.length ? rest.items : (d?.items ?? []);
  const box = useRef<HostInstance>(null);
  const cover = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    growIn(cover.current);
    focusIn(box.current);
  }, []);
  useLayoutEffect(() => {
    if (!leaving) return;
    shrinkOut(cover.current);
    focusBack(box.current);
  }, [leaving]);
  useEffect(() => {
    if (!["album", "person", "recipe", "file"].includes(at.kind)) void api("POST", "/view", { kind: at.kind, id: at.id }).catch(() => undefined);
  }, [at.kind, at.id]);
  const face = d ?? tile;
  const title = face?.title ?? "";
  const who = d?.who ?? tile?.who;
  const pad = shape.cell.pad;
  const inner = shape.pane - pad * 2;
  // 平板、電腦：封面放左邊、字放右邊，下面的課才露得出來。人物是圓形的大頭照，每一種螢幕都放左邊。
  const person = at.kind === "person";
  // 名稱上面那一排只有它自己的小字；這裡每一種都不寫幾人訂閱（杜杜龍 2026-12-31）。
  const facts = (d?.say ?? []).filter(Boolean);
  const wide = person || inner >= 460;
  const w = person ? Math.min(sz(150), 220, inner * 0.42) : wide ? Math.min(300, inner * 0.42) : inner;
  // 右邊要留給訂閱的鈴鐺（資料還沒到之前先留著，名稱的字才不會跳）。
  const bell = !d || d.follow ? sz(BELL.box) + sp(8) : 0;
  const room = (wide ? inner - w - 16 : inner) - bell;
  const soft = mix(c.background, ink, 0.16);
  const side = Math.min(sz(118), Math.max(84, inner * 0.36));
  // 正在縮回去：只留封面，其他馬上收掉，才不會兩層字疊在一起。
  const gone = leaving ? { opacity: 0 } : null;
  const come = { dataSet: { in: "rise" } } as object;
  return (
    <View
      ref={box}
      role="region"
      aria-label={title}
      {...({ inert: leaving } as object)}
      style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 3 }, leaving ? null : ({ backgroundColor: c.background, backgroundImage: `linear-gradient(${soft}, ${mix(c.background, ink, 0.04)} 420px)` } as object)]}
    >
      <Pane onRefresh={() => Promise.all([reload(), at.kind === "center" ? center.reload() : null])}>
        <View style={[{ top: 0, zIndex: 2, backgroundColor: soft, height: shape.head, flexDirection: "row", alignItems: "center", paddingHorizontal: 2 }, { position: "sticky" } as object, gone]}>
          <BackButton ink={ink} onPress={onBack} />
          <View style={{ flex: 1 }} />
          {face?.path ? <AllButton name={title} ink={ink} href={face.path} /> : null}
        </View>
        <View style={{ paddingHorizontal: pad, paddingBottom: sp(28), gap: sp(12) }}>
          <View style={{ flexDirection: wide ? "row" : "column", gap: wide ? 16 : sp(10), alignItems: wide ? "center" : "stretch" }}>
            <View ref={cover} style={{ width: w, borderRadius: person ? w : radius.lg, boxShadow: shadow.float }}>
              {/* 按封面或名稱＝按右上角那顆箭頭（杜杜龍 2026-12-29）；中心的照片會輪播，按了一樣進中心頁（杜杜龍 2026-12-30）。 */}
              {center.data?.reel.length || d?.reel ? (
                <View style={{ borderRadius: radius.lg, overflow: "hidden" }}>
                  {d?.reel ? <Reel {...d.reel} lead w={w} ratio={16 / 9} label={`${title}的海報`} href={face?.path || undefined} press={`打開「${title}」`} /> : <Covers d={center.data!} w={w} ratio={16 / 9} href={face?.path || undefined} />}
                </View>
              ) : (
                <Press href={face?.path || undefined} disabled={!face?.path} squeeze="row" label={`打開「${title}」`} style={{ borderRadius: person ? w : radius.lg }}>
                  {person ? <StarFace name={title} pic={face?.pic ?? null} who={who} size={w} /> : <Cover pic={face?.pic ?? null} title={title} tint={face?.tint} w={w} radius={radius.lg} logo={face?.logo} eager />}
                </Press>
              )}
              {/* 和課程頁、系列頁的封面同一顆、同一個位置（杜杜龍 2027-01-01）。 */}
              {d?.edit && !leaving ? (
                <View style={{ position: "absolute", top: 2, right: 4 }}>
                  <EditKey label={`編輯「${title}」`} href={d.edit} />
                </View>
              ) : null}
            </View>
            <View {...come} style={[{ flex: wide ? 1 : undefined, minWidth: 0 }, gone]}>
              <TitleBlock
                title={title}
                href={face?.path || undefined}
                room={room}
                level={2}
                below={
                  <>
                    {who ? <Jobs list={who.jobs} room={room - 18} size={fs(16)} /> : null}
                  </>
                }
                facts={facts}
                side={d?.follow ? <FollowButton kind={d.follow.kind} id={d.follow.id} follow={d.follow} path={url} /> : null}
              />
            </View>
          </View>
          {person ? (
            <View {...come} style={gone}>
              <AskStar name={title} ask={d?.who?.ask ?? null} wait={!d && !fail} />
            </View>
          ) : null}
          <View {...come} style={gone}>
            {at.kind === "center" ? (
              center.data ? <Schedule tight d={{ ...center.data, edit: false }} url={home} /> : center.fail ? <ErrorView fail={center.fail} onRetry={center.reload} /> : <SkeletonRows count={4} />
            ) : at.kind === "recipe" && d ? (
              <RecipeLook id={at.id} />
            ) : at.kind === "file" && d ? (
              <FileLook id={at.id} />
            ) : loading ? (
              <SkeletonRows count={4} />
            ) : !d ? (
              fail?.code === "closed" && !viewer ? <LoginPrompt title="登入以後才看得到這裡" /> : <ErrorView fail={fail} onRetry={reload} />
            ) : (
              <List
                items={items}
                keyOf={(x) => `${x.kind}:${x.id}`}
                columns={inner >= Math.max(760, fs(475)) ? 2 : 1}
                gap={4}
                rowHeight={84}
                more={rest.more}
                empty={at.kind === "course" ? <EmptyState title="還沒有教材" body="按右上角的箭頭，看完整的介紹。" /> : <EmptyState title="這裡還沒有內容" />}
                render={(x) => <TileLine tile={x} kind={false} side={side} action={inner >= 380 && x.kind !== "file" && x.kind !== "photo" ? <AddButton what={{ kind: x.kind, id: x.id }} title={x.title} /> : undefined} />}
              />
            )}
            {rest.loadingMore ? <LoadingRow /> : null}
          </View>
        </View>
      </Pane>
    </View>
  );
}
