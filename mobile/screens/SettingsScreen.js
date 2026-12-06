import * as Speech from "expo-speech";
import { Switch, Text, TextInput, View } from "react-native";

import Button from "../components/Button";
import { API_BASE_URL } from "../config";
import { PROFILE_PRESETS, profileLabel } from "../constants";
import { LANGUAGES } from "../lib/voiceLanguage";
import useTheme, { APPEARANCES } from "../hooks/useTheme";
import { t } from "../lib/i18n";
import { userMessage } from "../lib/errors";

const APPEARANCE_ICONS = {
  light: "white-balance-sunny",
  dark: "weather-night",
  system: "theme-light-dark",
};

function AppearancePicker() {
  const { appearance, setAppearance, styles } = useTheme();
  return (
    <>
      <Text style={styles.label}>{t("settings.appearance")}</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {APPEARANCES.map((option) => (
          <Button
            key={option}
            role="radio"
            label={t(`settings.${option}`)}
            icon={APPEARANCE_ICONS[option]}
            selected={appearance === option}
            onPress={() => setAppearance(option)}
            style={styles.appearanceButton}
          />
        ))}
      </View>
    </>
  );
}

function ToggleRow({ label, value, onChange }) {
  const { styles } = useTheme();
  return (
    <View style={styles.setting}>
      <Text style={styles.body}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

export default function SettingsScreen({ backend, profile, voiceWords, onDictate, onSaveNeeds }) {
  const { styles } = useTheme();
  const busy = !profile.profileReady || profile.saving;

  return (
    <>
      <Text style={styles.title}>{t("settings.title")}</Text>

      <Text style={styles.label}>{t("settings.language")}</Text>
      <View style={styles.grid}>
        {LANGUAGES.map(([code, label]) => (
          <Button
            key={code}
            label={label}
            selected={profile.language === code}
            onPress={() =>
              profile
                .chooseLanguage(code)
                .catch((error) => profile.setVoiceNotice(userMessage(error, "error.generic", t)))
            }
          />
        ))}
      </View>
      {!!profile.voiceNotice && <Text style={styles.offline}>{profile.voiceNotice}</Text>}
      <Button
        label={t("settings.testVoice")}
        icon="volume-high"
        onPress={() => {
          Speech.stop();
          Speech.speak(voiceWords.start, { language: profile.language });
        }}
      />

      <Text style={styles.body}>{t("settings.intro")}</Text>
      <Text style={styles.label}>{t("settings.presets")}</Text>
      <View style={styles.grid}>
        {PROFILE_PRESETS.map((preset) => (
          <Button
            key={preset.profile}
            label={profileLabel(preset.profile)}
            icon={preset.icon}
            selected={profile.savedNeeds === preset.description}
            disabled={busy}
            onPress={() => onSaveNeeds(preset.description, preset.profile)}
            style={styles.gridButton}
          />
        ))}
      </View>

      <Button label={voiceWords.dictate} icon="microphone" onPress={onDictate} />
      <TextInput
        accessibilityLabel={t("settings.needsA11y")}
        placeholder={t("settings.needsPlaceholder")}
        value={profile.mobilityNeeds}
        onChangeText={(text) => {
          profile.setMobilityNeeds(text);
          profile.setProfileMessage("");
        }}
        editable={!busy}
        multiline
        maxLength={500}
        textAlignVertical="top"
        style={[styles.input, { minHeight: 160, marginTop: 18 }]}
      />
      <Button
        label={profile.saving ? t("common.saving") : t("settings.save")}
        selected
        disabled={busy || !profile.mobilityNeeds.trim()}
        onPress={() => onSaveNeeds()}
        style={styles.fullButton}
      />
      {!!profile.profileMessage && (
        <Text accessibilityRole="alert" style={styles.body}>
          {profile.profileMessage}
        </Text>
      )}
      {!!profile.savedNeeds && (
        <Text style={styles.caption}>
          {t("settings.usingProfile", { profile: profileLabel(profile.profile) })}
        </Text>
      )}
      {profile.interpretation && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("settings.understandTitle")}</Text>
          <Text style={styles.body}>
            {profile.interpretation.summary || profile.interpretation.explanation}
          </Text>
          {profile.interpretation.notes?.map((note) => (
            <Text key={note} style={styles.body}>
              {note}
            </Text>
          ))}
          <Text style={styles.caption}>{t("settings.understandNote")}</Text>
        </View>
      )}

      <AppearancePicker />
      <ToggleRow
        label={t("settings.spoken")}
        value={profile.voice}
        onChange={profile.changeVoice}
      />
      <ToggleRow
        label={t("settings.vibration")}
        value={profile.vibration}
        onChange={profile.changeVibration}
      />

      {/* Server details are for development builds only. */}
      {__DEV__ && (
        <>
          <Button label={t("settings.checkConnection")} icon="lan-connect" onPress={backend.ping} />
          <Text style={styles.caption}>{backend.apiMessage}</Text>
          <Text style={styles.caption}>
            {t("settings.backend", { url: API_BASE_URL || t("settings.notConfigured") })}
          </Text>
        </>
      )}
    </>
  );
}
