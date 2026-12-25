/** 開關（按了馬上生效）：`<SwitchRow label="音效" value={on} onChange={setOn} />`；只要開關本身用 Switch。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

const Knob = ({ value }: { value: boolean }) => {
  const { c, sz } = useTheme();
  const [w, h] = [sz(52), sz(31)];
  return (
    <View style={{ width: w, height: h, borderRadius: h, padding: 2, backgroundColor: value ? c.accent : c.track }}>
      <View style={[{ width: h - 4, height: h - 4, borderRadius: h, backgroundColor: c.onInk === "#FFFFFF" ? c.onInk : c.textOnAccent, boxShadow: "0px 1px 3px rgba(0,0,0,0.3)", transform: [{ translateX: value ? w - h : 0 }] }, { transitionProperty: "transform", transitionDuration: "180ms" } as object]} />
    </View>
  );
};
export function Switch({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Press role="switch" label={label} aria-checked={value} disabled={disabled} squeeze="none" onPress={() => onChange(!value)} style={{ padding: 8, margin: -8, opacity: disabled ? 0.45 : 1 }}>
      <Knob value={value} />
    </Press>
  );
}
export function SwitchRow({ label, sub, icon, value, onChange, disabled, why }: { label: string; sub?: string; icon?: IconName; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; why?: string }) {
  const { c, sz, sp } = useTheme();
  const off = disabled || !!why;
  return (
    <Press role="switch" aria-checked={value} disabled={off} squeeze="row" onPress={() => onChange(!value)} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(56), paddingVertical: sp(6), opacity: off ? 0.5 : 1 }}>
      {icon ? <Icon name={icon} size={24} color={c.accentText} /> : null}
      <View style={{ flex: 1 }}>
        <Text>{label}</Text>
        {why || sub ? (
          <Text variant="caption" tone="muted">
            {why ?? sub}
          </Text>
        ) : null}
      </View>
      <Knob value={value} />
    </Press>
  );
}
