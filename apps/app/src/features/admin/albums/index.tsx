/** 中心照片與相簿：封面怎麼放、幾秒換一張、短片多長多大、相簿有哪幾類。每一張照片在相簿裡改。 */
import { FormBlock, ListRow, Stepper } from "@kit/ui";
import { ReelFields } from "../../centers/reel-fields.tsx";
import type { AlbumSetting } from "@shared/settings/walk.ts";
import { ALBUM_GROUPS, type AlbumGroupKey } from "@shared/walk/album.ts";
import { NameOrder } from "../parts/name-order.tsx";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

export default function AlbumsPage() {
  return (
    <SettingPage<AlbumSetting> code="albums" why={(v) => (v.groups.some((x) => !x.title.trim()) ? "每一類都要有名稱" : undefined)}>
      {(v, set) => (
        <Cols
          left={
            <FormBlock title="相簿有哪幾類" hint="相簿第一頁照這個順序。按住左邊的點可以拖；關掉的那一類，相簿和搜尋都不會出現。">
              <NameOrder rows={v.groups} first={ALBUM_GROUPS} max={12} onChange={(rows) => set({ groups: rows.map((x) => ({ ...x, key: x.key as AlbumGroupKey })) })} />
            </FormBlock>
          }
          right={
            <>
              <FormBlock title="中心最上面的封面" hint="全部中心的預設。每個中心的管理員可以在「相簿」或「EDM」的＋裡面改自己的；沒改的跟著這裡。秒數課程頁的封面也用。">
                <ReelFields value={{ sec: v.photoSec, ...v.reel }} onChange={({ sec, ...x }) => set({ ...(sec === undefined ? {} : { photoSec: sec }), ...(Object.keys(x).length ? { reel: { ...v.reel, ...x } } : {}) })} />
                <Stepper label="每個中心最多指定幾張必播" value={v.mustMax} min={1} max={60} unit="張" onChange={(mustMax) => set({ mustMax })} />
              </FormBlock>
              <FormBlock title="短片" hint="中心和課程的活動照片都可以放短片，太長會自動取前面那一段。">
                <Stepper label="最長幾秒" value={v.videoSec} min={5} max={60} step={5} unit="秒" onChange={(videoSec) => set({ videoSec })} />
                <Stepper label="一支最大多少 MB" value={v.videoMb} min={2} max={60} unit="MB" onChange={(videoMb) => set({ videoMb })} />
              </FormBlock>
              <FormBlock title="改照片">
                <ListRow icon="ph-images" title="打開相簿" subtitle="改日期、說明、刪除照片，都在相簿裡按那一張" href="/album" />
              </FormBlock>
            </>
          }
        />
      )}
    </SettingPage>
  );
}
