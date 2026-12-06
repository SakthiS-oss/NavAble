import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import { Alert } from "react-native";

import { issueMessage } from "../lib/routes";
import { directionSentence, localizedDirection, localizedHazard } from "../lib/voiceLanguage";
import { t } from "../lib/i18n";

// Instructions that start like this were not translated and should be read in English.
const ENGLISH_PHRASE = /^(Turn|Bear|Sharp|Slight|Continue|You have|Caution)/;

export function vibrateWarning() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
}

export function vibrateTurn() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

// A direction in the traveler's language. English uses the English text exactly as
// before; other languages build the sentence from the step data, falling back to the
// English text handling only when that data is missing.
export function directionText(text, direction, language) {
  return directionSentence(direction, language) ?? localizedDirection(text, language);
}

// Speak a direction in the traveler's language, followed by a hazard warning if any.
export async function speakDirection(text, language, warning = null, direction = null) {
  const built = directionSentence(direction, language);
  const translated = built ?? localizedDirection(text, language);
  await Speech.stop();
  const untranslated = built == null && translated === text && ENGLISH_PHRASE.test(text);
  const hazard = warning ? ` ${localizedHazard(warning, language)}` : "";
  Speech.speak(translated + hazard, { language: untranslated ? "en-US" : language });
}

// A short spoken notice about the first report on, or avoided by, a route.
export function reportNotice(onRoute, avoided) {
  if (onRoute.length) return t("guide.caution", { message: issueMessage(onRoute[0]) });
  if (avoided.length) return t("guide.avoidsReport", { message: issueMessage(avoided[0]) });
  return "";
}

// Make sure location permission and services are on, explaining to the user if not.
export async function ensureLocationAccess(setPermission) {
  let permission = await Location.getForegroundPermissionsAsync();
  if (permission.status !== "granted") {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  if (permission.status !== "granted") {
    setPermission(false);
    Alert.alert(t("guide.permissionTitle"), t("guide.permissionBody"));
    return false;
  }
  setPermission(true);
  if (!(await Location.hasServicesEnabledAsync())) {
    Alert.alert(t("guide.servicesOffTitle"), t("guide.servicesOffBody"));
    return false;
  }
  return true;
}
