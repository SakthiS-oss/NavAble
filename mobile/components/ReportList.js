import { Alert, Image, Text, View } from "react-native";

import { API_BASE_URL } from "../config";
import { hazardLabel } from "../constants";
import useTheme from "../hooks/useTheme";
import Button from "./Button";

function newestFirst(a, b) {
  return (b.reported_at || "").localeCompare(a.reported_at || "");
}

// Active community reports, newest first, each with a delete action.
export default function ReportList({ hazards, onDelete }) {
  const { styles } = useTheme();
  const confirmDelete = (hazard) =>
    Alert.alert(
      "Delete this community report?",
      `${hazardLabel(hazard.hazard_type)} · severity ${hazard.severity}/5. This removes the report for everyone using this backend.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete report", style: "destructive", onPress: () => onDelete(hazard) },
      ],
    );

  if (hazards.length === 0) {
    return <Text style={styles.body}>No active community reports.</Text>;
  }
  return [...hazards].sort(newestFirst).map((hazard) => (
    <View key={hazard.id} style={styles.card}>
      <Text style={styles.cardTitle}>
        {hazardLabel(hazard.hazard_type)} · severity {hazard.severity}/5
      </Text>
      <Text style={styles.body}>{hazard.description || "No description provided."}</Text>
      {hazard.photo && (
        <Image
          source={{ uri: `${API_BASE_URL}/${hazard.photo}` }}
          style={styles.preview}
          accessibilityLabel="Community-reported barrier photo"
        />
      )}
      <Text style={styles.caption}>
        {hazard.reported_at
          ? new Date(hazard.reported_at).toLocaleString()
          : "Report time unavailable"}{" "}
        · unverified community report
      </Text>
      <Button
        label={`Delete ${hazardLabel(hazard.hazard_type).toLowerCase()} report`}
        icon="delete-outline"
        destructive
        onPress={() => confirmDelete(hazard)}
        style={styles.fullButton}
      />
    </View>
  ));
}
