import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Alert, Image, Text, View } from "react-native";
import MapView, { Marker } from "react-native-maps";

import Button from "../components/Button";
import ReportFields from "../components/ReportFields";
import ReportList from "../components/ReportList";
import { MAX_CLEAR_WIDTH_M, UMD_CENTER } from "../constants";
import useTheme from "../hooks/useTheme";

const PHOTO_PART = (uri) => ({ uri, name: "barrier.jpg", type: "image/jpeg" });

function invalidWidth(text) {
  if (!text) return false;
  const width = Number(text);
  return !Number.isFinite(width) || width <= 0 || width > MAX_CLEAR_WIDTH_M;
}

export default function ReportScreen({ backend, location, draft, onReportsChanged }) {
  const { dark, styles } = useTheme();
  const [assessing, setAssessing] = useState(false);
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
      Alert.alert("Camera permission needed", "Allow camera access to attach a hazard photo.");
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
      Alert.alert("Photo assessment unavailable", error.message);
    } finally {
      setAssessing(false);
    }
  }

  async function submit() {
    const point = reportLocation || here;
    if (!point) {
      Alert.alert("Choose report location", "Tap the map to mark the actual barrier.");
      return;
    }
    if (invalidWidth(clearWidth)) {
      Alert.alert(
        "Invalid width",
        `Enter a measured width between 0 and ${MAX_CLEAR_WIDTH_M} meters, or leave it blank.`,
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
      const submitted = await backend.api("/report", { method: "POST", body: form });
      setPhoto(null);
      setAssessment(null);
      setDescription("");
      backend.setHazards([...backend.hazards.filter((h) => h.id !== submitted.id), submitted]);
      await onReportsChanged();
      Alert.alert(
        "Report submitted",
        "Your community report will be considered against each traveler’s capabilities.",
      );
    } catch (error) {
      Alert.alert("Could not send report", error.message);
    }
  }

  async function deleteReport(hazard) {
    try {
      await backend.api(`/hazards/${encodeURIComponent(hazard.id)}`, { method: "DELETE" });
      backend.setHazards(backend.hazards.filter((h) => h.id !== hazard.id));
      await onReportsChanged();
    } catch (error) {
      Alert.alert("Could not delete report", error.message);
    }
  }

  const marker = reportLocation || here;
  return (
    <>
      <Text style={styles.title}>Report a barrier</Text>
      <Text style={styles.body}>
        Tap the map to mark the actual barrier. Your phone position may not be the barrier’s
        position.
      </Text>
      <MapView
        style={styles.reportMap}
        userInterfaceStyle={dark ? "dark" : "light"}
        initialRegion={{ ...(here || UMD_CENTER), latitudeDelta: 0.008, longitudeDelta: 0.008 }}
        onPress={(event) => setReportLocation(event.nativeEvent.coordinate)}
      >
        {marker && <Marker coordinate={marker} title="Reported barrier" />}
      </MapView>

      <Button
        label={photo ? "Retake photo" : "Take a photo"}
        icon="camera-outline"
        onPress={takePhoto}
        style={styles.fullButton}
      />
      {photo && (
        <>
          <Image
            source={{ uri: photo }}
            style={styles.preview}
            accessibilityLabel="Photo attached to this hazard report"
          />
          <Text style={styles.body}>
            Optional: send this photo to OpenAI to suggest a barrier type. Review the result before
            submitting. AI does not measure passability or certify safety.
          </Text>
          <Button
            label={assessing ? "Assessing photo…" : "Assess photo with AI"}
            disabled={assessing || !backend.photoAiAvailable}
            onPress={assessPhoto}
          />
          {!backend.photoAiAvailable && (
            <Text style={styles.body}>
              Photo assessment is unavailable. You can still report the barrier manually.
            </Text>
          )}
        </>
      )}
      {assessment && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>AI suggestion · unverified</Text>
          <Text style={styles.body}>{assessment.evidence}</Text>
          <Text style={styles.body}>
            Confidence: {assessment.confidence}. {assessment.uncertainties.join(" ")}
          </Text>
          <Text style={styles.body}>Correct the type and severity below before sending.</Text>
        </View>
      )}

      <ReportFields draft={draft} />
      <Button
        label="Send hazard report"
        icon="send"
        selected
        disabled={assessing}
        onPress={submit}
        style={styles.fullButton}
      />

      <Text style={styles.label}>Community reports</Text>
      <ReportList hazards={backend.hazards} onDelete={deleteReport} />
    </>
  );
}
