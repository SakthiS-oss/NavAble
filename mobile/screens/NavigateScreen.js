import { ActivityIndicator, Pressable, Text, View } from "react-native";

import Button from "../components/Button";
import PlaceSearch from "../components/PlaceSearch";
import ReportNotices from "../components/ReportNotices";
import RouteCard from "../components/RouteCard";
import RouteMap from "../components/RouteMap";
import StepList from "../components/StepList";
import { routeReports, routeWithChoice } from "../lib/routes";
import { LANGUAGES } from "../lib/voiceLanguage";
import useTheme from "../hooks/useTheme";

function StatusPill({ online }) {
  const { styles } = useTheme();
  return (
    <View style={[styles.statusPill, online ? styles.statusOnline : styles.statusOffline]}>
      <View style={[styles.statusDot, online ? styles.dotOnline : styles.dotOffline]} />
      <Text style={[styles.status, online ? styles.good : styles.bad]}>
        {online ? "Connected" : "Offline"}
      </Text>
    </View>
  );
}

function Legend({ showAvoiding }) {
  const { colors, styles } = useTheme();
  const items = [
    [colors.red, "Standard walking"],
    [colors.green, "Your mobility route"],
  ];
  if (showAvoiding) items.push([colors.blue, "Avoids reported issue"]);
  return (
    <View style={styles.routeLegend}>
      {items.map(([color, label]) => (
        <View key={label} style={styles.routeLegendItem}>
          <View style={[styles.routeLegendLine, { backgroundColor: color }]} />
          <Text style={styles.caption}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function findRouteLabel({ locating, loading, routeElapsed }) {
  if (locating) return "Getting location…";
  if (loading) return `Finding route… ${routeElapsed}s`;
  return "Find route";
}

export default function NavigateScreen({
  backend,
  profile,
  planner,
  nav,
  location,
  voiceWords,
  onVoice,
  onEditProfile,
}) {
  const { colors, styles } = useTheme();
  const { route, routeChoice, loading, routeElapsed } = planner;
  const active = routeWithChoice(route, routeChoice);
  const blocked = !!active?.profile_route?.blocked;
  const { onRoute, avoided } = routeReports(route, routeChoice);
  const avoiding = route?.hazard_avoiding_route;
  const languageName = LANGUAGES.find(([code]) => code === profile.language)?.[1];

  let startLabel = "Start mobility route";
  if (nav.starting) startLabel = "Starting…";
  else if (routeChoice === "avoid") startLabel = "Start issue-avoiding route";

  return (
    <>
      <View style={styles.navHeader}>
        <View>
          <Text style={styles.eyebrow}>NAVABLE · UMD CAMPUS</Text>
          <Text style={styles.title}>Navigate</Text>
        </View>
        <StatusPill online={backend.online} />
      </View>
      <Text style={styles.subtitle}>A better path starts with what you need.</Text>
      {!backend.online && (
        <Text style={styles.offline}>Connect to the backend to find routes.</Text>
      )}

      <Button label={voiceWords.voice} icon="microphone" selected onPress={onVoice} />
      <Text style={styles.caption}>{languageName} · Change voice language in Settings</Text>

      <Text style={styles.label}>Start</Text>
      <PlaceSearch
        places={backend.places}
        label="start"
        selected={planner.originPlace || { name: "My location" }}
        api={backend.api}
        onSelect={planner.chooseOrigin}
      />
      <Pressable accessibilityRole="button" onPress={planner.chooseMyLocation}>
        <Text style={styles.link}>
          {location.locating ? "Getting your location…" : "Use my location"}
        </Text>
      </Pressable>
      {location.locating && (
        <Button label="Cancel location request" onPress={location.cancelLocation} />
      )}
      {!planner.originPlace && !!location.locationError && (
        <Text style={styles.offline}>{location.locationError}</Text>
      )}

      <Text style={styles.label}>Destination</Text>
      <PlaceSearch
        places={backend.places}
        label="destination"
        selected={planner.destination}
        api={backend.api}
        onSelect={planner.chooseDestination}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Edit saved mobility profile"
        onPress={onEditProfile}
        style={styles.profileLink}
      >
        <Text style={styles.body} numberOfLines={2}>
          {profile.savedNeeds
            ? `Your profile: ${profile.savedNeeds}`
            : "Set up your mobility profile"}
        </Text>
        <Text style={styles.link}>{profile.savedNeeds ? "Edit" : "Add profile"}</Text>
      </Pressable>

      <Button
        label={findRouteLabel({ locating: location.locating, loading, routeElapsed })}
        icon="map-search-outline"
        selected
        disabled={
          !profile.profileReady || location.locating || loading || profile.saving || nav.starting
        }
        onPress={() => planner.requestRoute()}
        style={styles.fullButton}
      />
      {route?.fallback_route?.blocked && (
        <Text style={styles.offline}>
          Reference route only: it violates your constraints. Navigation is disabled for this path.
        </Text>
      )}
      {!!planner.routeError && (
        <Text accessibilityRole="alert" style={styles.offline}>
          {planner.routeError}
        </Text>
      )}

      <RouteMap
        mapRef={planner.mapRef}
        route={route}
        hazards={backend.hazards}
        location={location.location}
        destination={planner.destination}
        originPlace={planner.originPlace}
        showsUserLocation={location.permission}
      />
      <Legend showAvoiding={!!avoiding && !avoiding.blocked} />
      <Text style={styles.caption}>
        UMD College Park · © OpenStreetMap contributors · USGS terrain
      </Text>

      {loading && (
        <View>
          <ActivityIndicator accessibilityLabel="Finding route" color={colors.green} />
          <Text accessibilityRole="text" style={styles.caption}>
            Waiting for route · {routeElapsed}s · no time limit
            {routeElapsed >= 15 ? ". Taking longer than expected, still waiting." : ""}
          </Text>
          <Button label="Cancel route request" onPress={planner.cancelRoute} />
        </View>
      )}

      {route && (
        <RouteCard
          route={route}
          routeChoice={routeChoice}
          onChoose={(choice, { showMap = false } = {}) => {
            planner.setRouteChoice(choice);
            if (showMap) nav.setMapOpen(true);
          }}
        />
      )}
      {route && !blocked && (
        <Button
          label={startLabel}
          icon="navigation-variant"
          selected
          disabled={nav.starting || loading}
          onPress={nav.startNavigation}
          style={styles.fullButton}
        />
      )}

      <ReportNotices onRoute={onRoute} avoided={avoided} />
      {route && blocked && (
        <View style={styles.reportNotice}>
          <Text style={styles.reportWarningTitle}>No route matches your saved needs</Text>
          <Text style={styles.body}>
            {route.walking?.points?.length > 1
              ? "The standard walking route stays visible for reference and may not meet your needs."
              : "No route geometry is available for this start and destination."}
          </Text>
        </View>
      )}
      {route && !blocked && <StepList steps={active.steps} />}
      {route?.warnings?.map((warning) => (
        <Text key={warning} style={styles.caption}>
          {warning}
        </Text>
      ))}
    </>
  );
}
