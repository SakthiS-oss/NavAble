import * as Location from "expo-location";
import * as Speech from "expo-speech";
import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";

import { BACKWARD_TOLERANCE_M, followCamera, MAX_FIX_ACCURACY_M, STALE_FIX_MS } from "../constants";
import { guidance, hazardWarning } from "../lib/guidance";
import shouldReroute from "../lib/reroute.cjs";
import { issueMessage, routeReports, routeWithChoice } from "../lib/routes";
import { localizedHazard } from "../lib/voiceLanguage";
import {
  directionText,
  ensureLocationAccess,
  reportNotice,
  speakDirection,
  vibrateTurn,
  vibrateWarning,
} from "./navigationHelpers";
import { t } from "../lib/i18n";
import { userMessage } from "../lib/errors";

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
  const [turnText, setTurnText] = useState(() => t("guide.follow"));
  const [thenText, setThenText] = useState("");
  const [trackingMessage, setTrackingMessage] = useState("");
  const [mapOpen, setMapOpen] = useState(false);

  const fullMapRef = useRef(null);
  const watch = useRef(null);
  // Incremented whenever navigation starts or stops so stale GPS callbacks are ignored.
  const session = useRef(0);
  const stepIndexRef = useRef(0);
  const spokenKey = useRef("");
  // The current direction: English text plus the same instruction as data.
  const rawDirection = useRef({ text: "", direction: null });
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
  const localized = (text, direction = null) => directionText(text, direction, language());

  const say = (text, warning = null, direction = null) =>
    speakDirection(text, language(), warning, direction);

  async function repeatDirection() {
    await Speech.stop();
    const { text, direction } = rawDirection.current;
    if (text) say(text, null, direction);
    else say(turnText);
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
      Speech.speak(
        isOnRoute ? t("guide.caution", { message }) : t("guide.avoidsReport", { message }),
        { language: language() },
      );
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
    rawDirection.current = {
      text: preview?.text || t("guide.waitingGps"),
      direction: preview?.direction || null,
    };
    setTurnText(localized(rawDirection.current.text, rawDirection.current.direction));
    setThenText(localized(preview?.thenText || "", preview?.thenDirection));
    setTrackingMessage(t("guide.preview"));

    const { onRoute, avoided } = routeReports(initialRoute, null);
    [...onRoute, ...avoided].forEach((h) => h.id && announcedReports.current.add(h.id));
    const notice = reportNotice(onRoute, avoided);

    if (preferences.current.voice) {
      Speech.stop();
      Speech.speak(t("guide.fromStart"), { language: language() });
      Speech.speak(localized(rawDirection.current.text, rawDirection.current.direction), {
        language: language(),
      });
      if (notice) Speech.speak(notice, { language: language() });
    }
    if (notice && preferences.current.vibration) vibrateWarning();
  }

  function handleOffRoute(here) {
    tracking.current.offRoute++;
    setTrackingMessage(t("guide.checking"));
    if (tracking.current.offRoute < 2) return;
    setTurnText(t("guide.offRouteTitle"));
    setTrackingMessage(t("guide.awayFromRoute"));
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
      Speech.speak(t("guide.offRouteSpoken"), { language: language() });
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
        setTrackingMessage(t("guide.betterFix"));
        return;
      }
      setGpsLocked(true);

      const activeRoute = routeWithChoice(
        routeRef.current || initialRoute,
        preferences.current.routeChoice,
      );
      const next = guidance(activeRoute, here, stepIndexRef.current);
      if (!next) {
        setTrackingMessage(t("guide.noInstructions"));
        return;
      }
      if (next.offRoute) {
        handleOffRoute(here);
        return;
      }

      tracking.current.offRoute = 0;
      const movingBack = next.progress < tracking.current.progress - BACKWARD_TOLERANCE_M;
      setTrackingMessage(movingBack ? t("guide.movingAway") : t("guide.following"));
      tracking.current.progress = Math.max(tracking.current.progress, next.progress);
      stepIndexRef.current = next.index;
      setStepIndex(next.index);
      rawDirection.current = { text: next.text, direction: next.direction };
      setTurnText(localized(next.text, next.direction));
      setThenText(localized(next.thenText, next.thenDirection));
      fullMapRef.current?.animateCamera(followCamera(here), { duration: 600 });

      const warning = hazardWarning(activeRoute, here, hazardAnnouncements.current);
      if (warning) setTrackingMessage(localizedHazard(warning, language()));
      const newTurn = spokenKey.current !== next.announcementKey;
      if (!newTurn && !warning) return;
      spokenKey.current = next.announcementKey;
      if (preferences.current.voice) {
        if (warning) hazardAnnouncements.current.add(warning.key);
        say(next.text, warning, next.direction);
      }
      if (preferences.current.vibration) vibrateTurn();
    };
  }

  async function startNavigation() {
    if (starting || navigating) return;
    const initialRoute = routeWithChoice(routeRef.current, preferences.current.routeChoice);
    if (!initialRoute?.steps?.length || initialRoute.profile_route?.blocked) {
      Alert.alert(t("guide.notReadyTitle"), t("guide.notReadyBody"));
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
      setApiMessage(t("guide.waitingGpsLocation"));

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
      setApiMessage(t("guide.started"));
    } catch (error) {
      if (mySession !== session.current) return;
      watch.current?.remove();
      watch.current = null;
      setNavigating(false);
      setGpsLocked(false);
      Alert.alert(t("guide.couldNotStart"), userMessage(error, "guide.checkPermission", t));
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
