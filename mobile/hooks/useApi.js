import { useCallback, useRef, useState } from "react";

import { API_BASE_URL } from "../config";
import { requestJson } from "../lib/api";

// Backend connection state plus the shared places and hazard lists.
export default function useApi() {
  const [online, setOnline] = useState(false);
  const [apiMessage, setApiMessage] = useState("");
  const [photoAiAvailable, setPhotoAiAvailable] = useState(false);
  const [places, setPlaces] = useState([]);
  const [placesError, setPlacesError] = useState("");
  const [hazards, setHazardList] = useState([]);
  // JSON of the last hazard list we acted on, used to notice changes while polling.
  const hazardSnapshot = useRef("");

  const api = useCallback(
    (path, options = {}, timeoutMs = null) => requestJson(API_BASE_URL, path, options, timeoutMs),
    [],
  );

  // Show a hazard list and record it as seen. Use showHazards to only display it.
  const setHazards = useCallback((items) => {
    setHazardList(items);
    hazardSnapshot.current = JSON.stringify(items);
  }, []);

  const ping = useCallback(async () => {
    try {
      const health = await api("/health");
      setPhotoAiAvailable(!!health.photo_ai_available);
      setOnline(true);
      setApiMessage("Connected to NavAble backend");
    } catch {
      setOnline(false);
      setApiMessage("Backend offline. Check the API address and Wi-Fi.");
    }
  }, [api]);

  const refresh = useCallback(async () => {
    const [placesResult, hazardsResult] = await Promise.allSettled([
      api("/places/campus"),
      api("/hazards"),
    ]);
    if (placesResult.status === "fulfilled" && Array.isArray(placesResult.value)) {
      setPlaces(placesResult.value);
      setPlacesError(
        placesResult.value.length ? "" : "No campus destinations were returned by the backend.",
      );
    } else {
      const reason = placesResult.reason?.message || "unexpected response";
      setPlacesError(`Could not load campus destinations: ${reason}`);
    }
    if (hazardsResult.status === "fulfilled" && Array.isArray(hazardsResult.value)) {
      setHazards(hazardsResult.value);
    } else {
      setOnline(false);
    }
  }, [api, setHazards]);

  return {
    api,
    online,
    setOnline,
    apiMessage,
    setApiMessage,
    photoAiAvailable,
    places,
    placesError,
    hazards,
    setHazards,
    showHazards: setHazardList,
    hazardSnapshot,
    ping,
    refresh,
  };
}
