import { Text, View } from "react-native";

import useTheme from "../hooks/useTheme";
import Button from "./Button";
import { t } from "../lib/i18n";

function RouteOption({ color, title, meta }) {
  const { styles } = useTheme();
  return (
    <View style={styles.routeOptionRow}>
      <View style={[styles.routeSwatch, { backgroundColor: color }]} />
      <View style={styles.routeOptionCopy}>
        <Text style={styles.routeOptionTitle}>{title}</Text>
        <Text style={styles.routeOptionMeta}>{meta}</Text>
      </View>
    </View>
  );
}

function summary(route) {
  return t("common.minMeters", { minutes: route?.minutes || 0, meters: route?.length_m || 0 });
}

// Route choices for a planned trip: standard vs mobility route, the route that avoids
// reported issues, and other suitable alternatives.
export default function RouteCard({ route, routeChoice, onChoose }) {
  const { colors, styles } = useTheme();
  const avoiding = route.hazard_avoiding_route;
  const otherOptions = route.alternatives?.slice(1) || [];

  return (
    <>
      <View style={[styles.card, styles.routeCard]}>
        <Text style={styles.eyebrow}>{t("routes.options")}</Text>
        <RouteOption
          color={colors.red}
          title={t("routes.standard")}
          meta={route.walking?.blocked ? t("routes.noStandard") : summary(route.walking)}
        />
        <RouteOption
          color={colors.green}
          title={t("routes.mobility")}
          meta={
            route.profile_route?.blocked ? t("routes.noMobility") : summary(route.profile_route)
          }
        />
        <Button
          label={
            routeChoice === "mobility" ? t("routes.mobilitySelected") : t("routes.useMobility")
          }
          selected={routeChoice === "mobility"}
          disabled={!!route.profile_route?.blocked}
          onPress={() => onChoose("mobility")}
          style={styles.routeSelectButton}
        />
      </View>

      {avoiding && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("routes.avoidingTitle")}</Text>
          <Text style={styles.body}>
            {avoiding.blocked
              ? route.hazard_avoiding_message
              : t("common.minMeters", { minutes: avoiding.minutes, meters: avoiding.length_m })}
          </Text>
          {!avoiding.blocked && (
            <Button
              label={
                routeChoice === "avoid"
                  ? t("routes.alternativeSelected")
                  : t("routes.useAlternative")
              }
              selected={routeChoice === "avoid"}
              onPress={() => onChoose("avoid")}
            />
          )}
        </View>
      )}

      {otherOptions.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("routes.otherTitle")}</Text>
          {otherOptions.map((option, i) => {
            const choice = `alternative:${i + 1}`;
            return (
              <View key={choice}>
                <Text style={styles.body}>{option.reason}</Text>
                <Button
                  label={t("routes.option", {
                    number: i + 2,
                    minutes: option.minutes,
                    meters: option.length_m,
                  })}
                  selected={routeChoice === choice}
                  onPress={() => onChoose(choice, { showMap: true })}
                />
              </View>
            );
          })}
          <Text style={styles.caption}>{route.alternatives_note}</Text>
        </View>
      )}

      {!!route.hazard_avoiding_message && !avoiding && (
        <View style={styles.reportNotice}>
          <Text style={styles.body}>{route.hazard_avoiding_message}</Text>
        </View>
      )}
    </>
  );
}
