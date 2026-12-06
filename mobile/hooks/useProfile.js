import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Speech from "expo-speech";
import { useEffect, useState } from "react";

import { defaultCapabilities } from "../components/CapabilitiesEditor";
import { PROFILE_LABELS, STORAGE_KEYS } from "../constants";
import { LANGUAGES } from "../lib/voiceLanguage";

// The traveler's saved mobility profile and voice/vibration preferences.
export default function useProfile() {
  const [profile, setProfile] = useState("walking");
  const [capabilities, setCapabilities] = useState(defaultCapabilities("walking"));
  const [multipliers, setMultipliers] = useState(null);
  const [interpretation, setInterpretation] = useState(null);
  const [mobilityNeeds, setMobilityNeeds] = useState("");
  const [savedNeeds, setSavedNeeds] = useState("");
  const [profileReady, setProfileReady] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [voice, setVoice] = useState(true);
  const [vibration, setVibration] = useState(true);
  const [language, setLanguage] = useState("en-US");
  const [voiceNotice, setVoiceNotice] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = Object.fromEntries(
          await AsyncStorage.multiGet([
            STORAGE_KEYS.profile,
            STORAGE_KEYS.voice,
            STORAGE_KEYS.vibration,
            STORAGE_KEYS.language,
          ]),
        );
        if (!active) return;
        applyStoredProfile(saved[STORAGE_KEYS.profile]);
        if (saved[STORAGE_KEYS.voice]) setVoice(saved[STORAGE_KEYS.voice] === "true");
        if (saved[STORAGE_KEYS.vibration]) setVibration(saved[STORAGE_KEYS.vibration] === "true");
        const storedLanguage = saved[STORAGE_KEYS.language];
        if (LANGUAGES.some(([code]) => code === storedLanguage)) setLanguage(storedLanguage);
      } catch {
        if (active) {
          setProfileMessage("Could not load your saved profile. Please save your needs again.");
        }
      } finally {
        if (active) setProfileReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  function applyStoredProfile(json) {
    if (!json) return;
    const stored = JSON.parse(json);
    const complete =
      typeof stored.description === "string" && stored.capabilities && stored.multipliers;
    if (!complete) return;
    setMobilityNeeds(stored.description);
    setSavedNeeds(stored.description);
    setCapabilities(stored.capabilities);
    setMultipliers(stored.multipliers);
    if (stored.profile in PROFILE_LABELS) setProfile(stored.profile);
    setInterpretation(stored);
  }

  // Ask the backend to turn a description into route constraints, then save them.
  async function saveNeeds(api, descriptionOverride, preset = profile, onSaved) {
    const description = (descriptionOverride ?? mobilityNeeds).trim();
    if (!description || saving) return;
    setSaving(true);
    setProfileMessage("");
    setMobilityNeeds(description);
    try {
      const draft = await api("/capabilities/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description, profile: preset }),
      });
      const stored = { ...draft, description, profile: preset };
      await AsyncStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(stored));
      setProfile(preset);
      setSavedNeeds(description);
      setMultipliers(draft.multipliers);
      setCapabilities(draft.capabilities);
      setInterpretation(stored);
      setProfileMessage("Profile saved on this phone. It will be used for your routes.");
      onSaved?.();
    } catch (error) {
      setProfileMessage(`Could not save profile: ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  async function chooseLanguage(code) {
    Speech.stop();
    setLanguage(code);
    await AsyncStorage.setItem(STORAGE_KEYS.language, code);
    const voices = await Speech.getAvailableVoicesAsync();
    const prefix = code.split("-")[0];
    const installed = voices.some((v) => v.language?.toLowerCase().startsWith(prefix));
    setVoiceNotice(
      installed
        ? ""
        : "A spoken voice for this language is not installed. Add it in your phone’s speech settings.",
    );
  }

  function changeVoice(enabled) {
    setVoice(enabled);
    AsyncStorage.setItem(STORAGE_KEYS.voice, String(enabled)).catch(() => {});
  }

  function changeVibration(enabled) {
    setVibration(enabled);
    AsyncStorage.setItem(STORAGE_KEYS.vibration, String(enabled)).catch(() => {});
  }

  return {
    profile,
    capabilities,
    multipliers,
    interpretation,
    mobilityNeeds,
    setMobilityNeeds,
    savedNeeds,
    profileReady,
    profileMessage,
    setProfileMessage,
    saving,
    saveNeeds,
    voice,
    changeVoice,
    vibration,
    changeVibration,
    language,
    chooseLanguage,
    voiceNotice,
    setVoiceNotice,
  };
}
