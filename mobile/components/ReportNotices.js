import { Text, View } from "react-native";

import { issueMessage } from "../lib/routes";
import useTheme from "../hooks/useTheme";
import { t } from "../lib/i18n";

// Warnings about community reports on the chosen route and on the standard route.
export default function ReportNotices({ onRoute, avoided, maxOnRoute = 3, maxAvoided = 2 }) {
  const { styles } = useTheme();
  return (
    <>
      {onRoute.length > 0 && (
        <View accessibilityRole="alert" style={styles.reportWarning}>
          <Text style={styles.reportWarningTitle}>{t("notice.onRouteTitle")}</Text>
          {onRoute.slice(0, maxOnRoute).map((hazard) => (
            <Text key={hazard.id} style={styles.body}>
              {issueMessage(hazard)}
            </Text>
          ))}
          {onRoute.length > maxOnRoute && (
            <Text style={styles.caption}>
              {t("notice.moreOnMap", { count: onRoute.length - maxOnRoute })}
            </Text>
          )}
        </View>
      )}
      {avoided.length > 0 && (
        <View accessibilityRole="alert" style={styles.reportNotice}>
          <Text style={styles.reportWarningTitle}>{t("notice.standardTitle")}</Text>
          {avoided.slice(0, maxAvoided).map((hazard) => (
            <Text key={hazard.id} style={styles.body}>
              {issueMessage(hazard)}
            </Text>
          ))}
        </View>
      )}
    </>
  );
}
