import * as Speech from "expo-speech";
import { Component, useEffect, useRef, useState } from "react";
import { Platform, Pressable, SafeAreaView, ScrollView, StatusBar, Text, View } from "react-native";

import Button from "./components/Button";
import MapPanel from "./components/MapPanel";
import VoiceAssistant from "./components/VoiceAssistant";
import useApi from "./hooks/useApi";
import useLocation from "./hooks/useLocation";
import useNavigation from "./hooks/useNavigation";
import useProfile from "./hooks/useProfile";
import useReportDraft from "./hooks/useReportDraft";
import useRoutePlanner from "./hooks/useRoutePlanner";
import { words } from "./lib/voiceLanguage";
import NavigateScreen from "./screens/NavigateScreen";
import ReportScreen from "./screens/ReportScreen";
import SettingsScreen from "./screens/SettingsScreen";
import SlopeScreen from "./screens/SlopeScreen";
import useTheme, { ThemeProvider } from "./hooks/useTheme";
import { isRTL, setLanguage, t } from "./lib/i18n";

const TABS = ["Navigate", "Report", "Slope", "Settings"];

export default function App() {
  return (
    <ThemeProvider>
      <CrashGuard>
        <NavAble />
      </CrashGuard>
    </ThemeProvider>
  );
}

// If a screen crashes, show a calm message with a way back instead of a blank screen.
class CrashGuard extends Component {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error, info) {
    console.error("NavAble crashed", error, info?.componentStack);
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    return <CrashScreen onRetry={() => this.setState({ crashed: false })} />;
  }
}

function CrashScreen({ onRetry }) {
  const { styles } = useTheme();
  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.scroll}>
        <Text style={styles.title}>{t("error.crashTitle")}</Text>
        <Text style={styles.body}>{t("error.crashBody")}</Text>
        <Button label={t("error.tryAgain")} selected onPress={onRetry} />
      </View>
    </SafeAreaView>
  );
}

function NavAble() {
  const { colors, styles } = useTheme();
  const [tab, setTab] = useState("Navigate");
  const [voiceMode, setVoiceMode] = useState(null);

  const backend = useApi();
  const location = useLocation();
  const profile = useProfile();
  const reportDraft = useReportDraft();
  const voiceWords = words(profile.language);
  // Set the app text language before any screen renders (see lib/i18n).
  setLanguage(profile.language);
  const direction = isRTL(profile.language) ? "rtl" : "ltr";

  // Latest preferences for callbacks that outlive a render (GPS, timers, requests).
  const preferences = useRef({});
  // The navigation controller, filled in below; the planner reads it lazily.
  const navRef = useRef(null);

  const planner = useRoutePlanner({
    backend,
    location,
    preferences,
    navRef,
    profileState: {
      profileReady: profile.profileReady,
      savedNeeds: profile.savedNeeds,
      onMissingProfile: () => {
        setTab("Settings");
        profile.setProfileMessage(t("settings.firstProfile"));
      },
    },
  });

  const nav = useNavigation({
    routeRef: planner.routeRef,
    preferences,
    locationRef: location.locationRef,
    setLocation: location.setLocation,
    setPermission: location.setPermission,
    isRouteBusy: planner.isBusy,
    getDestination: planner.getDestination,
    onReroute: (here) => planner.getRoute(planner.getDestination(), here),
    setApiMessage: backend.setApiMessage,
  });
  navRef.current = nav;

  preferences.current = {
    profile: profile.profile,
    capabilities: profile.capabilities,
    multipliers: profile.multipliers,
    voice: profile.voice,
    vibration: profile.vibration,
    routeChoice: planner.routeChoice,
    language: profile.language,
  };

  useEffect(() => {
    backend.ping();
    backend.refresh();
  }, []);

  // Locate the traveler once the saved profile has loaded.
  useEffect(() => {
    if (profile.profileReady) location.acquireLocation().catch(() => {});
  }, [profile.profileReady]);

  function saveNeeds(description, preset) {
    profile.saveNeeds(backend.api, description, preset, planner.invalidateRoute);
  }

  function startVoiceTrip(trip) {
    setVoiceMode(null);
    planner.setTrip(trip.start, trip.end);
    setTab("Navigate");
    planner.requestRoute(trip);
  }

  function toggleVoice() {
    const enabled = !profile.voice;
    profile.changeVoice(enabled);
    if (enabled) Speech.speak(nav.turnText, { language: profile.language });
    else Speech.stop();
  }

  const screens = {
    Navigate: (
      <NavigateScreen
        backend={backend}
        profile={profile}
        planner={planner}
        nav={nav}
        location={location}
        voiceWords={voiceWords}
        onVoice={() => setVoiceMode("trip")}
        onEditProfile={() => setTab("Settings")}
      />
    ),
    Report: (
      <ReportScreen
        backend={backend}
        location={location}
        draft={reportDraft}
        onReportsChanged={planner.refreshRoute}
      />
    ),
    Slope: (
      <SlopeScreen backend={backend} location={location} onReportsChanged={planner.refreshRoute} />
    ),
    Settings: (
      <SettingsScreen
        backend={backend}
        profile={profile}
        voiceWords={voiceWords}
        onDictate={() => setVoiceMode("profile")}
        onSaveNeeds={saveNeeds}
      />
    ),
  };

  return (
    <View style={[styles.page, { direction }]}>
      <StatusBar barStyle={colors.statusBar} backgroundColor={colors.bg} />
      {voiceMode && (
        <VoiceAssistant
          mode={voiceMode}
          language={profile.language}
          api={backend.api}
          onClose={() => setVoiceMode(null)}
          onTrip={startVoiceTrip}
          onProfile={(text) => {
            profile.setMobilityNeeds(text.slice(0, 500));
            profile.setProfileMessage(t("settings.reviewDictation"));
            setVoiceMode(null);
            setTab("Settings");
          }}
        />
      )}
      <MapPanel
        route={planner.route}
        language={profile.language}
        routeChoice={planner.routeChoice}
        destination={planner.destination}
        location={location.location}
        showsUserLocation={location.permission}
        loading={planner.loading}
        routeElapsed={planner.routeElapsed}
        voice={profile.voice}
        repeatLabel={voiceWords.repeat}
        nav={nav}
        onToggleVoice={toggleVoice}
        onCancelRoute={planner.cancelRoute}
      />
      {/* Keeps the screen below the status bar and notch; the tab bar stays at the bottom. */}
      <SafeAreaView
        style={{ flex: 1, paddingTop: Platform.OS === "android" ? StatusBar.currentHeight : 0 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {screens[tab]}
        </ScrollView>
      </SafeAreaView>
      <View style={styles.tabs}>
        {TABS.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityLabel={t("tab.a11y", { name: t(`tab.${name}`) })}
            accessibilityState={{ selected: tab === name }}
            onPress={() => setTab(name)}
            style={styles.tab}
          >
            <Text style={[styles.tabText, tab === name && styles.tabActive]}>
              {t(`tab.${name}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
