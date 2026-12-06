import { Image, Text, View } from "react-native";
import { Callout, Marker } from "react-native-maps";

import { API_BASE_URL } from "../config";
import { hazardLabel } from "../constants";
import { issueMessage } from "../lib/routes";
// Map callouts are always drawn on a white bubble, so they keep the light styles.
import { LIGHT_STYLES as styles } from "../theme";

function pinColor(severity, onRoute) {
  if (severity >= 4) return "red";
  if (severity >= 3 || onRoute) return "orange";
  return "yellow";
}

// A map pin for a report, with a callout that explains how reliable it is.
// `onRoute` markers are the ones shown during navigation and say "Mapped"/"Reported".
export default function HazardMarker({ hazard, onRoute = false }) {
  const label = hazardLabel(hazard.hazard_type);
  const origin = hazard.implicit ? "Mapped" : "Reported";
  const title = onRoute
    ? `${origin} ${label.toLowerCase()} · severity ${hazard.severity}/5`
    : `${label} — severity ${hazard.severity}`;

  return (
    <Marker
      coordinate={{ latitude: hazard.lat, longitude: hazard.lon }}
      title={title}
      description={issueMessage(hazard)}
      pinColor={pinColor(hazard.severity, onRoute)}
    >
      <Callout>
        <View style={styles.callout}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            {label} · severity {hazard.severity}
            {onRoute ? "/5" : ""}
          </Text>
          <Text style={styles.body}>{issueMessage(hazard)}</Text>
          {onRoute && hazard.suggested && (
            <Text style={styles.caption}>
              Unreviewed photo suggestion: {hazardLabel(hazard.suggested.hazard_type)} · severity{" "}
              {hazard.suggested.severity}. Not applied to routing.
            </Text>
          )}
          {hazard.photo && (
            <Image
              source={{ uri: `${API_BASE_URL}/${hazard.photo}` }}
              style={styles.calloutPhoto}
              accessibilityLabel="Community-reported barrier photo"
            />
          )}
        </View>
      </Callout>
    </Marker>
  );
}
