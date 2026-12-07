import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { space } from "@/theme/tokens";
import { GROUP_W, SearchButton, SearchTextRow, type SearchVoice } from "./search-box";
import { ViewToggleGroup, type CourseViewMode } from "./view-toggle";

/**
 * 課程頁最上方的工具列＋搜尋（杜杜龍 2026-12-06 永久：手機、平板、電腦網頁版一模一樣，只用這一個元件，不可再分寬版另做）。
 * 第一列＝搜尋（語音）按鈕＋「全部｜列表｜人物｜分類（｜中心）」連成一體；搜尋文字固定顯示在第二列；其下 children（單元篩選、關聯詞…）。
 */
export function CourseToolbar(p: {
  sv: SearchVoice;
  mode: CourseViewMode;
  onMode: (m: CourseViewMode) => void;
  onMyCenter?: () => void;
  catOn: boolean;
  onCat: () => void;
  onCatClear: () => void;
  searchOpen: boolean;
  q: string;
  onQ: (v: string) => void;
  onClearSearch: () => void;
  children?: ReactNode;
}) {
  const [rowW, setRowW] = useState(0);
  const listening = p.sv.voice.listening;
  return (
    <View>
      <View style={[styles.row]} onLayout={(e) => setRowW(Math.floor(e.nativeEvent.layout.width))}>
        <SearchButton sv={p.sv} active={listening} rowWidth={rowW} groupW={GROUP_W + (p.onMyCenter ? 45 : 0)} />
        <ViewToggleGroup joined={!listening} onMyCenter={p.onMyCenter} value={p.mode} onChange={p.onMode} catOn={p.catOn} onCat={p.onCat} onCatClear={p.onCatClear} />
      </View>
      {p.searchOpen || p.q || listening ? (
        <View style={{ marginTop: space.xs }}>
          <SearchTextRow sv={p.sv} value={p.q} onChange={p.onQ} onClear={p.onClearSearch} />
        </View>
      ) : null}
      {p.children}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center", flexWrap: "nowrap", gap: 0 } });
