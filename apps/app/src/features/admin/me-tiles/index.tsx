/** 「我的」的格子：四種人各自看到什麼順序。最前面四格是大的；不能用的那幾格會員還是看得到，只是變灰。 */
import { useState } from "react";
import { FormBlock, SegmentTabs, SortList, Text } from "@kit/ui";
import { ME_BIG, ME_TILES, ME_WHO, ME_WHO_LABEL, type MeTilesSetting, type MeWho } from "@shared/walk/me.ts";
import { SettingPage } from "../setting/page.tsx";

export default function MeTilesPage() {
  const [who, setWho] = useState<MeWho>("partner");
  return (
    <SettingPage<MeTilesSetting> code="me-tiles">
      {(v, set) => (
        <>
          <SegmentTabs<MeWho> perRow={2} options={ME_WHO.map((k) => ({ key: k, label: ME_WHO_LABEL[k] }))} value={who} onChange={setWho} />
          <FormBlock title={`${ME_WHO_LABEL[who]}看到的順序`} hint={`最上面 ${ME_BIG} 格是大的，其他排在下面。按住左邊的點可以拖。`}>
            <SortList
              items={v[who]}
              keyOf={(k) => k}
              label={(k) => ME_TILES[k].title}
              onChange={(list) => set({ [who]: list })}
              render={(k, i) => (
                <Text bold={i < ME_BIG} style={{ flex: 1 }}>
                  {ME_TILES[k].title}
                </Text>
              )}
            />
          </FormBlock>
        </>
      )}
    </SettingPage>
  );
}
