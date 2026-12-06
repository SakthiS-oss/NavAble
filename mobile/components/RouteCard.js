import { Text, View } from "react-native";

import useTheme from "../hooks/useTheme";
import Button from "./Button";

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
  return `${route?.minutes || 0} min  ·  ${route?.length_m || 0} m`;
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
        <Text style={styles.eyebrow}>ROUTE OPTIONS</Text>
        <RouteOption
          color={colors.red}
          title="Standard walking"
          meta={route.walking?.blocked ? "No standard route found" : summary(route.walking)}
        />
        <RouteOption
          color={colors.green}
          title="Your mobility route"
          meta={
            route.profile_route?.blocked
              ? "No route matches your saved needs"
              : summary(route.profile_route)
          }
        />
        <Button
          label={routeChoice === "mobility" ? "Mobility route selected" : "Use mobility route"}
          selected={routeChoice === "mobility"}
          disabled={!!route.profile_route?.blocked}
          onPress={() => onChoose("mobility")}
          style={styles.routeSelectButton}
        />
      </View>

      {avoiding && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Alternative avoiding reported issue</Text>
          <Text style={styles.body}>
            {avoiding.blocked
              ? route.hazard_avoiding_message
              : `${avoiding.minutes} min · ${avoiding.length_m} m`}
          </Text>
          {!avoiding.blocked && (
            <Button
              label={routeChoice === "avoid" ? "Alternative selected" : "Use this alternative"}
              selected={routeChoice === "avoid"}
              onPress={() => onChoose("avoid")}
            />
          )}
        </View>
      )}

      {otherOptions.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Other suitable routes</Text>
          {otherOptions.map((option, i) => {
            const choice = `alternative:${i + 1}`;
            return (
              <View key={choice}>
                <Text style={styles.body}>{option.reason}</Text>
                <Button
                  label={`Route ${i + 2}: ${option.minutes} min · ${option.length_m} m`}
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
