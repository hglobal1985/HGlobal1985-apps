/**
 * 經典校園三首背景音樂的譜（杜杜龍 2026-12-25：三支輕快的音樂自動輪播）。不是聲音檔：手機照譜當場合成，不用下載。
 * 旋律一小節一格：數字＝那個調的第幾個音，a～g＝高八度的 1～7，h＝再高一個 1，大寫＝升半音，「-」＝前一個音拉長，「.」＝休息。
 */
import type { SongId } from "../../../shared/src/music.ts";
import { type Bar, chordOf, near, type Note, root, type Song } from "./score.ts";
import { CAROLS } from "../../../skins/xmas/songs.ts";

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const SONG: Record<SongId, Song> = {
  ...CAROLS,
  corridor: {
    bpm: 100, grid: 8, key: 60, lead: "mallet", form: "A A+ B A+",
    parts: {
      A: { chords: "C Am F G C Am Dm G", tune: "5.35.6.5 3.1.3... 4.64.a.6 5---2... 5.35.6.5 a.6.5.3. 4.3.2.4. 2---5---" },
      B: { chords: "F G Em Am F G C C", tune: "6-..a-6. 7-..5-.. 5.6.7.5. 6---3--- 4.5.6.a. 7.6.5.2. 3-5-a--- ....5.3." },
    },
    backing: ({ chord, add, rich, no }) => {
      const c = near(chord, 55);
      for (const [slot, len, g] of [[0, 3, 0.5], [3, 2, 0.32], [6, 2, 0.36]] as const) c.forEach((m, i) => add("keys", slot, m, len, g, i * 0.012));
      const low = near([chord[0]!, chord[2]!], 36);
      add("bass", 0, root(chord), 3, 0.9);
      add("bass", 4, low[1]!, 2, 0.6);
      [1, 3, 5, 7].forEach((s) => add("shaker", s, 0, 1, s % 4 === 3 ? 0.5 : 0.32));
      if (rich) [2, 5, 7].forEach((s, i) => add("bell", s, near(chord, 79)[(i + no) % 3]!, 2, 0.3));
    },
  },
  breeze: {
    bpm: 112, grid: 8, key: 67, lead: "whistle", form: "A B A+ B+",
    parts: {
      A: { chords: "G D Em C G D C G", tune: "5..53.5. 2..25.2. 3..35.3. a..6..4. 5..53.5. 7-6-5-2- 4.6.a.6. 5------." },
      B: { chords: "Em C G D Em C D D", tune: "6-..c-b. a---6--- 5..3.5.6 5---2--- 6-..c-b. a-..6.a. b-a-7-6- 7-----.." },
    },
    backing: ({ chord, add, rich, no }) => {
      const c = near(chord, 58);
      // 烏克麗麗刷法：下 下上 上下上；往上刷的音從高到低、小聲一點。
      for (const [slot, up] of [[0, 0], [2, 0], [3, 1], [5, 1], [6, 0], [7, 1]] as const) (up ? [...c].reverse() : c).forEach((m, i) => add("pluck", slot, m, 2, up ? 0.3 : 0.44, i * 0.014));
      add("bass", 0, root(chord), 3, 0.8);
      add("bass", 4, near([chord[2]!], 38)[0]!, 2, 0.5);
      [2, 6].forEach((s) => add("wood", s, 0, 1, 0.4));
      if (rich) [1, 4, 7].forEach((s, i) => add("mallet", s, near(chord, 79)[(i * 2 + no) % 3]!, 1, 0.2));
    },
  },
  bell: {
    bpm: 126, grid: 6, key: 65, lead: "bell", form: "A A+ B A+ B A",
    parts: {
      A: { chords: "F F Bb F Dm Gm C C", tune: "3.5.a. a---5. 6.a.6. 5----. 3.6.5. 4.6.4. 2.5.7. 5----." },
      B: { chords: "Bb C Am Dm Gm C F F", tune: "6.a.d. b---7. c-.5.. 6----. 4.6.b. 7.5.2. 3.5.a. 5----." },
    },
    backing: ({ chord, add, rich, no }) => {
      const c = near(chord, 57);
      add("bass", 0, root(chord), 5, 0.8);
      for (const s of [2, 4]) c.forEach((m, i) => add("mallet", s, m, 2, 0.34, i * 0.01));
      c.forEach((m) => add("keys", 0, m, 6, 0.26));
      if (rich) [1, 3, 5].forEach((s, i) => add("pluck", s, near(chord, 77)[(i + no) % 3]!, 1, 0.24));
    },
  },
};

/** 整首的每一個音，照時間排好。seconds＝整首多長（尾巴的餘音不算）。 */
export function notesOf(id: SongId): { notes: Note[]; seconds: number } {
  const s = SONG[id];
  const slot = 30 / s.bpm;
  const notes: Note[] = [];
  let bar = 0;
  for (const name of s.form.split(" ")) {
    const part = s.parts[name[0]!]!;
    const tune = part.tune.split(" ");
    part.chords.split(" ").forEach((chord, i) => {
      const at = bar * s.grid * slot;
      const add: Bar["add"] = (by, n, midi, slots, g, late = 0) => notes.push({ by, t: at + n * slot + late, f: midi ? hz(midi) : 0, len: slots * slot, g });
      s.backing({ chord: chordOf(chord), add, rich: name.length > 1, no: bar });
      const line = tune[i]!;
      for (let n = 0; n < line.length; n++) {
        const ch = line[n]!;
        const low = ch.toLowerCase();
        const up = "abcdefgh".indexOf(low);
        const step = up >= 0 ? up : "1234567".indexOf(ch);
        if (step < 0) continue;
        let slots = 1;
        while (line[n + slots] === "-" || (line[n + slots] === "." && slots < 2)) slots++;
        add(s.lead, n, s.key + MAJOR[step % 7]! + (step > 6 ? 12 : 0) + (up >= 0 ? 12 : 0) + (ch === low ? 0 : 1), slots, n === 0 ? 1 : n % 4 === 0 ? 0.92 : 0.8);
      }
      bar++;
    });
  }
  notes.sort((a, b) => a.t - b.t);
  return { notes, seconds: bar * s.grid * slot };
}
