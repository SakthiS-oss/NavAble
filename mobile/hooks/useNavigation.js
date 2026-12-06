import * as Location from "expo-location";
import * as Speech from "expo-speech";
import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";

import {
  BACKWARD_TOLERANCE_M,
  FOLLOWING_MESSAGE,
  followCamera,
  MAX_FIX_ACCURACY_M,
  STALE_FIX_MS,
} from "../constants";
import { guidance, hazardWarning } from "../lib/guidance";
import shouldReroute from "../lib/reroute.cjs";
import { issueMessage, routeReports, routeWithChoice } from "../lib/routes";
import { localizedDirection, localizedHazard } from "../lib/voiceLanguage";
import {
  ensureLocationAccess,
  reportNotice,
  speakDirection,
  vibrateTurn,
  vibrateWarning,
} from "./navigationHelpers";

// Step-by-step navigation along the selected route: GPS tracking, spoken directions,
// hazard warnings, vibration cues and rerouting when the traveler leaves the route.
export default function useNavigation({
  routeRef,
  preferences,
  locationRef,
  setLocation,
  setPermission,
  isRouteBusy,
  getDestination,
  onReroute,
  setApiMessage,
}) {
  const [navigating, setNavigating] = useState(false);
  const [starting, setStarting] = useState(false);
  const [gpsLocked, setGpsLocked] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [turnText, setTurnText] = useState("Follow your route");
  const [thenText, setThenText] = useState("");
  const [trackingMessage, setTrackingMessage] = useState("");
  const [mapOpen, setMapOpen] = useState(false);

  const fullMapRef = useRef(null);
  const watch = useRef(null);
  // Incremented whenever navigation starts or stops so stale GPS callbacks are ignored.
  const session = useRef(0);
  const stepIndexRef = useRef(0);
  const spokenKey = useRef("");
  const rawDirection = useRef("");
  const tracking = useRef({ offRoute: 0, progress: 0, lastReroute: 0 });
  const hazardAnnouncements = useRef(new Set());
  const announcedReports = useRef(new Set());

  useEffect(
    () => () => {
      Speech.stop();
      session.current++;
      watch.current?.remove();
    },
    [],
  );

  const language = () => preferences.current.language || "en-US";
  const localized = (text) => localizedDirection(text, language());

  const say = (text, warning = null) => speakDirection(text, language(), warning);

  async function repeatDirection() {
    await Speech.stop();
    say(rawDirection.current || turnText);
  }

  // Called whenever a new route arrives: guidance restarts at the first step.
  function resetProgress() {
    hazardAnnouncements.current = new Set();
    stepIndexRef.current = 1;
    setStepIndex(1);
    spokenKey.current = "";
    tracking.current.progress = 0;
  }

  // While navigating, announce the first community report the new route introduces.
  function announceNewReports(data, choice) {
    const { onRoute, avoided } = routeReports(data, choice);
    const relevant = [
      ...onRoute.map((hazard) => ({ hazard, onRoute: true })),
      ...avoided.map((hazard) => ({ hazard, onRoute: false })),
    ];
    const fresh = relevant.filter(
      ({ hazard }) => hazard.id && !announcedReports.current.has(hazard.id),
    );
    fresh.forEach(({ hazard }) => announcedReports.current.add(hazard.id));
    if (!fresh.length) return;
    const { hazard, onRoute: isOnRoute } = fresh[0];
    const message = issueMessage(hazard);
    if (preferences.current.voice) {
      Speech.stop();
      Speech.speak(isOnRoute ? `Caution. ${message}` : `The route avoids a report: ${message}`, {
        language: "en-US",
      });
    }
    if (preferences.current.vibration) vibrateWarning();
  }

  function endNavigation(keepMapOpen = false) {
    session.current++;
    setStarting(false);
    if (!keepMapOpen) setMapOpen(false);
    watch.current?.remove();
    watch.current = null;
    setNavigating(false);
    setGpsLocked(false);
    Speech.stop();
  }

  // Speak the first instruction from the route start, plus any report on the route.
  function previewFromStart(initialRoute) {
    const [lat, lon] = initialRoute.profile_route.points[0];
    fullMapRef.current?.animateCamera(followCamera({ latitude: lat, longitude: lon }), {
      duration: 600,
    });
    const preview = guidance(initialRoute, { latitude: lat, longitude: lon }, 1);
    rawDirection.current = preview?.text || "Waiting for GPS…";
    setTurnText(localized(rawDirection.current));
    setThenText(localized(preview?.thenText || ""));
    setTrackingMessage(
      "Route-start preview. Waiting for an accurate GPS fix to follow your position.",
    );

    const { onRoute, avoided } = routeReports(initialRoute, null);
    [...onRoute, ...avoided].forEach((h) => h.id && announcedReports.current.add(h.id));
    const notice = reportNotice(onRoute, avoided);

    if (preferences.current.voice) {
      Speech.stop();
      Speech.speak("From the route start.", { language: "en-US" });
      Speech.speak(localized(rawDirection.current), { language: language() });
      if (notice) Speech.speak(notice, { language: "en-US" });
    }
    if (notice && preferences.current.vibration) vibrateWarning();
  }

  function handleOffRoute(here) {
    tracking.current.offRoute++;
    setTrackingMessage("Checking your position against the route…");
    if (tracking.current.offRoute < 2) return;
    setTurnText("Off route. Updating directions…");
    setTrackingMessage("You are away from the mapped route.");
    const now = Date.now();
    const reroute = shouldReroute(
      tracking.current.offRoute,
      tracking.current.lastReroute,
      now,
      isRouteBusy(),
      !!getDestination(),
    );
    if (!reroute) return;
    tracking.current.lastReroute = now;
    if (preferences.current.voice) {
      Speech.stop();
      Speech.speak("You are off route. Updating directions.", { language: "en-US" });
    }
    onReroute(here);
  }

  function makeGuidanceUpdater(mySession, initialRoute) {
    return (position) => {
      if (mySession !== session.current) return;
      const here = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        timestamp: position.timestamp,
      };
      if (!Number.isFinite(here.latitude) || !Number.isFinite(here.longitude)) return;
      setLocation(here);

      const stale =
        Number.isFinite(position.timestamp) && Date.now() - position.timestamp > STALE_FIX_MS;
      if (stale || !Number.isFinite(here.accuracy) || here.accuracy > MAX_FIX_ACCURACY_M) {
        setGpsLocked(false);
        setTrackingMessage("Waiting for a more accurate GPS fix. Turn guidance is paused.");
        return;
      }
      setGpsLocked(true);

      const activeRoute = routeWithChoice(
        routeRef.current || initialRoute,
        preferences.current.routeChoice,
      );
      const next = guidance(activeRoute, here, stepIndexRef.current);
      if (!next) {
        setTrackingMessage("This route has no turn instructions. Please find a new route.");
        return;
      }
      if (next.offRoute) {
        handleOffRoute(here);
        return;
      }

      tracking.current.offRoute = 0;
      const movingBack = next.progress < tracking.current.progress - BACKWARD_TOLERANCE_M;
      setTrackingMessage(
        movingBack
          ? "You appear to be moving away from the next turn. Check your direction."
          : FOLLOWING_MESSAGE,
      );
      tracking.current.progress = Math.max(tracking.current.progress, next.progress);
      stepIndexRef.current = next.index;
      setStepIndex(next.index);
      rawDirection.current = next.text;
      setTurnText(localized(next.text));
      setThenText(localized(next.thenText));
      fullMapRef.current?.animateCamera(followCamera(here), { duration: 600 });

      const warning = hazardWarning(activeRoute, here, hazardAnnouncements.current);
      if (warning) setTrackingMessage(localizedHazard(warning, language()));
      const newTurn = spokenKey.current !== next.announcementKey;
      if (!newTurn && !warning) return;
      spokenKey.current = next.announcementKey;
      if (preferences.current.voice) {
        if (warning) hazardAnnouncements.current.add(warning.key);
        say(next.text, warning);
      }
      if (preferences.current.vibration) vibrateTurn();
    };
  }

  async function startNavigation() {
    if (starting || navigating) return;
    const initialRoute = routeWithChoice(routeRef.current, preferences.current.routeChoice);
    if (!initialRoute?.steps?.length || initialRoute.profile_route?.blocked) {
      Alert.alert(
        "Route not ready",
        "Choose a destination and wait for an accessible route before starting navigation.",
      );
      return;
    }
    setStarting(true);
    const mySession = ++session.current;
    try {
      if (!(await ensureLocationAccess(setPermission))) return;
      if (mySession !== session.current) return;

      resetProgress();
      setGpsLocked(false);
      tracking.current = { offRoute: 0, progress: 0, lastReroute: 0 };
      previewFromStart(initialRoute);
      setMapOpen(true);
      setNavigating(true);
      setApiMessage("Waiting for GPS location…");

      const update = makeGuidanceUpdater(mySession, initialRoute);
      const seed = locationRef.current;
      if (seed && Number.isFinite(seed.timestamp) && Date.now() - seed.timestamp < STALE_FIX_MS) {
        update({ coords: seed, timestamp: seed.timestamp });
      }
      const subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 1, timeInterval: 1000 },
        update,
      );
      if (mySession !== session.current) {
        subscription.remove();
        return;
      }
      watch.current = subscription;
      setApiMessage("Navigation started. Waiting for GPS updates if needed.");
    } catch (error) {
      if (mySession !== session.current) return;
      watch.current?.remove();
      watch.current = null;
      setNavigating(false);
      setGpsLocked(false);
      Alert.alert(
        "Could not start navigation",
        error.message || "Check location permission and try again.",
      );
    } finally {
      setStarting(false);
    }
  }

  return {
    navigating,
    starting,
    gpsLocked,
    stepIndex,
    turnText,
    thenText,
    trackingMessage,
    mapOpen,
    setMapOpen,
    fullMapRef,
    startNavigation,
    endNavigation,
    repeatDirection,
    resetProgress,
    announceNewReports,
  };
}
