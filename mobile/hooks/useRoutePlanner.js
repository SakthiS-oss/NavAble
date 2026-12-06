import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";

import { HAZARD_POLL_MS } from "../constants";
import { recentFix } from "../lib/location";
import { placeToLatLng, routeWithChoice, toLatLng, validChoice } from "../lib/routes";
import { t } from "../lib/i18n";
import { userMessage } from "../lib/errors";

const FIT_PADDING = { top: 40, right: 35, bottom: 40, left: 35 };

// Choosing a start and destination, requesting routes from the backend, and keeping the
// route current when community reports change.
export default function useRoutePlanner({ backend, location, preferences, navRef, profileState }) {
  const { api, setOnline, setApiMessage, setHazards, showHazards, hazardSnapshot } = backend;

  const [destination, setDestination] = useState(null);
  const [originPlace, setOriginPlace] = useState(null);
  const [route, setRouteState] = useState(null);
  const [routeChoice, setRouteChoice] = useState("mobility");
  const [loading, setLoading] = useState(false);
  const [routeError, setRouteError] = useState("");
  const [routeElapsed, setRouteElapsed] = useState(0);

  const mapRef = useRef(null);
  const routeRef = useRef(null);
  const busy = useRef(false);
  const abort = useRef(null);
  // Responses for an older generation are ignored (the trip changed meanwhile).
  const generation = useRef(0);
  const destinationRef = useRef(null);
  const originRef = useRef(null);
  const getRouteRef = useRef(null);
  destinationRef.current = destination;
  originRef.current = originPlace;

  function setRoute(data) {
    routeRef.current = data;
    setRouteState(data);
  }

  const navigating = () => !!navRef.current?.navigating;

  // Count seconds while a route request is running.
  useEffect(() => {
    if (!loading) return undefined;
    const started = Date.now();
    setRouteElapsed(0);
    const timer = setInterval(
      () => setRouteElapsed(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [loading]);

  useEffect(() => () => abort.current?.abort(), []);

  function invalidateRoute() {
    generation.current++;
    setRoute(null);
    setRouteChoice("mobility");
    setRouteError("");
    if (navigating()) navRef.current.endNavigation();
  }

  // Where a refreshed route should start: the traveler while navigating, otherwise the
  // chosen start place or the last known position.
  function refreshOrigin() {
    if (navigating()) return location.locationRef.current;
    return placeToLatLng(originRef.current) || location.locationRef.current;
  }

  async function getRoute(dest, from) {
    if (!dest || !from || busy.current) return;
    busy.current = true;
    abort.current = new AbortController();
    const myGeneration = ++generation.current;
    setRouteElapsed(0);
    setLoading(true);
    setRouteError("");
    setApiMessage(t("plan.requesting"));
    try {
      const prefs = preferences.current;
      const data = await api("/route/personalized", {
        method: "POST",
        signal: abort.current.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start: `${from.latitude},${from.longitude}`,
          end: `${dest.lat},${dest.lon}`,
          compact: true,
          max_alternatives: navigating() ? 1 : 3,
          profile: prefs.profile,
          capabilities: prefs.capabilities,
          multipliers: prefs.multipliers,
        }),
      });
      if (myGeneration !== generation.current) return;

      const choice = validChoice(data, prefs.routeChoice);
      if (choice !== prefs.routeChoice) setRouteChoice(choice);
      const selected = routeWithChoice(data, choice);
      if (navigating()) {
        if (selected.profile_route.blocked) {
          navRef.current.endNavigation(true);
          Alert.alert(t("plan.noMatchTitle"), t("plan.noMatchBody"));
        } else {
          navRef.current.announceNewReports(data, choice);
        }
      }

      setRoute(data);
      navRef.current?.resetProgress();
      setRouteError("");
      setApiMessage("");
      setHazards(data.hazards || []);
      setOnline(true);
      const points = selected.profile_route?.points || [];
      if (points.length > 1) {
        mapRef.current?.fitToCoordinates(toLatLng(points), {
          edgePadding: FIT_PADDING,
          animated: true,
        });
      }
    } catch (error) {
      if (myGeneration === generation.current) {
        setRoute(null);
        const message = userMessage(error, "plan.failed", t);
        setRouteError(message);
        setApiMessage(message);
        if (navigating()) navRef.current.endNavigation();
      }
    } finally {
      abort.current = null;
      busy.current = false;
      setLoading(false);
    }
  }
  getRouteRef.current = getRoute;

  // Re-plan the current trip, e.g. after a report was added or removed.
  async function refreshRoute() {
    const from = refreshOrigin();
    if (destinationRef.current && from && !busy.current) {
      await getRouteRef.current(destinationRef.current, from);
    }
  }

  async function requestRoute(voiceTrip = null) {
    const target = voiceTrip?.end || destination;
    const origin = voiceTrip ? voiceTrip.start : originPlace;
    if (location.locating || busy.current || !profileState.profileReady) return;
    if (!profileState.savedNeeds) {
      profileState.onMissingProfile();
      return;
    }
    setRouteError("");
    if (!target) {
      setRouteError(t("plan.chooseDestination"));
      return;
    }
    const requestGeneration = generation.current;
    let from = placeToLatLng(origin);
    if (!from) {
      // Start from the saved position when it is recent instead of waiting for new GPS,
      // and refresh it in the background for the next request.
      from = recentFix(location.locationRef.current);
      if (from) location.acquireLocation({ quiet: true }).catch(() => {});
    }
    if (!from) {
      try {
        from = await location.acquireLocation();
      } catch (error) {
        setRouteError(userMessage(error, "error.locationFailed", t));
        return;
      }
    }
    if (requestGeneration === generation.current) await getRoute(target, from);
  }

  // Poll for report changes and re-plan the visible route when they change.
  useEffect(() => {
    let polling = false;
    let disposed = false;
    const timer = setInterval(async () => {
      if (polling) return;
      polling = true;
      try {
        const latest = await api("/hazards");
        if (disposed) return;
        const signature = JSON.stringify(latest);
        const changed = signature !== hazardSnapshot.current;
        // While a route request is in flight, leave the snapshot so the change is seen again.
        if (!busy.current) hazardSnapshot.current = signature;
        setOnline(true);
        if (!changed) return;
        showHazards(latest);
        const from = refreshOrigin();
        if (destinationRef.current && from && routeRef.current) {
          getRouteRef.current(destinationRef.current, from);
        }
      } catch {
        if (!disposed) setOnline(false);
      } finally {
        polling = false;
      }
    }, HAZARD_POLL_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, []);

  function chooseOrigin(place) {
    setOriginPlace(place);
    invalidateRoute();
  }

  function chooseDestination(place) {
    setDestination(place);
    invalidateRoute();
  }

  function chooseMyLocation() {
    setOriginPlace(null);
    invalidateRoute();
    location.acquireLocation().catch(() => {});
  }

  return {
    mapRef,
    routeRef,
    destination,
    originPlace,
    route,
    routeChoice,
    setRouteChoice,
    loading,
    routeError,
    routeElapsed,
    isBusy: () => busy.current,
    getDestination: () => destinationRef.current,
    getRoute: (dest, from) => getRouteRef.current(dest, from),
    refreshRoute,
    requestRoute,
    invalidateRoute,
    cancelRoute: () => abort.current?.abort(),
    chooseOrigin,
    chooseDestination,
    chooseMyLocation,
    setTrip: (start, end) => {
      setOriginPlace(start);
      setDestination(end);
      invalidateRoute();
    },
  };
}
