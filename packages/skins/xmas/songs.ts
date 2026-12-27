/**
 * 「雪夜耶誕」的三首背景音樂。曲子都是一百多年前的老歌（1818、1857、更早的威爾斯民謠），沒有版權；編曲是自己寫的。
 *   平安夜：音樂盒的華爾滋　耶誕鈴聲：木琴帶頭、雪橇鈴一路響　佈置大廳：小步舞、鐘琴接在後面跑
 */
import { near, root, type Song } from "../../kit/src/feel/score.ts";

export const CAROLS: Record<"silent" | "jingle" | "deck", Song> = {
  silent: {
    bpm: 86, grid: 6, key: 60, lead: "bell", form: "A B",
    parts: {
      A: { chords: "C C C C G G7 C C F F C Am", tune: "5--65- 3----- 5--65- 3----- b---b- 7----- a---a- 5----- 6---6- a--76- 5--65- 3-----" },
      B: { chords: "F F C C G G7 C Am C G7 C C", tune: "6---6- a--76- 5--65- 3----- b---b- d--b7- a----- c----- a-5-3- 5--42- 1----- 1-...." },
    },
    backing: ({ chord, add, rich, no }) => {
      const c = near(chord, 55);
      add("bass", 0, root(chord), 5, 0.6);
      // 音樂盒：低、中、高、中一顆一顆轉。
      [c[0]!, c[1]!, c[2]!, c[0]! + 12, c[2]!, c[1]!].forEach((m, s) => add("mallet", s, m, 2, s ? 0.2 : 0.3));
      c.forEach((m) => add("keys", 0, m, 6, 0.3));
      if (rich || no % 4 === 3) [2, 4].forEach((s, i) => add("bell", s, near(chord, 84)[(i + no) % 3]!, 2, 0.16));
    },
  },
  jingle: {
    bpm: 112, grid: 8, key: 60, lead: "mallet", form: "A B+",
    parts: {
      A: { chords: "C C C F F G G7 C C C C F F G G7 C", tune: "5-c-b-a- 5-----5- 5-c-b-a- 6------- 6-d-c-b- 7------- e-e-d-b- c------- 5-c-b-a- 5------- 5-c-b-a- 6-----6- 6-d-c-b- e-e-e-e- f-e-d-b- a---e---" },
      B: { chords: "C C C C7 F C D7 G7 C C C C7 F C G7 C", tune: "c-c-c--- c-c-c--- c-e-a--b c------- d-d-d--d d-c-c-cc c-b-b-c- b---e--- c-c-c--- c-c-c--- c-e-a--b c------- d-d-d--d d-c-c-cc e-e-d-b- a---...." },
    },
    backing: ({ chord, add, rich, no }) => {
      const c = near(chord, 55).slice(0, 3);
      add("bass", 0, root(chord), 2, 0.85);
      add("bass", 4, near([chord[2]!], 38)[0]!, 2, 0.6);
      for (const s of [2, 6]) c.forEach((m, i) => add("pluck", s, m, 2, 0.42, i * 0.008));
      // 雪橇鈴：馬蹄踏一步響一下，第一步重一點。
      [0, 2, 4, 6].forEach((s) => add("jingle", s, 0, 1, s % 4 ? 0.55 : 0.85));
      if (rich) {
        [1, 3, 5, 7].forEach((s) => add("jingle", s, 0, 1, 0.28));
        [3, 7].forEach((s, i) => add("bell", s, near(chord, 79)[(i + no) % 3]!, 1, 0.24));
      }
    },
  },
  deck: {
    bpm: 124, grid: 8, key: 60, lead: "mallet", form: "A A+",
    parts: {
      A: { chords: "C C G7 C C C G7 C G7 C D7 G C C F C", tune: "e--dc-b- a-b-c-a- bcdbc--b a-7-a--- e--dc-b- a-b-c-a- bcdbc--b a-7-a--- b--cd-b- c--de-b- cDe-fgh- g-f-e--- e--dc-b- a-b-c-a- ffffe--d c-b-a---" },
    },
    backing: ({ chord, add, rich, no }) => {
      const c = near(chord, 57).slice(0, 3);
      [root(chord), near([chord[1]!], 40)[0]!, near([chord[2]!], 40)[0]!, near([chord[1]!], 40)[0]!].forEach((m, i) => add("bass", i * 2, m, 2, i ? 0.5 : 0.8));
      for (const s of [1, 3, 5, 7]) c.forEach((m, i) => add("pluck", s, m, 1, 0.3, i * 0.006));
      [2, 6].forEach((s) => add("wood", s, 0, 1, 0.35));
      [0, 4].forEach((s) => add("jingle", s, 0, 1, 0.5));
      if (rich) [0, 2, 3, 4, 6, 7].forEach((s, i) => add("bell", s, near(chord, 79)[(i * 2 + no) % 3]!, 1, 0.2));
    },
  },
};
