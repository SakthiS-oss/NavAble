import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import { Alert } from "react-native";

import { issueMessage } from "../lib/routes";
import { localizedDirection, localizedHazard } from "../lib/voiceLanguage";

// Instructions that start like this were not translated and should be read in English.
const ENGLISH_PHRASE = /^(Turn|Bear|Sharp|Slight|Continue|You have|Caution)/;

export function vibrateWarning() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
}

export function vibrateTurn() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

// Speak a direction in the traveler's language, followed by a hazard warning if any.
export async function speakDirection(text, language, warning = null) {
  const translated = localizedDirection(text, language);
  await Speech.stop();
  const untranslated = translated === text && ENGLISH_PHRASE.test(text);
  const hazard = warning ? ` ${localizedHazard(warning, language)}` : "";
  Speech.speak(translated + hazard, { language: untranslated ? "en-US" : language });
}

// A short spoken notice about the first report on, or avoided by, a route.
export function reportNotice(onRoute, avoided) {
  if (onRoute.length) return `Caution. ${issueMessage(onRoute[0])}`;
  if (avoided.length) return `This route avoids a report: ${issueMessage(avoided[0])}`;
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
    Alert.alert(
      "Location permission needed",
      "Allow NavAble to use your location while the app is open to start step-by-step navigation.",
    );
    return false;
  }
  setPermission(true);
  if (!(await Location.hasServicesEnabledAsync())) {
    Alert.alert(
      "Location services are off",
      "Turn on Location Services, then try starting navigation again.",
    );
    return false;
  }
  return true;
}
