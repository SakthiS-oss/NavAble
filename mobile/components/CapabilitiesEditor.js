import { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";

import useTheme from "../hooks/useTheme";
import Button from "./Button";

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
      <Text style={styles.cardTitle}>Your route capabilities</Text>
      <Text style={styles.body}>
        Presets are starting suggestions. Your choices below control the route.
      </Text>
      {["stairs", "rough_surface"].map((key) => (
        <View key={key}>
          <Text style={styles.label}>
            {key === "stairs" ? "Stairs" : "Rough surfaces / potholes"}
          </Text>
          <View style={styles.row}>
            {[
              ["allow", "Okay for me"],
              ["avoid", "Prefer to avoid"],
              ["block", "Do not use"],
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
      {number("max_uphill_pct", "Maximum uphill grade (%)", 100)}
      {number("max_downhill_pct", "Maximum downhill grade (%)", 100)}
      {number("min_width_m", "Minimum clear width (meters)", 5)}
      <Text style={styles.body}>
        Grade is rise or fall per 100 meters. Enter 0 to exclude estimated uphill or downhill; leave
        blank if you have no limit. Terrain estimates may miss short ramps and cross-slope.
      </Text>
      <Text style={styles.label}>Unassessed paths</Text>
      <Button
        label="Show with warnings"
        selected={value.unknown_policy === "warn"}
        onPress={() => update("unknown_policy", "warn")}
      />
      <Button
        label="Exclude unassessed paths"
        selected={value.unknown_policy === "exclude"}
        onPress={() => update("unknown_policy", "exclude")}
      />
      <Text style={styles.body}>
        Much of campus is unassessed. Excluding unknown paths may leave no route.
      </Text>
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
        placeholder="No limit specified"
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
