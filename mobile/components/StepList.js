import { Text, View } from "react-native";

import useTheme from "../hooks/useTheme";

function formatDistance(meters) {
  if (!meters) return "";
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

// Turn-by-turn directions as text, so the route is usable without seeing the map.
export default function StepList({ steps = [], currentIndex = null, showTitle = true, style }) {
  const { styles } = useTheme();
  if (!steps.length) return null;
  return (
    <View style={style || styles.card} accessibilityLabel="Turn-by-turn directions">
      {showTitle && (
        <Text accessibilityRole="header" style={styles.cardTitle}>
          Directions
        </Text>
      )}
      {steps.map((step, index) => {
        const isCurrent = index === currentIndex;
        return (
          <View
            key={`${index}:${step.instruction}`}
            style={styles.stepRow}
            accessible
            accessibilityLabel={`${isCurrent ? "Current step. " : ""}${step.instruction}${
              step.distance_m ? `, after ${formatDistance(step.distance_m)}` : ""
            }`}
          >
            <Text style={styles.stepDistance}>{formatDistance(step.distance_m)}</Text>
            <Text style={[styles.body, { flex: 1 }, isCurrent && { fontWeight: "800" }]}>
              {step.instruction}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
