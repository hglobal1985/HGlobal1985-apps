import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { CourseSummary } from "@/api/client";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { radius } from "@/theme/tokens";
import { CornerRibbon } from "@/ui";
import { CardCount } from "@/ui/card-count";
import { trackUsage } from "@/lib/usage";
import { ZoneBand } from "./courses-view";
import { toggleZone, useOpenZone } from "./zone-accordion";
import { stageLessonCount, successHref, type SuccessCourse } from "./share-mark";
import { ribbonsFor } from "./ribbons";
import { TileCover } from "./series-tile";
import { MaterialsSheet } from "./series-sheet";

/**
 * 「我的上台」（杜杜龍 2026-12-06）：曾擔任分享者（名字已被超級管理員綁定到這位會員）的人，課程頁最上面多一個金黃色專區，
 * 裡面是「他分享過的那幾門課」的課程卡；同一系列的課不合併，每門課各一張卡。沒有分享過就整個專區不出現。
 * 標題列直接用其他專區同一個 ZoneBand（success＝金黃色＋皇冠）。
 * 點課程卡：本人只上台一堂＝直接跳到那一堂（杜杜龍 2026-12-06）；上台兩堂以上＝彈出上拉選單只列那幾堂，點一堂再跳過去並金框高光
 * （杜杜龍 2026-12-10「若有多教材，使用上拉選單的方式呈現」；用全站同一個 MaterialsSheet 的 only）。
 * 資料：GET /my/success-path（伺服器依綁定關係與課程權限算出）。
 */
export function SuccessPath({ width }: { width: number }) {
  const { member } = useSession();
  const folded = useOpenZone() !== "success"; // 同時只展開一個專區（zone-accordion.ts，杜杜龍 2026-12-05）
  const res = useApi<{ courses: (CourseSummary & SuccessCourse)[] }>(member ? "/my/success-path" : null);
  // 每次進課程頁都重抓一次：舊的快取沒有 shareBlock／shareLesson（分享的那一堂），點卡就不會捲到位置。
  useEffect(() => {
    if (member) res.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.sub]);
  const courses = useMemo(() => res.data?.courses ?? [], [res.data]);
  if (!member || !courses.length) return null;
  return (
    <>
      {/* 標題數字＝上台的教材堂數加總（和其他專區一樣是卡片數字的加總，杜杜龍 2026-12-10）。 */}
      <ZoneBand success text="我的上台" count={courses.reduce((n, x) => n + stageLessonCount(x), 0)} folded={folded} onFold={() => toggleZone("success")} />
      {folded ? null : courses.map((course) => <SuccessTile key={course.id} course={course} width={width} />)}
    </>
  );
}

function SuccessTile({ course, width }: { course: CourseSummary & SuccessCourse; width: number }) {
  const router = useRouter();
  const { c } = useTheme();
  const { member } = useSession();
  const { config } = useUiConfig();
  const height = Math.round((width * 9) / 16);
  const ribbons = ribbonsFor(course, member, config);
  const [sheet, setSheet] = useState(false);
  const many = (course.shareLessons?.length ?? 0) > 1;
  return (
    <View style={{ width }}>
      {sheet ? <MaterialsSheet course={course} only={course.shareLessons} onClose={() => setSheet(false)} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${course.title}，${many ? `我上台的 ${course.shareLessons!.length} 堂` : "進入課程"}`}
        onPress={() => {
          trackUsage("card_course", course.id);
          if (many) return void setSheet(true); // 上台兩堂以上：先彈上拉選單選哪一堂（杜杜龍 2026-12-10）
          // 只上台一堂：直接跳到那一堂，區塊自動展開、捲到那一列並只把那一列標成金色（share-mark.tsx，杜杜龍 2026-12-05）。
          router.push(successHref(course));
        }}
        style={{ width, height, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceMuted }}
      >
        <TileCover rep={course} width={width} height={height} flat={false} inSeries={false} title={course.title} />
        {ribbons.left ? <CornerRibbon label={ribbons.left.label} bg={ribbons.left.bg} fg={ribbons.left.fg} side="left" scale={0.8} /> : null}
        {ribbons.right ? <CornerRibbon label={ribbons.right.label} bg={ribbons.right.bg} fg={ribbons.right.fg} side="right" scale={0.8} /> : null}
        <CardCount count={stageLessonCount(course)} /* 這門課自己上台的堂數，不是整門課的教材數（杜杜龍 2026-12-10） */ />
      </Pressable>
    </View>
  );
}
