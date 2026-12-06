import AsyncStorage from "@react-native-async-storage/async-storage";
import { Accelerometer } from "expo-sensors";
import { useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";

import Button from "../components/Button";
import { GENTLE_SLOPE_PCT, MAX_RAMP_SLOPE_PCT, STORAGE_KEYS } from "../constants";
import useTheme from "../hooks/useTheme";

const SAMPLE_INTERVAL_MS = 100;
const SMOOTHING_SAMPLES = 10; // About one second of readings.

function average(samples) {
  const sum = samples.reduce((acc, s) => ({ x: acc.x + s.x, y: acc.y + s.y, z: acc.z + s.z }), {
    x: 0,
    y: 0,
    z: 0,
  });
  return { x: sum.x / samples.length, y: sum.y / samples.length, z: sum.z / samples.length };
}

// Slope in percent between the current gravity vector and the "flat" reference.
// Comparing against a measured reference cancels sensor bias and phone-case tilt.
export function slopePercent(gravity, flat) {
  const dot = gravity.x * flat.x + gravity.y * flat.y + gravity.z * flat.z;
  const magnitude =
    Math.hypot(gravity.x, gravity.y, gravity.z) * Math.hypot(flat.x, flat.y, flat.z);
  if (!magnitude) return 0;
  const angle = Math.acos(Math.max(-1, Math.min(1, dot / magnitude)));
  return Math.tan(angle) * 100;
}

function verdict(percent, colors) {
  if (percent <= GENTLE_SLOPE_PCT) return { color: colors.green, label: "Gentle" };
  if (percent <= MAX_RAMP_SLOPE_PCT) return { color: colors.amber, label: "Steep for some users" };
  return { color: colors.red, label: "Steeper than a 1:12 ramp" };
}

function severityFor(percent) {
  if (percent <= GENTLE_SLOPE_PCT) return 1;
  if (percent <= MAX_RAMP_SLOPE_PCT) return 2;
  if (percent <= 10) return 3;
  if (percent <= 12) return 4;
  return 5;
}

// A ramp slope meter: lay the phone flat on the ramp, read the slope, save it as a report.
export default function SlopeScreen({ backend, location, onReportsChanged }) {
  const { colors, styles } = useTheme();
  const [flat, setFlat] = useState(null);
  const [gravity, setGravity] = useState(null);
  const [available, setAvailable] = useState(true);
  const [saving, setSaving] = useState(false);
  const samples = useRef([]);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEYS.slopeZero)
      .then((saved) => saved && setFlat(JSON.parse(saved)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let subscription;
    Accelerometer.isAvailableAsync()
      .then((ok) => {
        setAvailable(ok);
        if (!ok) return;
        Accelerometer.setUpdateInterval(SAMPLE_INTERVAL_MS);
        subscription = Accelerometer.addListener((reading) => {
          samples.current = [...samples.current, reading].slice(-SMOOTHING_SAMPLES);
          setGravity(average(samples.current));
        });
      })
      .catch(() => setAvailable(false));
    return () => subscription?.remove();
  }, []);

  function zero() {
    if (!gravity) return;
    setFlat(gravity);
    AsyncStorage.setItem(STORAGE_KEYS.slopeZero, JSON.stringify(gravity)).catch(() => {});
  }

  const percent = gravity && flat ? slopePercent(gravity, flat) : null;
  const result = percent == null ? null : verdict(percent, colors);

  async function saveAsReport() {
    setSaving(true);
    try {
      const here = await location.acquireLocation();
      const form = new FormData();
      const fields = {
        lat: here.latitude,
        lon: here.longitude,
        hazard_type: "steep_slope",
        severity: severityFor(percent),
        wheelchair_passable: percent <= MAX_RAMP_SLOPE_PCT,
        measured_slope_pct: Math.min(100, Math.round(percent * 10) / 10),
        description: `Measured slope ${percent.toFixed(1)}% with the NavAble slope meter.`,
        source: "app",
      };
      Object.entries(fields).forEach(([key, value]) => form.append(key, String(value)));
      const saved = await backend.api("/report", { method: "POST", body: form });
      backend.setHazards([...backend.hazards.filter((h) => h.id !== saved.id), saved]);
      await onReportsChanged();
      Alert.alert("Slope saved", "The measured slope was added as a community report.");
    } catch (error) {
      Alert.alert("Could not save slope", error.message);
    } finally {
      setSaving(false);
    }
  }

  if (!available) {
    return (
      <>
        <Text style={styles.title}>Slope meter</Text>
        <Text style={styles.offline}>This phone does not report motion sensor readings.</Text>
      </>
    );
  }

  return (
    <>
      <Text style={styles.title}>Slope meter</Text>
      <Text style={styles.body}>
        1. Place the phone flat on level ground and tap Zero. 2. Lay it flat on the ramp, pointing
        up or down the slope. 3. Wait for the reading to settle.
      </Text>
      <Button
        label={flat ? "Zero again on flat ground" : "Zero on flat ground"}
        icon="crosshairs-gps"
        selected={!flat}
        disabled={!gravity}
        onPress={zero}
        style={styles.fullButton}
      />

      <View style={styles.card} accessible accessibilityLiveRegion="polite">
        {percent == null ? (
          <Text style={styles.body}>
            {flat ? "Waiting for sensor readings…" : "Zero the meter before measuring."}
          </Text>
        ) : (
          <>
            <Text style={[styles.slopeValue, { color: result.color }]}>{percent.toFixed(1)}%</Text>
            <Text style={[styles.slopeVerdict, { color: result.color }]}>{result.label}</Text>
            <Text style={styles.caption}>
              Accessible ramps are usually no steeper than 1:12 ({MAX_RAMP_SLOPE_PCT.toFixed(1)}%).
              Phone readings are estimates; they do not certify a ramp.
            </Text>
          </>
        )}
      </View>

      <Button
        label={saving ? "Saving…" : "Save as steep slope report"}
        icon="content-save-outline"
        disabled={percent == null || saving}
        onPress={saveAsReport}
        style={styles.fullButton}
      />
    </>
  );
}
