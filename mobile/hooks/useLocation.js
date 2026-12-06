import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";

import { getCurrentFix } from "../lib/location";
import { t } from "../lib/i18n";
import { friendlyError, userMessage } from "../lib/errors";

function toFix(position) {
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy,
    timestamp: position.timestamp,
  };
}

// The phone's current position, requested on demand.
export default function useLocation() {
  const [location, setLocationState] = useState(null);
  const [permission, setPermission] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  // Mirrors `location` for callbacks that outlive a render (GPS watchers, timers).
  const locationRef = useRef(null);
  const pending = useRef(null);
  const abort = useRef(null);

  useEffect(() => () => abort.current?.abort(), []);

  function setLocation(next) {
    locationRef.current = next;
    setLocationState(next);
  }

  // Resolve with a fresh fix. Concurrent callers share one request. A quiet request
  // (a background refresh) leaves the "Getting location" state and errors alone.
  function acquireLocation({ quiet = false } = {}) {
    if (pending.current) return pending.current;
    if (!quiet) {
      setLocating(true);
      setLocationError("");
    }
    abort.current = new AbortController();
    pending.current = (async () => {
      const result = await Location.requestForegroundPermissionsAsync();
      setPermission(result.status === "granted");
      if (result.status !== "granted") {
        throw friendlyError(t("location.allow"));
      }
      const here = toFix(await getCurrentFix(Location, null, abort.current.signal));
      setLocation(here);
      return here;
    })()
      .catch((error) => {
        if (!quiet) setLocationError(userMessage(error, "error.locationFailed", t));
        throw error;
      })
      .finally(() => {
        pending.current = null;
        setLocating(false);
      });
    return pending.current;
  }

  return {
    location,
    setLocation,
    locationRef,
    toFix,
    permission,
    setPermission,
    locating,
    locationError,
    acquireLocation,
    cancelLocation: () => abort.current?.abort(),
  };
}
