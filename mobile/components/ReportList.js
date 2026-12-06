import { Alert, Image, Text, View } from "react-native";

import { API_BASE_URL } from "../config";
import { hazardLabel } from "../constants";
import useTheme from "../hooks/useTheme";
import Button from "./Button";
import { t } from "../lib/i18n";

function newestFirst(a, b) {
  return (b.reported_at || "").localeCompare(a.reported_at || "");
}

// Active community reports, newest first. Reports made on this phone can be deleted.
export default function ReportList({ hazards, canDelete, onDelete }) {
  const { styles } = useTheme();
  const confirmDelete = (hazard) =>
    Alert.alert(
      t("list.deleteTitle"),
      t("list.deleteBody", { label: hazardLabel(hazard.hazard_type), severity: hazard.severity }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("list.deleteConfirm"), style: "destructive", onPress: () => onDelete(hazard) },
      ],
    );

  if (hazards.length === 0) {
    return <Text style={styles.body}>{t("list.empty")}</Text>;
  }
  return [...hazards].sort(newestFirst).map((hazard) => (
    <View key={hazard.id} style={styles.card}>
      <Text style={styles.cardTitle}>
        {t("common.severity", {
          label: hazardLabel(hazard.hazard_type),
          severity: hazard.severity,
        })}
      </Text>
      <Text style={styles.body}>{hazard.description || t("list.noDescription")}</Text>
      {hazard.photo && (
        <Image
          source={{ uri: `${API_BASE_URL}/${hazard.photo}` }}
          style={styles.preview}
          accessibilityLabel={t("map.photoA11y")}
        />
      )}
      <Text style={styles.caption}>
        {hazard.reported_at
          ? new Date(hazard.reported_at).toLocaleString()
          : t("list.timeUnavailable")}
        {t("list.unverified")}
        {canDelete(hazard) && t("list.yours")}
      </Text>
      {canDelete(hazard) && (
        <Button
          label={t("list.deleteButton", { label: hazardLabel(hazard.hazard_type) })}
          icon="delete-outline"
          destructive
          onPress={() => confirmDelete(hazard)}
          style={styles.fullButton}
        />
      )}
    </View>
  ));
}
