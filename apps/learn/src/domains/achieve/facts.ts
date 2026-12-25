/** 一位會員做到了什麼：一次查齊，每一種徽章條件都在記憶體裡算（不可以一枚一枚去查）。 */
import type { Base } from "../../kernel/base.ts";
import { many, rows, st } from "../../kernel/db.ts";
import { type BadgeRule, twDay, twHour, twWeekday } from "../../shared.ts";
import { type Course, type Lesson, secondsOf } from "../catalog/index.ts";

type Done = { play_id: string; done_at: string };
type Sums = { joined: number; centers: number; series: number; comments: number; lists: number; people: number; files: number };
export type Facts = (b: Pick<BadgeRule, "kind" | "target">) => number;

/** 連續最多幾天。 */
export function longest(days: readonly string[]): number {
  let [best, run, last] = [0, 0, Number.NaN];
  for (const d of [...new Set(days)].sort()) {
    const n = Date.parse(`${d}T00:00:00Z`) / 86_400_000;
    run = n - last === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    last = n;
  }
  return best;
}

export async function factsOf(b: Base, member: string): Promise<Facts> {
  const [cat, done, [[sums], uses]] = await Promise.all([
    b.catalog(),
    rows<Done>(b.watch, "SELECT play_id, done_at FROM watch WHERE member_id = ? AND done_at IS NOT NULL", member),
    many<[Sums, { feature: string; n: number }]>(
      b.db,
      st(
        b.db,
        `SELECT (SELECT COUNT(*) FROM enrollments WHERE member_id = ?1 AND state = 'ok') AS joined,
          (SELECT COUNT(*) FROM follows WHERE member_id = ?1 AND kind = 'center') AS centers, (SELECT COUNT(*) FROM follows WHERE member_id = ?1 AND kind = 'series') AS series,
          (SELECT COUNT(*) FROM comments WHERE member_id = ?1) AS comments, (SELECT COUNT(*) FROM lists WHERE member_id = ?1) AS lists,
          (SELECT COALESCE(MAX(people), 0) FROM lists WHERE member_id = ?1) AS people, (SELECT COUNT(DISTINCT file_id) FROM downloads WHERE member_id = ?1) AS files`,
        member,
      ),
      st(b.db, "SELECT feature, n FROM feature_uses WHERE member_id = ?", member),
    ),
  ]);
  const at = new Map(done.map((d) => [d.play_id, Date.parse(d.done_at)]));
  // 同一支影片放在好幾門課：每一門都算看過，時間只算一次。
  const lessons = done.flatMap((d): Lesson[] => cat.plays.get(d.play_id)?.slice(0, 1) ?? []);
  const finished = new Map<Course, boolean>();
  const whole = (x: Course): boolean => {
    if (!finished.has(x)) finished.set(x, x.learn.length > 0 && x.learn.every((l) => at.has(l.play)));
    return finished.get(x)!;
  };
  const times = [...at.values()];
  const days = times.map((t) => twDay(t));
  const most = (): number => {
    const n = new Map<string, number>();
    for (const d of days) n.set(d, (n.get(d) ?? 0) + 1);
    return Math.max(0, ...n.values());
  };
  const s = sums!;
  return ({ kind, target }) => {
    switch (kind) {
      case "lessons": return at.size;
      case "courses": return cat.list.filter((x) => x.status === "published" && whole(x)).length;
      case "day_lessons": return most();
      case "minutes": return Math.floor(lessons.reduce((n, l) => n + secondsOf(l), 0) / 60);
      case "days": return new Set(days).size;
      case "streak": return longest(days);
      case "early": return times.filter((t) => twHour(t) >= 4 && twHour(t) < 8).length;
      case "night": return times.filter((t) => twHour(t) >= 22 || twHour(t) < 4).length;
      case "weekend": return times.filter((t) => [0, 6].includes(twWeekday(t))).length;
      case "joined": return s.joined;
      case "cats": return new Set(done.flatMap((d) => (cat.plays.get(d.play_id) ?? []).flatMap((l) => l.course.cats))).size;
      case "comments": return s.comments;
      case "centers": return s.centers;
      case "series": return s.series;
      case "follows": return s.centers + s.series;
      case "feature": return uses.find((u) => u.feature === target)?.n ?? 0;
      case "files": return s.files;
      case "lists": return s.lists;
      case "list_people": return s.people;
      case "lesson": return Number(at.has(target));
      case "course": return Number(!!cat.courses.get(target) && whole(cat.courses.get(target)!));
      case "series_done": return (cat.series.get(target)?.courses ?? []).filter(whole).length;
    }
  };
}
