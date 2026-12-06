import { Switch, Text, TextInput, View } from "react-native";

import { HAZARD_TYPES, hazardLabel, REPORT_EXPIRY_OPTIONS } from "../constants";
import useTheme from "../hooks/useTheme";
import Button from "./Button";
import { t } from "../lib/i18n";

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
      <Text style={styles.label}>{t("fields.hazardQuestion")}</Text>
      <View style={styles.grid}>
        {HAZARD_TYPES.map((type) => (
          <Button
            key={type.value}
            label={hazardLabel(type.value)}
            icon={type.icon}
            selected={hazardType === type.value}
            onPress={() => setHazardType(type.value)}
            style={styles.gridButton}
          />
        ))}
      </View>

      <Text style={styles.label}>{t("fields.severity", { severity })}</Text>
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
        <Text style={styles.body}>{t("fields.closed")}</Text>
        <Switch
          accessibilityLabel={t("fields.closedA11y")}
          value={pathClosed}
          onValueChange={setPathClosed}
        />
      </View>
      <Text style={styles.label}>{t("fields.width")}</Text>
      <TextInput
        accessibilityLabel={t("fields.widthA11y")}
        value={clearWidth}
        onChangeText={setClearWidth}
        keyboardType="decimal-pad"
        placeholder={t("fields.widthPlaceholder")}
        style={styles.input}
      />
      <Text style={styles.body}>{t("fields.preferences")}</Text>
      <TextInput
        accessibilityLabel={t("fields.descriptionA11y")}
        placeholder={t("fields.descriptionPlaceholder")}
        value={description}
        onChangeText={(text) => {
          setDescription(text);
          setAssessment(null);
        }}
        style={[styles.input, { height: 90 }]}
        multiline
      />
      <Text style={styles.label}>{t("fields.expiry")}</Text>
      <View style={styles.row}>
        {REPORT_EXPIRY_OPTIONS.map(({ hours, key }) => (
          <Button
            key={key}
            label={t(key)}
            selected={expiry === hours}
            onPress={() => setExpiry(hours)}
          />
        ))}
      </View>
    </>
  );
}
