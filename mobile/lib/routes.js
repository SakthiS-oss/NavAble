// Helpers for reading route responses from the backend.

// Convert backend [lat, lon] pairs into react-native-maps coordinates.
export function toLatLng(points = []) {
  return points.map(([latitude, longitude]) => ({ latitude, longitude }));
}

export function placeToLatLng(place) {
  return place ? { latitude: place.lat, longitude: place.lon } : null;
}

// Return the response with the route the traveler picked placed in `profile_route`.
// choice is "mobility", "avoid", or "alternative:<index>".
export function routeWithChoice(data, choice) {
  if (choice?.startsWith("alternative:")) {
    const option = data?.alternatives?.[Number(choice.split(":")[1])];
    if (option && !option.blocked) {
      return { ...data, profile_route: option, steps: option.steps || [] };
    }
  }
  const alternate = data?.hazard_avoiding_route;
  if (choice === "avoid" && alternate && !alternate.blocked) {
    return { ...data, profile_route: alternate, steps: alternate.steps || [] };
  }
  return data;
}

// Keep a remembered choice only if the new response still offers it.
export function validChoice(data, choice) {
  if (choice?.startsWith("alternative:") && data.alternatives?.[Number(choice.split(":")[1])]) {
    return choice;
  }
  if (choice === "avoid" && data.hazard_avoiding_route && !data.hazard_avoiding_route.blocked) {
    return "avoid";
  }
  return "mobility";
}

// Reports on the chosen route, and reports on the standard route that it avoids.
export function routeReports(route, choice) {
  const active = routeWithChoice(route, choice);
  const onRoute = active?.profile_route?.hazards || [];
  const onRouteIds = new Set(onRoute.map((h) => h.id));
  const avoided = (route?.walking?.hazards || []).filter((h) => !onRouteIds.has(h.id));
  return { onRoute, avoided };
}

const ISSUE_PHRASES = {
  stairs: "a staircase",
  steep_slope: "a steep slope",
  rough_surface: "a rough surface",
  construction: "construction or a path obstruction",
  narrow_path: "a narrow path",
  no_curb_cut: "a missing curb cut",
  heavy_door: "a heavy door",
  broken_elevator: "an elevator issue",
  other: "a path issue",
};

// A spoken/written description of a report that is clear about how reliable it is.
export function issueMessage(report) {
  if (report?.implicit) {
    return `${report.description || "Mapped path feature"} (OpenStreetMap). This is mapped information, not a verified community report.`;
  }
  const subject = ISSUE_PHRASES[report?.hazard_type] || "this path";
  let message = `Possible issue with ${subject}; it might be best to avoid this route. This community report is unverified.`;
  if (Number.isFinite(report?.confidence)) {
    const percent = Math.round(report.confidence * 100);
    message += ` Confidence weight: ${percent}%; a prioritization heuristic, not a safety rating.`;
  }
  return message;
}
