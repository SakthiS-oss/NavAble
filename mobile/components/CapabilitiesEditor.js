import { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";

import useTheme from "../hooks/useTheme";
import Button from "./Button";
import { t } from "../lib/i18n";

// Stair handling per profile; any other profile allows stairs.
const STAIRS_BY_PROFILE = {
  manual_wheelchair: "block",
  power_wheelchair: "block",
  stroller: "block",
  cane_or_walker: "avoid",
};

export const defaultCapabilities = (profile) => ({
  stairs: STAIRS_BY_PROFILE[profile] || "allow",
  max_uphill_pct: null,
  max_downhill_pct: null,
  min_width_m: null,
  rough_surface: profile === "walking" ? "allow" : "avoid",
  unknown_policy: "warn",
});
export default function CapabilitiesEditor({ value, onChange }) {
  const { styles } = useTheme();
  const update = (key, next) => onChange({ ...value, [key]: next });
  const number = (key, label, max) => (
    <NumberField
      key={key}
      label={label}
      value={value[key]}
      max={max}
      positive={key === "min_width_m"}
      onChange={(next) => update(key, next)}
    />
  );
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{t("caps.title")}</Text>
      <Text style={styles.body}>{t("caps.intro")}</Text>
      {["stairs", "rough_surface"].map((key) => (
        <View key={key}>
          <Text style={styles.label}>{key === "stairs" ? t("caps.stairs") : t("caps.rough")}</Text>
          <View style={styles.row}>
            {[
              ["allow", t("caps.allow")],
              ["avoid", t("caps.avoid")],
              ["block", t("caps.block")],
            ].map(([mode, label]) => (
              <Button
                key={mode}
                label={label}
                selected={value[key] === mode}
                onPress={() => update(key, mode)}
              />
            ))}
          </View>
        </View>
      ))}
      {number("max_uphill_pct", t("caps.uphill"), 100)}
      {number("max_downhill_pct", t("caps.downhill"), 100)}
      {number("min_width_m", t("caps.width"), 5)}
      <Text style={styles.body}>{t("caps.gradeNote")}</Text>
      <Text style={styles.label}>{t("caps.unassessed")}</Text>
      <Button
        label={t("caps.warn")}
        selected={value.unknown_policy === "warn"}
        onPress={() => update("unknown_policy", "warn")}
      />
      <Button
        label={t("caps.exclude")}
        selected={value.unknown_policy === "exclude"}
        onPress={() => update("unknown_policy", "exclude")}
      />
      <Text style={styles.body}>{t("caps.unassessedNote")}</Text>
    </View>
  );
}

function NumberField({ value, onChange, label, max, positive }) {
  const { styles } = useTheme();
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => {
    if ((text === "" ? null : Number(text)) !== value) setText(value === null ? "" : String(value));
  }, [value]);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType="decimal-pad"
        placeholder={t("caps.noLimit")}
        value={text}
        onChangeText={(next) => {
          if (!/^\d*\.?\d*$/.test(next)) return;
          const n = Number(next);
          if (next !== "" && (!Number.isFinite(n) || n > max)) return;
          setText(next);
          if (next === "") onChange(null);
          else if (next !== "." && (!positive || n > 0)) onChange(n);
        }}
        onBlur={() => setText(value === null ? "" : String(value))}
        style={styles.input}
      />
    </View>
  );
}
