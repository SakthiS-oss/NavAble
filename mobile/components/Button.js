import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { COLORS, styles } from "../theme";

export default function Button({
  label,
  onPress,
  icon,
  selected = false,
  disabled = false,
  destructive = false,
  iconOnly = false,
  role = "button",
  style,
}) {
  let textColor = COLORS.ink;
  if (selected) textColor = "white";
  else if (destructive && iconOnly) textColor = COLORS.red;
  else if (destructive) textColor = COLORS.red;

  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        selected && styles.selected,
        destructive && styles.destructiveButton,
        disabled && styles.disabled,
        iconOnly && styles.iconButton,
        style,
      ]}
    >
      <View style={styles.buttonContent}>
        {icon && (
          <MaterialCommunityIcons
            name={icon}
            size={iconOnly ? 24 : 20}
            color={textColor}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        )}
        {!iconOnly && (
          <Text
            style={[
              styles.buttonText,
              selected && styles.selectedText,
              destructive && styles.destructiveButtonText,
            ]}
          >
            {label}
          </Text>
        )}
      </View>
    </Pressable>
  );
}
