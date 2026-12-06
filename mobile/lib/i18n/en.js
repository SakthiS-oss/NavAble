// English: the reference table. Every other language must have exactly these keys and the
// same {placeholders}; tests/i18n.test.mjs checks this. Place names, street names and
// text written by the backend (route summaries, warnings) are not translated.
export default {
  // Tabs
  "tab.Navigate": "Navigate",
  "tab.Report": "Report",
  "tab.Slope": "Slope",
  "tab.Settings": "Settings",
  "tab.a11y": "{name} tab",

  // Shared
  "common.cancel": "Cancel",
  "common.saving": "Saving…",
  "common.myLocation": "My location",
  "common.minMeters": "{minutes} min · {meters} m",
  "common.severity": "{label} · severity {severity}/5",
  "common.attribution": "© OpenStreetMap contributors · USGS terrain",

  // Navigate screen
  "nav.offline": "Offline",
  "nav.title": "Navigate",
  "nav.eyebrow": "NAVABLE · UMD CAMPUS",
  "nav.subtitle": "A better path starts with what you need.",
  "nav.connectBackend": "You're offline. Connect to the internet to find routes.",
  "nav.languageHint": "{language} · Change voice language in Settings",
  "nav.start": "Start",
  "nav.destination": "Destination",
  "nav.gettingYourLocation": "Getting your location…",
  "nav.useMyLocation": "Use my location",
  "nav.cancelLocation": "Cancel location request",
  "nav.editProfileA11y": "Edit saved mobility profile",
  "nav.yourProfile": "Your profile: {needs}",
  "nav.setUpProfile": "Set up your mobility profile",
  "nav.edit": "Edit",
  "nav.addProfile": "Add profile",
  "nav.gettingLocation": "Getting location…",
  "nav.findingRoute": "Finding route… {seconds}s",
  "nav.findRoute": "Find route",
  "nav.referenceOnly":
    "Reference route only: it violates your constraints. Navigation is disabled for this path.",
  "nav.legendStandard": "Standard walking",
  "nav.legendMobility": "Your mobility route",
  "nav.legendAvoids": "Avoids reported issue",
  "nav.mapCaption": "UMD College Park · © OpenStreetMap contributors · USGS terrain",
  "nav.findingRouteA11y": "Finding route",
  "nav.waitingForRoute": "Waiting for route · {seconds}s · no time limit",
  "nav.takingLonger": ". Taking longer than expected, still waiting.",
  "nav.cancelRouteRequest": "Cancel route request",
  "nav.startMobility": "Start mobility route",
  "nav.startAvoiding": "Start issue-avoiding route",
  "nav.starting": "Starting…",
  "nav.noRouteTitle": "No route matches your saved needs",
  "nav.noRouteReference":
    "The standard walking route stays visible for reference and may not meet your needs.",
  "nav.noRouteGeometry": "No route geometry is available for this start and destination.",

  // Route options card
  "routes.options": "ROUTE OPTIONS",
  "routes.standard": "Standard walking",
  "routes.noStandard": "No standard route found",
  "routes.mobility": "Your mobility route",
  "routes.noMobility": "No route matches your saved needs",
  "routes.mobilitySelected": "Mobility route selected",
  "routes.useMobility": "Use mobility route",
  "routes.avoidingTitle": "Alternative avoiding reported issue",
  "routes.alternativeSelected": "Alternative selected",
  "routes.useAlternative": "Use this alternative",
  "routes.otherTitle": "Other suitable routes",
  "routes.option": "Route {number}: {minutes} min · {meters} m",

  // Report notices and issue messages
  "notice.onRouteTitle": "Reported issue on the selected route",
  "notice.moreOnMap": "{count} more reports are marked on the map.",
  "notice.standardTitle": "Reported issue on the standard route",
  "issue.mapped":
    "{description} (OpenStreetMap). This is mapped information, not a verified community report.",
  "issue.mappedFeature": "Mapped path feature",
  "issue.possible":
    "Possible issue with {subject}; it might be best to avoid this route. This community report is unverified.",
  "issue.confidence": " Report confidence: {percent}%.",
  "issue.subject.stairs": "a staircase",
  "issue.subject.steep_slope": "a steep slope",
  "issue.subject.rough_surface": "a rough surface",
  "issue.subject.construction": "construction or a path obstruction",
  "issue.subject.narrow_path": "a narrow path",
  "issue.subject.no_curb_cut": "a missing curb cut",
  "issue.subject.heavy_door": "a heavy door",
  "issue.subject.broken_elevator": "an elevator issue",
  "issue.subject.other": "a path issue",
  "issue.subject.unknown": "this path",

  // Full-screen map and navigation
  "map.updatingRoute": "Updating your route… {seconds}s",
  "map.updatingRouteNoLimit": "Updating your route… {seconds}s · no time limit",
  "map.issueOnRoute": "Possible issue on your route: {message}",
  "map.remaining": " remaining",
  "map.cancelRouteUpdate": "Cancel route update",
  "map.hideDirections": "Hide directions",
  "map.showDirections": "Show all directions",
  "map.showDirectionsCount": "Show all directions ({count})",
  "map.mute": "Mute",
  "map.unmute": "Unmute",
  "map.recenter": "Recenter",
  "map.end": "End",
  "map.routePreview": "Route preview",
  "map.legend":
    "Dashed red over green: standard and mobility share this section · green: mobility only · blue: avoids a reported issue.",
  "map.referenceTitle": "Reference route only",
  "map.referenceBody":
    "No route matches your saved needs. The dashed standard route may be unsuitable.",
  "map.issueSelectedTitle": "Possible issue on the selected route",
  "map.issueStandardTitle": "Issue reported on the standard route",
  "map.estimatedTrip": "Estimated trip · Conditions may be unassessed",
  "map.closeMap": "Close map",
  "map.back": "Back",
  "map.chosenStart": "Chosen start",
  "map.mapped": "Mapped",
  "map.reported": "Reported",
  "map.photoSuggestion":
    "Unreviewed photo suggestion: {label} · severity {severity}. Not applied to routing.",
  "map.photoA11y": "Community-reported barrier photo",

  // Directions list
  "steps.a11y": "Turn-by-turn directions",
  "steps.current": "Current step. ",
  "steps.after": ", after {distance}",

  // Navigation status, spoken phrases and alerts
  "guide.follow": "Follow your route",
  "guide.waitingGps": "Waiting for GPS…",
  "guide.preview": "Route-start preview. Waiting for an accurate GPS fix to follow your position.",
  "guide.fromStart": "From the route start.",
  "guide.caution": "Caution. {message}",
  "guide.avoidsReport": "This route avoids a report: {message}",
  "guide.checking": "Checking your position against the route…",
  "guide.offRouteTitle": "Off route. Updating directions…",
  "guide.awayFromRoute": "You are away from the mapped route.",
  "guide.offRouteSpoken": "You are off route. Updating directions.",
  "guide.betterFix": "Waiting for a more accurate GPS fix. Turn guidance is paused.",
  "guide.noInstructions": "This route has no turn instructions. Please find a new route.",
  "guide.movingAway": "You appear to be moving away from the next turn. Check your direction.",
  "guide.following": "Following your position on the route",
  "guide.notReadyTitle": "Route not ready",
  "guide.notReadyBody":
    "Choose a destination and wait for an accessible route before starting navigation.",
  "guide.waitingGpsLocation": "Waiting for GPS location…",
  "guide.started": "Navigation started. Waiting for GPS updates if needed.",
  "guide.couldNotStart": "Could not start navigation",
  "guide.checkPermission": "Check location permission and try again.",
  "guide.permissionTitle": "Location permission needed",
  "guide.permissionBody":
    "Allow NavAble to use your location while the app is open to start step-by-step navigation.",
  "guide.servicesOffTitle": "Location services are off",
  "guide.servicesOffBody": "Turn on Location Services, then try starting navigation again.",

  // Route planning and connection messages
  "plan.requesting": "Finding a route…",
  "plan.noMatchTitle": "No route matches your profile",
  "plan.noMatchBody":
    "Navigation stopped because no route meets your selected restrictions. The standard walking route will remain visible for reference.",
  "plan.chooseDestination": "Choose a destination before finding a route.",
  "api.connected": "Connected to NavAble",
  "api.offline": "Can't reach NavAble. Check your internet connection.",
  "api.noPlaces": "Campus places couldn't be loaded. You can still search by name.",
  "location.allow": "Allow location access for NavAble in your phone settings to use My location.",

  // Place search
  "search.a11yStart": "Search start places",
  "search.a11yDestination": "Search destination places",
  "search.placeholder": "Search buildings, places, or addresses",
  "search.searching": "Searching more places…",
  "search.allStart": "Search all start places",
  "search.allDestination": "Search all destination places",
  "search.noMatches": "No matching places. Try a building name or street address.",
  "search.matching": "Matching places",
  "search.attribution": "Search: Photon · © OpenStreetMap contributors",

  // Report screen
  "report.title": "Report a barrier",
  "report.tapMap":
    "Tap the map to mark the actual barrier. Your phone position may not be the barrier’s position.",
  "report.markerTitle": "Reported barrier",
  "report.retakePhoto": "Retake photo",
  "report.takePhoto": "Take a photo",
  "report.photoA11y": "Photo attached to this hazard report",
  "report.aiHint":
    "Optional: send this photo to OpenAI to suggest a barrier type. Review the result before submitting. AI does not measure passability or certify safety.",
  "report.assessing": "Assessing photo…",
  "report.assess": "Assess photo with AI",
  "report.aiUnavailable":
    "Photo assessment is unavailable. You can still report the barrier manually.",
  "report.aiTitle": "AI suggestion · unverified",
  "report.aiConfidence": "Confidence: {confidence}. {uncertainties}",
  "report.aiCorrect": "Correct the type and severity below before sending.",
  "report.send": "Send hazard report",
  "report.community": "Community reports",
  "report.cameraTitle": "Camera permission needed",
  "report.cameraBody": "Allow camera access to attach a hazard photo.",
  "report.aiErrorTitle": "Photo assessment unavailable",
  "report.chooseLocationTitle": "Choose report location",
  "report.chooseLocationBody": "Tap the map to mark the actual barrier.",
  "report.invalidWidthTitle": "Invalid width",
  "report.invalidWidthBody":
    "Enter a measured width between 0 and {max} meters, or leave it blank.",
  "report.submittedTitle": "Report submitted",
  "report.submittedBody":
    "Your community report will be considered against each traveler’s capabilities.",
  "report.sendError": "Could not send report",
  "report.deleteError": "Could not delete report",

  // Report fields
  "fields.hazardQuestion": "What is the hazard?",
  "fields.severity": "Severity: {severity} of 5",
  "fields.closed": "Path is completely closed",
  "fields.closedA11y": "Path completely closed",
  "fields.width": "Measured clear width (meters, optional)",
  "fields.widthA11y": "Measured clear width",
  "fields.widthPlaceholder": "Leave blank if not measured",
  "fields.preferences": "Each traveler’s preferences determine whether to avoid this barrier.",
  "fields.descriptionA11y": "Optional hazard description",
  "fields.descriptionPlaceholder": "Optional description",
  "fields.expiry": "Temporary? Set expiry",

  // Hazard types and report expiry
  "hazard.stairs": "Stairs",
  "hazard.steep_slope": "Steep slope",
  "hazard.rough_surface": "Rough surface",
  "hazard.construction": "Construction",
  "hazard.narrow_path": "Narrow path",
  "hazard.no_curb_cut": "No curb cut",
  "hazard.heavy_door": "Heavy door",
  "hazard.broken_elevator": "Broken elevator",
  "hazard.other": "Other barrier",
  "hazard.unknown": "Barrier",
  "expiry.none": "No expiry",
  "expiry.1": "1 hour",
  "expiry.24": "1 day",
  "expiry.168": "1 week",

  // Community report list
  "list.deleteTitle": "Delete this community report?",
  "list.deleteBody": "{label} · severity {severity}/5. This removes the report for everyone.",
  "list.deleteConfirm": "Delete report",
  "list.empty": "No active community reports.",
  "list.noDescription": "No description provided.",
  "list.timeUnavailable": "Report time unavailable",
  "list.unverified": " · unverified community report",
  "list.deleteButton": "Delete {label} report",

  // Slope meter
  "slope.title": "Slope meter",
  "slope.noSensor": "This phone does not report motion sensor readings.",
  "slope.instructions":
    "1. Place the phone flat on level ground and tap Zero. 2. Lay it flat on the ramp, pointing up or down the slope. 3. Wait for the reading to settle.",
  "slope.zeroAgain": "Zero again on flat ground",
  "slope.zero": "Zero on flat ground",
  "slope.waiting": "Waiting for sensor readings…",
  "slope.zeroFirst": "Zero the meter before measuring.",
  "slope.gentle": "Gentle",
  "slope.steepForSome": "Steep for some users",
  "slope.steeperThanRamp": "Steeper than a 1:12 ramp",
  "slope.rampNote":
    "Accessible ramps are usually no steeper than 1:12 ({percent}%). Phone readings are estimates; they do not certify a ramp.",
  "slope.save": "Save as steep slope report",
  "slope.savedTitle": "Slope saved",
  "slope.savedBody": "The measured slope was added as a community report.",
  "slope.saveError": "Could not save slope",

  // Settings
  "settings.title": "Your profile",
  "settings.language": "Language / Idioma / भाषा",
  "settings.testVoice": "Test voice",
  "settings.intro":
    "Tell us about your condition and what makes a path difficult for you. Save it once, and edit it here anytime.",
  "settings.presets": "Quick presets · tap to save",
  "settings.needsA11y": "Your condition and mobility needs",
  "settings.needsPlaceholder":
    "For example: I use crutches. Stairs are okay, but I cannot walk downhill and need to avoid rough paths.",
  "settings.save": "Save profile",
  "settings.usingProfile":
    "Routes use your last saved profile ({profile}). Unsaved edits do not change it.",
  "settings.understandTitle": "How we understand your needs",
  "settings.understandNote":
    "If this misses a need, edit the description above. A condition name alone may not tell us which paths work for you.",
  "settings.appearance": "Appearance",
  "settings.light": "Light",
  "settings.dark": "Dark",
  "settings.system": "Match phone",
  "settings.spoken": "Spoken directions",
  "settings.vibration": "Vibration cues",
  "settings.checkConnection": "Check connection",
  "settings.backend": "Backend: {url}",
  "settings.notConfigured": "not configured",
  "settings.firstProfile": "Describe your needs and save your profile first.",
  "settings.reviewDictation": "Review your dictation, then save your profile.",
  "settings.loadError": "Could not load your saved profile. Please save your needs again.",
  "settings.saved": "Profile saved on this phone. It will be used for your routes.",
  "settings.saveError": "Could not save profile: {message}",
  "settings.voiceMissing":
    "A spoken voice for this language is not installed. Add it in your phone’s speech settings.",

  // Mobility profiles
  "profile.walking": "Walking",
  "profile.manual_wheelchair": "Manual wheelchair",
  "profile.power_wheelchair": "Power wheelchair",
  "profile.crutches": "Crutches",
  "profile.cane_or_walker": "Cane or walker",
  "profile.stroller": "Stroller",
  "profile.low_vision": "Low vision",

  // Route capabilities editor
  "caps.title": "Your route capabilities",
  "caps.intro": "Presets are starting suggestions. Your choices below control the route.",
  "caps.stairs": "Stairs",
  "caps.rough": "Rough surfaces / potholes",
  "caps.allow": "Okay for me",
  "caps.avoid": "Prefer to avoid",
  "caps.block": "Do not use",
  "caps.uphill": "Maximum uphill grade (%)",
  "caps.downhill": "Maximum downhill grade (%)",
  "caps.width": "Minimum clear width (meters)",
  "caps.gradeNote":
    "Grade is rise or fall per 100 meters. Enter 0 to exclude estimated uphill or downhill; leave blank if you have no limit. Terrain estimates may miss short ramps and cross-slope.",
  "caps.unassessed": "Unassessed paths",
  "caps.warn": "Show with warnings",
  "caps.exclude": "Exclude unassessed paths",
  "caps.unassessedNote":
    "Much of campus is unassessed. Excluding unknown paths may leave no route.",
  "caps.noLimit": "No limit specified",

  // Voice assistant messages
  "voice.unavailable": "Voice input unavailable. Please try typing.",
  "voice.allowMic": "Allow microphone access to use voice input.",
  "voice.review": "Review the places below, then confirm or try again.",
  "voice.noMatches": "No matching places. Say another name or type it.",
  "voice.recognizedA11y": "Recognized speech",
  "voice.privacy":
    "Voice input sends each recording to OpenAI through NavAble for transcription. NavAble does not store recordings. Continue to allow microphone access. Spoken output on iPhone needs Silent Mode off.",

  // Error messages
  "error.offline": "Can't reach NavAble. Check your internet connection and try again.",
  "error.timeout": "This is taking too long. Please try again.",
  "error.server": "Something went wrong on our end. Please try again in a moment.",
  "error.busy": "Too many requests right now. Wait a moment and try again.",
  "error.generic": "Something went wrong. Please try again.",
  "error.locationOff":
    "Location Services are off. Turn them on in your phone settings, or search for a starting place.",
  "error.locationTimeout":
    "Couldn't find your exact location. Try moving outdoors or near a window, or search for a starting place.",
  "error.locationFailed": "Couldn't get your location. Search for a starting place instead.",
  "error.crashTitle": "Something went wrong",
  "error.crashBody": "NavAble hit an unexpected problem. Your saved profile is safe.",
  "error.tryAgain": "Try again",
  "search.failed": "Search isn't working right now. Please try again.",
  "plan.failed":
    "Couldn't find a route between these places. Try a different start or destination.",
  "report.aiFailed": "Couldn't check this photo. You can still choose the barrier type yourself.",
  "report.sendFailed": "Your report wasn't sent. Check the details and try again.",
  "report.deleteFailed": "This report couldn't be deleted. Please try again.",
};
