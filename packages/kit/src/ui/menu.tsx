/** 「⋯」選單：`<Menu items={[{ label: "編輯", icon: "create-outline", onPress }, { label: "刪除", danger: true, onPress }]} />` */
import { View } from "react-native";
import { IconButton } from "./icon-button.tsx";
import type { IconName } from "./icon";
import { Popover, useAnchor } from "./popover.tsx";
import { SheetRow } from "./sheet-row.tsx";

export type MenuItem = { label: string; sub?: string; icon?: IconName; danger?: boolean; /** 灰色不能按的原因。 */ why?: string; onPress?: () => void };
export function Menu({ items, label = "更多", icon = "ellipsis-vertical", color, look }: { items: (MenuItem | null | false | undefined)[]; label?: string; icon?: IconName; color?: string; look?: "plain" | "soft" }) {
  const { ref, anchor, open, close } = useAnchor();
  const list = items.filter((x): x is MenuItem => !!x);
  if (!list.length) return null;
  return (
    <>
      <View ref={ref} collapsable={false}>
        <IconButton icon={icon} label={label} color={color} look={look} onPress={open} />
      </View>
      {anchor ? (
        <Popover anchor={anchor} onClose={close} width={260} align="end" label={label}>
          {list.map((m) => (
            <SheetRow
              key={m.label}
              title={m.label}
              subtitle={m.sub}
              icon={m.icon}
              danger={m.danger}
              why={m.why}
              onPress={() => {
                close();
                m.onPress?.();
              }}
            />
          ))}
        </Popover>
      ) : null}
    </>
  );
}
