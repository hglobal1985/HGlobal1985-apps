import { audioPlan, extractAudioPart, readAudioTrack, type AudioTrack } from "../../../../launch/src/core/audio-extract";

/**
 * 一般影片檔（上傳的附件影片 MP4／MOV）只取出聲音給 <audio> 播（杜杜龍 2026-12-21：主畫面 App 縮小後通知欄有播放器、但會暫停）。
 * 原因：安卓 Chrome 只准「純聲音」在背景繼續播；<audio> 直接放整支影片檔，瀏覽器看得出裡面有影像，縮小就暫停。
 * 做法：跟逐字稿同一套取聲音程式（core/audio-extract.ts），在手機上用分段讀取只抓聲音那幾格，
 * 組成 AAC（ADTS）一段一段餵給 MediaSource；播到哪就先抓後面約 1 分鐘，往回拖或往後跳也照秒數補抓。
 * 不另存檔案、不多佔雲端空間。讀不懂的檔（聲音不是 AAC 等）回 false，交回原本的直接播放。
 */
const PART_SEC = 10;
const AHEAD_SEC = 60;
const KEEP_BEHIND_SEC = 90;

const cleanups = new WeakMap<HTMLMediaElement, () => void>();
/** 換影片、關閉播放器時清掉上一支的分段讀取。 */
export function stopAdtsSource(el: HTMLMediaElement | null) {
  if (!el) return;
  cleanups.get(el)?.();
  cleanups.delete(el);
}

export async function attachAdtsSource(el: HTMLMediaElement, url: string, alive: () => boolean): Promise<boolean> {
  try {
    if (typeof MediaSource === "undefined" || !MediaSource.isTypeSupported("audio/aac")) return false;
    const read = async (offset: number, length: number) => {
      const r = await fetch(url, { headers: { range: `bytes=${offset}-${offset + Math.max(1, length) - 1}` } });
      if (!r.ok) throw new Error(`read ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    };
    const probe = await fetch(url, { headers: { range: "bytes=0-0" } });
    const size = Number(/\/(\d+)$/.exec(probe.headers.get("content-range") ?? "")?.[1] ?? 0);
    await probe.body?.cancel().catch(() => undefined);
    if (!size || !alive()) return false;
    const track: AudioTrack = await readAudioTrack(read, size);
    if (!alive()) return false;
    const plan = audioPlan(track, PART_SEC);
    // 影片裡聲音和畫面是交錯存放的，一格一格分開讀要發幾十次請求，手機網路下抓得比播得慢（拖時間軸後一直轉圈，杜杜龍 2026-12-21 錄影）。
    // 改成一段只發一次請求：把這一段聲音所在的整個範圍一次讀回來（含夾在中間的畫面資料），再從裡面切出聲音。
    const spanReader = (i: number) => {
      const list = track.frames.slice(i * plan.framesPerPart, (i + 1) * plan.framesPerPart);
      if (!list.length) return read;
      const from = Math.min(...list.map((f) => f.offset));
      const to = Math.max(...list.map((f) => f.offset + f.size));
      if (to - from > 24 * 1024 * 1024) return read;
      let buf: Promise<Uint8Array> | null = null;
      return async (offset: number, length: number) => {
        if (offset < from || offset + length > to) return read(offset, length);
        buf ??= read(from, to - from);
        return (await buf).subarray(offset - from, offset - from + length);
      };
    };
    const partStart = (i: number) => (i * plan.framesPerPart * 1024) / track.rate;
    const ms = new MediaSource();
    const objUrl = URL.createObjectURL(ms);
    let stopped = false;
    const done = new Set<number>();
    let busy = false;
    let again = false;
    let sb: SourceBuffer | null = null;
    const onTime = () => (busy ? (again = true) : void pump());
    const stop = () => {
      stopped = true;
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("seeking", onTime);
      URL.revokeObjectURL(objUrl);
    };
    cleanups.set(el, stop);
    const waitIdle = (b: SourceBuffer) => (b.updating ? new Promise<void>((ok) => b.addEventListener("updateend", () => ok(), { once: true })) : Promise.resolve());
    async function pump() {
      if (busy || stopped || !sb || ms.readyState === "closed") return;
      busy = true;
      try {
        const now = el.currentTime;
        // 往回拖、往後跳：把離現在太遠的已抓段落清掉（省手機記憶體），之後需要再抓。
        const far = [...done].filter((i) => partStart(i + 1) < now - KEEP_BEHIND_SEC || partStart(i) > now + AHEAD_SEC * 3);
        for (const i of far) {
          await waitIdle(sb);
          sb.remove(partStart(i), Math.min(partStart(i + 1), ms.duration));
          await waitIdle(sb);
          done.delete(i);
        }
        const first = Math.floor(now / PART_SEC);
        const last = Math.min(plan.parts - 1, Math.floor((now + AHEAD_SEC) / PART_SEC));
        for (let i = Math.max(0, first); i <= last; i++) {
          if (done.has(i)) continue;
          const data = await extractAudioPart(spanReader(i), track, i, PART_SEC);
          if (stopped || !alive()) return;
          await waitIdle(sb);
          // ADTS 沒有分段標記，解析器常停在「段落中」，這時改起點會被拒（拖時間軸後就再也接不上，杜杜龍 2026-12-21 錄影）：先 abort 重置。
          if (sb.timestampOffset !== partStart(i)) {
            sb.abort();
            sb.timestampOffset = partStart(i);
          }
          sb.appendBuffer(data as unknown as BufferSource);
          await waitIdle(sb);
          done.add(i);
          if (again) break; // 使用者拖了時間軸：重新從新位置開始抓
        }
        // 拖到段落起點時，聲音資料常從起點之後零點幾秒才開始，播放器會卡在這個小空隙不動：直接跳過去。
        const b = el.buffered;
        for (let k = 0; k < b.length; k++) if (b.start(k) > el.currentTime && b.start(k) - el.currentTime < 0.5) el.currentTime = b.start(k) + 0.01;
        // 後面都抓完了就告訴播放器「到此結束」，它才知道播到最後是播完、不是還要等資料。
        // 以前要「全部段落都在手上」才說，但播過很久的段落會先清掉，超過兩三分鐘的影片永遠湊不齊：播完停在最後一格一直轉瓢蟲（杜杜龍 2026-12-23 錄影）。
        let rest = Math.max(0, Math.floor(el.currentTime / PART_SEC));
        while (rest < plan.parts && done.has(rest)) rest++;
        if (rest >= plan.parts) {
          await waitIdle(sb);
          if (ms.readyState === "open") ms.endOfStream();
        }
      } catch (e) {
        console.warn("純聲音分段", e); // 這一輪沒抓到：下次播放時間更新再試
      } finally {
        busy = false;
      }
      if (again && !stopped) {
        again = false;
        void pump();
      }
    }
    await new Promise<void>((ok) => {
      ms.addEventListener("sourceopen", () => ok(), { once: true });
      el.src = objUrl;
    });
    if (!alive()) return stop(), false;
    sb = ms.addSourceBuffer("audio/aac");
    ms.duration = plan.seconds;
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("seeking", onTime);
    void pump();
    return true;
  } catch {
    stopAdtsSource(el);
    return false;
  }
}
