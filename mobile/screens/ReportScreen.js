import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Alert, Image, Text, View } from "react-native";
import MapView, { Marker } from "react-native-maps";

import Button from "../components/Button";
import ReportFields from "../components/ReportFields";
import ReportList from "../components/ReportList";
import { MAX_CLEAR_WIDTH_M, UMD_CENTER } from "../constants";
import useReportKeys from "../hooks/useReportKeys";
import useTheme from "../hooks/useTheme";
import { t } from "../lib/i18n";
import { userMessage } from "../lib/errors";

const PHOTO_PART = (uri) => ({ uri, name: "barrier.jpg", type: "image/jpeg" });

function invalidWidth(text) {
  if (!text) return false;
  const width = Number(text);
  return !Number.isFinite(width) || width <= 0 || width > MAX_CLEAR_WIDTH_M;
}

export default function ReportScreen({ backend, location, draft, onReportsChanged }) {
  const { dark, styles } = useTheme();
  const [assessing, setAssessing] = useState(false);
  const reportKeys = useReportKeys();
  const {
    photo,
    setPhoto,
    hazardType,
    setHazardType,
    severity,
    setSeverity,
    description,
    setDescription,
    expiry,
    assessment,
    setAssessment,
    reportLocation,
    setReportLocation,
    clearWidth,
    pathClosed,
  } = draft;
  const here = location.location;

  async function takePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t("report.cameraTitle"), t("report.cameraBody"));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (result.canceled) return;
    setPhoto(result.assets[0].uri);
    setAssessment(null);
    if (here) setReportLocation({ latitude: here.latitude, longitude: here.longitude });
  }

  async function assessPhoto() {
    if (!photo) return;
    setAssessing(true);
    setAssessment(null);
    try {
      const form = new FormData();
      form.append("description", description);
      form.append("photo", PHOTO_PART(photo));
      const result = await backend.api("/report/assess", { method: "POST", body: form });
      setAssessment(result);
      if (result.is_barrier) {
        setHazardType(result.hazard_type);
        setSeverity(result.severity);
      }
    } catch (error) {
      Alert.alert(t("report.aiErrorTitle"), userMessage(error, "report.aiFailed", t));
    } finally {
      setAssessing(false);
    }
  }

  async function submit() {
    const point = reportLocation || here;
    if (!point) {
      Alert.alert(t("report.chooseLocationTitle"), t("report.chooseLocationBody"));
      return;
    }
    if (invalidWidth(clearWidth)) {
      Alert.alert(
        t("report.invalidWidthTitle"),
        t("report.invalidWidthBody", { max: MAX_CLEAR_WIDTH_M }),
      );
      return;
    }
    const fields = {
      lat: point.latitude,
      lon: point.longitude,
      hazard_type: hazardType,
      severity,
      wheelchair_passable: false,
      description,
      source: "app",
      path_closed: pathClosed,
    };
    if (clearWidth) fields.clear_width_m = Number(clearWidth);
    if (expiry) fields.expires_in_hours = expiry;
    if (assessment) fields.assessment_id = assessment.assessment_id;
    try {
      const form = new FormData();
      Object.entries(fields).forEach(([key, value]) => form.append(key, String(value)));
      if (photo) form.append("photo", PHOTO_PART(photo));
      const { delete_token: deleteKey, ...submitted } = await backend.api("/report", {
        method: "POST",
        body: form,
      });
      if (deleteKey) reportKeys.remember(submitted.id, deleteKey);
      setPhoto(null);
      setAssessment(null);
      setDescription("");
      backend.setHazards([...backend.hazards.filter((h) => h.id !== submitted.id), submitted]);
      await onReportsChanged();
      Alert.alert(t("report.submittedTitle"), t("report.submittedBody"));
    } catch (error) {
      Alert.alert(t("report.sendError"), userMessage(error, "report.sendFailed", t));
    }
  }

  async function deleteReport(hazard) {
    try {
      await backend.api(`/hazards/${encodeURIComponent(hazard.id)}`, {
        method: "DELETE",
        headers: { "X-Navable-Delete-Token": reportKeys.keyFor(hazard.id) },
      });
      reportKeys.forget(hazard.id);
      backend.setHazards(backend.hazards.filter((h) => h.id !== hazard.id));
      await onReportsChanged();
    } catch (error) {
      Alert.alert(t("report.deleteError"), userMessage(error, "report.deleteFailed", t));
    }
  }

  const marker = reportLocation || here;
  return (
    <>
      <Text style={styles.title}>{t("report.title")}</Text>
      <Text style={styles.body}>{t("report.tapMap")}</Text>
      <MapView
        style={styles.reportMap}
        userInterfaceStyle={dark ? "dark" : "light"}
        initialRegion={{ ...(here || UMD_CENTER), latitudeDelta: 0.008, longitudeDelta: 0.008 }}
        onPress={(event) => setReportLocation(event.nativeEvent.coordinate)}
      >
        {marker && <Marker coordinate={marker} title={t("report.markerTitle")} />}
      </MapView>

      <Button
        label={photo ? t("report.retakePhoto") : t("report.takePhoto")}
        icon="camera-outline"
        onPress={takePhoto}
        style={styles.fullButton}
      />
      {photo && (
        <>
          <Image
            source={{ uri: photo }}
            style={styles.preview}
            accessibilityLabel={t("report.photoA11y")}
          />
          <Text style={styles.body}>{t("report.aiHint")}</Text>
          <Button
            label={assessing ? t("report.assessing") : t("report.assess")}
            disabled={assessing || !backend.photoAiAvailable}
            onPress={assessPhoto}
          />
          {!backend.photoAiAvailable && (
            <Text style={styles.body}>{t("report.aiUnavailable")}</Text>
          )}
        </>
      )}
      {assessment && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("report.aiTitle")}</Text>
          <Text style={styles.body}>{assessment.evidence}</Text>
          <Text style={styles.body}>
            {t("report.aiConfidence", {
              confidence: assessment.confidence,
              uncertainties: assessment.uncertainties.join(" "),
            })}
          </Text>
          <Text style={styles.body}>{t("report.aiCorrect")}</Text>
        </View>
      )}

      <ReportFields draft={draft} />
      <Button
        label={t("report.send")}
        icon="send"
        selected
        disabled={assessing}
        onPress={submit}
        style={styles.fullButton}
      />

      <Text style={styles.label}>{t("report.community")}</Text>
      <ReportList
        hazards={backend.hazards}
        canDelete={(hazard) => !!reportKeys.keyFor(hazard.id)}
        onDelete={deleteReport}
      />
    </>
  );
}
