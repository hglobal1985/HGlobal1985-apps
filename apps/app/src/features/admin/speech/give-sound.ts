/** 從手機、電腦選一支影片，只把裡面的聲音傳上去（影片本身不上傳）：三款服務都拿不到 YouTube 聲音時用。 */
import { api } from "@kit/data";
import type { Picked } from "@kit/ui";
import { AudioExtractError, openAudio } from "@shared/audio-parts.ts";
import type { SpeechRow } from "@shared/speech.ts";
import { sendFile } from "@/features/files/send";
import { again, BASE } from "./part.ts";

/** 取出聲音算前三成，上傳算後七成。 */
export async function giveSound(src: string, f: Picked, onProgress: (v: number) => void): Promise<void> {
  const from = f.file as Blob;
  const read = async (at: number, n: number) => new Uint8Array(await from.slice(at, at + n).arrayBuffer());
  let sound: Awaited<ReturnType<typeof openAudio>>;
  try {
    sound = await openAudio(read, f.size);
  } catch (e) {
    throw new Error(e instanceof AudioExtractError ? e.message : "這個檔案讀不出聲音，請換一支 MP4 或 MP3");
  }
  const pieces: BlobPart[] = [];
  for (let i = 0; i < sound.parts; i++) {
    pieces.push((await sound.part(i)) as unknown as BlobPart);
    onProgress(((i + 1) / sound.parts) * 0.3);
  }
  const file = new Blob(pieces, { type: "audio/mpeg" });
  const up = await sendFile({ file, name: `${f.name.replace(/\.[^.]+$/, "")}.mp3`, type: "audio/mpeg", size: file.size }, { onProgress: (r) => onProgress(0.3 + r * 0.7) });
  await api<{ row: SpeechRow }>("POST", `${BASE}/sound`, { src, hash: up.hash });
  void again();
}
