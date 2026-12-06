import { Text, View } from "react-native";

import useTheme from "../hooks/useTheme";
import { stepText, words } from "../lib/voiceLanguage";
import { t } from "../lib/i18n";

function formatDistance(meters) {
  if (!meters) return "";
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

// Turn-by-turn directions as text, so the route is usable without seeing the map.
export default function StepList({
  steps = [],
  currentIndex = null,
  showTitle = true,
  style,
  language = "en-US",
}) {
  const { styles } = useTheme();
  if (!steps.length) return null;
  return (
    <View style={style || styles.card} accessibilityLabel={t("steps.a11y")}>
      {showTitle && (
        <Text accessibilityRole="header" style={styles.cardTitle}>
          {words(language).directions}
        </Text>
      )}
      {steps.map((step, index) => {
        const isCurrent = index === currentIndex;
        const text = stepText(step, language);
        return (
          <View
            key={`${index}:${step.instruction}`}
            style={styles.stepRow}
            accessible
            accessibilityLabel={`${isCurrent ? t("steps.current") : ""}${text}${
              step.distance_m ? t("steps.after", { distance: formatDistance(step.distance_m) }) : ""
            }`}
          >
            <Text style={styles.stepDistance}>{formatDistance(step.distance_m)}</Text>
            <Text style={[styles.body, { flex: 1 }, isCurrent && { fontWeight: "800" }]}>
              {text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
