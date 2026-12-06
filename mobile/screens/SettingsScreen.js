import * as Speech from "expo-speech";
import { Switch, Text, TextInput, View } from "react-native";

import Button from "../components/Button";
import { API_BASE_URL } from "../config";
import { PROFILE_LABELS, PROFILE_PRESETS, UPCOMING_PRESETS } from "../constants";
import { LANGUAGES } from "../lib/voiceLanguage";
import useTheme, { APPEARANCES } from "../hooks/useTheme";

const APPEARANCE_LABELS = { light: "Light", dark: "Dark", system: "Match phone" };
const APPEARANCE_ICONS = {
  light: "white-balance-sunny",
  dark: "weather-night",
  system: "theme-light-dark",
};

function AppearancePicker() {
  const { appearance, setAppearance, styles } = useTheme();
  return (
    <>
      <Text style={styles.label}>Appearance</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {APPEARANCES.map((option) => (
          <Button
            key={option}
            role="radio"
            label={APPEARANCE_LABELS[option]}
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
      <Text style={styles.title}>Your profile</Text>

      <Text style={styles.label}>Voice language / Idioma / भाषा</Text>
      <View style={styles.grid}>
        {LANGUAGES.map(([code, label]) => (
          <Button
            key={code}
            label={label}
            selected={profile.language === code}
            onPress={() =>
              profile.chooseLanguage(code).catch((error) => profile.setVoiceNotice(error.message))
            }
          />
        ))}
      </View>
      {!!profile.voiceNotice && <Text style={styles.offline}>{profile.voiceNotice}</Text>}
      <Button
        label="Test voice"
        icon="volume-high"
        onPress={() => {
          Speech.stop();
          Speech.speak(voiceWords.start, { language: profile.language });
        }}
      />

      <Text style={styles.body}>
        Tell us about your condition and what makes a path difficult for you. Save it once, and edit
        it here anytime.
      </Text>
      <Text style={styles.label}>Quick presets · tap to save</Text>
      <View style={styles.grid}>
        {PROFILE_PRESETS.map((preset) => (
          <Button
            key={preset.profile}
            label={PROFILE_LABELS[preset.profile]}
            icon="wheelchair-accessibility"
            disabled={busy}
            onPress={() => onSaveNeeds(preset.description, preset.profile)}
            style={styles.gridButton}
          />
        ))}
        <Text style={styles.caption}>More presets</Text>
        {UPCOMING_PRESETS.map((label) => (
          <Button key={label} label={label} disabled style={styles.gridButton} />
        ))}
      </View>

      <Button label={voiceWords.dictate} icon="microphone" onPress={onDictate} />
      <TextInput
        accessibilityLabel="Your condition and mobility needs"
        placeholder="For example: I use crutches. Stairs are okay, but I cannot walk downhill and need to avoid rough paths."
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
        label={profile.saving ? "Saving…" : "Save profile"}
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
          Routes use your last saved profile ({PROFILE_LABELS[profile.profile]}). Unsaved edits do
          not change it.
        </Text>
      )}
      {profile.interpretation && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>How we understand your needs</Text>
          <Text style={styles.body}>
            {profile.interpretation.summary || profile.interpretation.explanation}
          </Text>
          {profile.interpretation.notes?.map((note) => (
            <Text key={note} style={styles.body}>
              {note}
            </Text>
          ))}
          <Text style={styles.caption}>
            If this misses a need, edit the description above. A condition name alone may not tell
            us which paths work for you.
          </Text>
        </View>
      )}

      <AppearancePicker />
      <ToggleRow label="Spoken directions" value={profile.voice} onChange={profile.changeVoice} />
      <ToggleRow
        label="Vibration cues"
        value={profile.vibration}
        onChange={profile.changeVibration}
      />

      <Button label="Check connection" icon="lan-connect" onPress={backend.ping} />
      <Text style={styles.caption}>{backend.apiMessage}</Text>
      <Text style={styles.caption}>Backend: {API_BASE_URL || "not configured"}</Text>
    </>
  );
}
