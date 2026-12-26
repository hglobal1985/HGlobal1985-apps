/** 逐字稿測試共用的起手式：假的聽寫、假的 Claude、假的聲音檔。不會真的呼叫任何外面的服務。 */
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { start } from "./locker-world.ts";

/** 32 kbps 的 MP3；每一格放不一樣的字，所以每一分鐘的內容都不同。seed 不同＝不同的聲音。 */
export function mp3(seconds: number, seed = 0): Uint8Array {
  const [frames, size] = [Math.ceil((seconds * 44100) / 1152), 104];
  const out = new Uint8Array(frames * size);
  for (let i = 0; i < frames; i++) {
    out.set([0xff, 0xfb, 0x10, 0x00], i * size);
    out.set([i & 127, i >> 7, seed], i * size + 40);
  }
  return out;
}
type Say = [from: number, to: number, text: string][];
export type Hears = (part: number) => Say;
/** 每一分鐘講兩句；第一句有一個聽錯的字。 */
export const twoLines: Hears = (n) => [[1, 4, `這是第${n + 1}段包子份的故事。`], [6, 10, "團隊合作才走得遠。"]];

export async function speechWorld(o: { hears?: Hears; claude?: (prompt: string) => string; words?: (input: any) => string; env?: Record<string, unknown> } = {}) {
  const [heard, asked, texts]: [any[], string[], any[]] = [[], [], []];
  const run = async (model: string, input: any): Promise<unknown> => {
    if (!model.includes("whisper")) {
      texts.push(input);
      return { response: o.words?.(input) ?? "[]", usage: { prompt_tokens: 100, completion_tokens: 20 } };
    }
    heard.push(input);
    // 好幾段同時送出去，先後不一定：看聲音裡第一格的號碼，就知道是第幾分鐘。
    const at = Buffer.from(input.audio, "base64");
    const n = Math.round((((at[40] ?? 0) + (at[41] ?? 0) * 128) * 1152) / 44100 / 60);
    return { segments: (o.hears ?? twoLines)(n).map(([start, end, text]) => ({ start, end, text })), transcription_info: { duration: 60 } };
  };
  const w = await start({ env: { AI: { run }, ...(o.claude ? { ANTHROPIC_API_KEY: "test-key" } : {}), ...o.env } as never });
  if (o.claude) {
    net.fetch = (async (url: string, init?: RequestInit) => {
      if (!url.startsWith("https://api.anthropic.com/")) throw new Error(`測試不可以連到外面：${url}`);
      const body = JSON.parse(String(init?.body)) as { messages: { content: { text: string }[] }[] };
      const prompt = body.messages[0]!.content.at(-1)!.text;
      asked.push(prompt);
      return Response.json({ id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "text", text: o.claude!(prompt) }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 100 } });
    }) as typeof net.fetch;
  }
  /** 一筆教材換成這麼長的影片，聲音已經存好（不用去外面拿）。回來源編號。 */
  const sound = async (lesson: string, seconds: number, seed = 0): Promise<string> => {
    const { media_id: src } = w.one<{ media_id: string }>("SELECT media_id FROM lessons WHERE id = ?", lesson);
    const [youtube, ref] = [src.startsWith("yt:"), src.slice(3)];
    const key = youtube ? `yt-audio/${ref}.mp3` : ref;
    await w.env.MEDIA.put(key, mp3(seconds, seed));
    if (youtube) w.env.DB.raw.prepare("INSERT OR REPLACE INTO yt_audio (video, audio_key, bytes, way, created_at) VALUES (?, ?, 1, 'catcher', '2026-12-01T00:00:00.000Z')").run(ref, key);
    w.env.DB.raw.prepare("UPDATE media SET seconds = ? WHERE id = ?").run(seconds, src);
    await renew();
    return src;
  };
  /** 直接改過資料表以後，讓目錄、快照都重新讀。 */
  const renew = async (): Promise<void> => {
    w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
    w.env.MEMORY!.versionsAt = 0;
    // 管理的人一定等新的：先讓他讀一次，詞庫、哪些影片有逐字稿就都是最新的。
    for (const path of ["/courses/c-good", "/admin/glossary", "/lessons/l-new1/play"]) await w.as("super").get(path);
    await w.drain();
  };
  const job = (minutes = 12) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, minutes);
  /** 排著等的工作現在就做，做到沒有為止；一般會員看到的也換成最新的（平常會慢幾秒）。 */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await w.due();
    await renew();
  };
  return Object.assign(w, { heard, asked, texts, sound, renew, job, settle });
}
