import { Switch, Text, TextInput, View } from "react-native";

import { HAZARD_TYPES, REPORT_EXPIRY_OPTIONS } from "../constants";
import useTheme from "../hooks/useTheme";
import Button from "./Button";

const SEVERITIES = [1, 2, 3, 4, 5];

// The editable details of a barrier report: type, severity, closure, width, notes, expiry.
export default function ReportFields({ draft }) {
  const { styles } = useTheme();
  const {
    hazardType,
    setHazardType,
    severity,
    setSeverity,
    pathClosed,
    setPathClosed,
    clearWidth,
    setClearWidth,
    description,
    setDescription,
    setAssessment,
    expiry,
    setExpiry,
  } = draft;

  return (
    <>
      <Text style={styles.label}>What is the hazard?</Text>
      <View style={styles.grid}>
        {HAZARD_TYPES.map((type) => (
          <Button
            key={type.value}
            label={type.label}
            icon={type.icon}
            selected={hazardType === type.value}
            onPress={() => setHazardType(type.value)}
            style={styles.gridButton}
          />
        ))}
      </View>

      <Text style={styles.label}>Severity: {severity} of 5</Text>
      <View style={styles.row}>
        {SEVERITIES.map((level) => (
          <Button
            key={level}
            label={String(level)}
            selected={severity === level}
            onPress={() => setSeverity(level)}
          />
        ))}
      </View>
      <View style={styles.setting}>
        <Text style={styles.body}>Path is completely closed</Text>
        <Switch
          accessibilityLabel="Path completely closed"
          value={pathClosed}
          onValueChange={setPathClosed}
        />
      </View>
      <Text style={styles.label}>Measured clear width (meters, optional)</Text>
      <TextInput
        accessibilityLabel="Measured clear width"
        value={clearWidth}
        onChangeText={setClearWidth}
        keyboardType="decimal-pad"
        placeholder="Leave blank if not measured"
        style={styles.input}
      />
      <Text style={styles.body}>
        Each traveler’s preferences determine whether to avoid this barrier.
      </Text>
      <TextInput
        accessibilityLabel="Optional hazard description"
        placeholder="Optional description"
        value={description}
        onChangeText={(text) => {
          setDescription(text);
          setAssessment(null);
        }}
        style={[styles.input, { height: 90 }]}
        multiline
      />
      <Text style={styles.label}>Temporary? Set expiry</Text>
      <View style={styles.row}>
        {REPORT_EXPIRY_OPTIONS.map(({ hours, label }) => (
          <Button
            key={label}
            label={label}
            selected={expiry === hours}
            onPress={() => setExpiry(hours)}
          />
        ))}
      </View>
    </>
  );
}
