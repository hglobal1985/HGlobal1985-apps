/**
 * 外層自己不擋手指，裡面的按鈕照樣可以按：`<View style={[排版, through]}>`。
 * 直接寫 style={{ pointerEvents: "box-none" }} 在網頁上沒有作用（瀏覽器不認得這個字，要先登記過的樣式才會換成它懂的寫法），所以統一用這一個。
 */
import { StyleSheet } from "react-native";
export const { through } = StyleSheet.create({ through: { pointerEvents: "box-none" } });
