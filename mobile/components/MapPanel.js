import { useState } from "react";
import { Modal, Pressable, SafeAreaView, ScrollView, Text, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";

import { FOLLOWING_MESSAGE, UMD_CENTER } from "../constants";
import {
  issueMessage,
  placeToLatLng,
  routeReports,
  routeWithChoice,
  toLatLng,
} from "../lib/routes";
import { remainingTrip } from "../lib/trip";
import useTheme from "../hooks/useTheme";
import Button from "./Button";
import HazardMarker from "./HazardMarker";
import StepList from "./StepList";

const FIT_PADDING = { top: 180, right: 45, bottom: 240, left: 45 };

function DirectionsList({ steps, currentIndex = null }) {
  const { styles } = useTheme();
  return (
    <ScrollView style={styles.directionsScroll} nestedScrollEnabled>
      <StepList
        steps={steps}
        currentIndex={currentIndex}
        showTitle={false}
        style={styles.directionsList}
      />
    </ScrollView>
  );
}

// While walking: a compact instruction banner on top, the map in the middle and a slim
// control bar at the bottom. The full step list opens on demand, starting at the
// current step.
function NavigationOverlay({
  nav,
  steps,
  trip,
  hazard,
  loading,
  routeElapsed,
  voice,
  repeatLabel,
  showDirections,
  onToggleDirections,
  onRecenter,
  onToggleVoice,
  onCancelRoute,
  onEnd,
}) {
  const { styles } = useTheme();
  // Only show the tracking status when something needs the traveler's attention.
  let notice = "";
  if (loading) notice = `Updating your route… ${routeElapsed}s`;
  else if (nav.trackingMessage !== FOLLOWING_MESSAGE) notice = nav.trackingMessage;
  return (
    <>
      <View pointerEvents="box-none">
        <View style={styles.navBanner} accessibilityRole="header" accessibilityLiveRegion="polite">
          <Text style={styles.navBannerText}>{nav.turnText}</Text>
          {!!nav.thenText && (
            <Text style={styles.navBannerThen} numberOfLines={2}>
              Then: {nav.thenText}
            </Text>
          )}
        </View>
        {!!notice && (
          <Text style={styles.navNotice} numberOfLines={2}>
            {notice}
          </Text>
        )}
        {hazard && (
          <View accessibilityRole="alert" style={styles.navHazard}>
            <Text style={styles.navHazardText} numberOfLines={3}>
              Possible issue on your route: {issueMessage(hazard)}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.navBar}>
        {showDirections && <DirectionsList steps={steps.slice(nav.stepIndex)} currentIndex={0} />}
        <Text style={styles.navTrip}>
          {trip.minutes} min · {trip.distance} m<Text style={styles.caption}> remaining</Text>
        </Text>
        {loading && <Button label="Cancel route update" onPress={onCancelRoute} />}
        <View style={styles.row}>
          <Button
            iconOnly
            icon="format-list-bulleted"
            label={showDirections ? "Hide directions" : "Show all directions"}
            selected={showDirections}
            onPress={onToggleDirections}
          />
          <Button iconOnly icon="replay" label={repeatLabel} onPress={nav.repeatDirection} />
          <Button
            iconOnly
            icon={voice ? "volume-high" : "volume-off"}
            label={voice ? "Mute" : "Unmute"}
            onPress={onToggleVoice}
          />
          <Button iconOnly icon="crosshairs-gps" label="Recenter" onPress={onRecenter} />
          <Button label="End" destructive onPress={onEnd} />
        </View>
      </View>
    </>
  );
}

// Before starting: route summary, report notices and the Start button.
function PreviewOverlay({
  nav,
  steps,
  trip,
  destination,
  blocked,
  onRoute,
  avoided,
  loading,
  routeElapsed,
  showDirections,
  onToggleDirections,
  onRecenter,
  onCancelRoute,
  onClose,
}) {
  const { styles } = useTheme();
  return (
    <>
      <View style={styles.mapPanel}>
        <Text style={styles.cardTitle}>{destination?.name}</Text>
        <Text style={styles.body}>
          {loading ? `Updating your route… ${routeElapsed}s · no time limit` : "Route preview"}
        </Text>
        <Text style={styles.caption}>
          Dashed red over green: standard and mobility share this section · green: mobility only ·
          blue: avoids a reported issue.
        </Text>
        {blocked && (
          <View accessibilityRole="alert" style={styles.reportWarning}>
            <Text style={styles.reportWarningTitle}>Reference route only</Text>
            <Text style={styles.body}>
              No route matches your saved needs. The dashed standard route may be unsuitable.
            </Text>
          </View>
        )}
        {onRoute.length > 0 && (
          <View accessibilityRole="alert" style={styles.reportWarning}>
            <Text style={styles.reportWarningTitle}>Possible issue on the selected route</Text>
            <Text style={styles.body}>{issueMessage(onRoute[0])}</Text>
          </View>
        )}
        {avoided.length > 0 && (
          <View accessibilityRole="alert" style={styles.reportNotice}>
            <Text style={styles.reportWarningTitle}>Issue reported on the standard route</Text>
            <Text style={styles.body}>{issueMessage(avoided[0])}</Text>
          </View>
        )}
      </View>

      <View style={styles.mapPanel}>
        {showDirections && <DirectionsList steps={steps} />}
        <Text style={styles.title}>
          {trip.minutes} min · {trip.distance} m
        </Text>
        <Text style={styles.caption}>Estimated trip · Conditions may be unassessed</Text>
        {steps.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showDirections }}
            onPress={onToggleDirections}
          >
            <Text style={styles.link}>
              {showDirections ? "Hide directions" : `Show all directions (${steps.length})`}
            </Text>
          </Pressable>
        )}
        {loading && <Button label="Cancel route request" onPress={onCancelRoute} />}
        <View style={styles.row}>
          <Button label="Recenter" onPress={onRecenter} />
          {blocked && <Button label="Close map" onPress={() => nav.setMapOpen(false)} />}
          {!blocked && (
            <Button
              label={nav.starting ? "Starting…" : "Start"}
              selected
              disabled={nav.starting || loading}
              onPress={nav.startNavigation}
            />
          )}
          <Button label="Back" onPress={onClose} />
        </View>
        <Text style={styles.caption}>© OpenStreetMap contributors · USGS terrain</Text>
      </View>
    </>
  );
}

// Full-screen map used for route preview and turn-by-turn navigation.
export default function MapPanel({
  route,
  routeChoice,
  destination,
  location,
  showsUserLocation,
  loading,
  routeElapsed,
  voice,
  repeatLabel,
  nav,
  onToggleVoice,
  onCancelRoute,
}) {
  const { colors, dark, styles } = useTheme();
  const [showDirections, setShowDirections] = useState(false);
  if (!nav.mapOpen || !route) return null;

  const active = routeWithChoice(route, routeChoice);
  const blocked = !!active?.profile_route?.blocked;
  const displayRoute = blocked ? route.walking : active?.profile_route;
  const routePoints = toLatLng(displayRoute?.points);
  const standardPoints = toLatLng(route.walking?.points);
  const mobilityPoints = toLatLng(route.profile_route?.points);
  const avoiding = route.hazard_avoiding_route;
  const avoidingPoints = toLatLng(avoiding?.points);
  const allPoints = [...standardPoints, ...mobilityPoints, ...avoidingPoints];
  const steps = blocked ? [] : active?.steps || [];
  const { onRoute, avoided } = routeReports(route, routeChoice);
  const markers = [...new Map([...onRoute, ...avoided].map((h) => [h.id, h])).values()];
  const trip = remainingTrip(routePoints, nav.navigating ? location : null, displayRoute);
  const close = () => (nav.navigating ? nav.endNavigation() : nav.setMapOpen(false));
  const recenter = () => {
    if (location) {
      nav.fullMapRef.current?.animateToRegion(
        { ...location, latitudeDelta: 0.004, longitudeDelta: 0.004 },
        500,
      );
    }
  };

  // Fit only once the map is ready: fitting during layout, before the map has a size,
  // can leave iOS with an invalid camera and a blank map.
  const fitAll = () => {
    if (allPoints.length > 1 && !nav.navigating) {
      nav.fullMapRef.current?.fitToCoordinates(allPoints, {
        edgePadding: FIT_PADDING,
        animated: false,
      });
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <View style={styles.page}>
        <MapView
          ref={nav.fullMapRef}
          style={styles.fullScreenMap}
          userInterfaceStyle={dark ? "dark" : "light"}
          initialRegion={{
            ...(routePoints[0] || location || UMD_CENTER),
            latitudeDelta: 0.006,
            longitudeDelta: 0.006,
          }}
          showsUserLocation={showsUserLocation}
          onMapReady={fitAll}
        >
          {routeChoice?.startsWith("alternative:") && routePoints.length > 1 && (
            <Polyline
              coordinates={routePoints}
              strokeColor={colors.green}
              strokeWidth={7}
              zIndex={4}
            />
          )}
          {mobilityPoints.length > 1 && (
            <Polyline
              coordinates={mobilityPoints}
              strokeColor={colors.green}
              strokeWidth={10}
              zIndex={1}
            />
          )}
          {standardPoints.length > 1 && (
            <Polyline
              coordinates={standardPoints}
              strokeColor={colors.red}
              strokeWidth={4}
              lineDashPattern={[8, 7]}
              zIndex={2}
            />
          )}
          {avoidingPoints.length > 1 && avoiding && !avoiding.blocked && (
            <Polyline
              coordinates={avoidingPoints}
              strokeColor={colors.blue}
              strokeWidth={5}
              zIndex={3}
            />
          )}
          {destination && (
            <Marker coordinate={placeToLatLng(destination)} title={destination.name} />
          )}
          {markers.map((hazard) => (
            <HazardMarker key={`route-report-${hazard.id}`} hazard={hazard} onRoute />
          ))}
        </MapView>

        <SafeAreaView pointerEvents="box-none" style={styles.mapOverlay}>
          {nav.navigating ? (
            <NavigationOverlay
              nav={nav}
              steps={steps}
              trip={trip}
              hazard={onRoute[0]}
              loading={loading}
              routeElapsed={routeElapsed}
              voice={voice}
              repeatLabel={repeatLabel}
              showDirections={showDirections}
              onToggleDirections={() => setShowDirections(!showDirections)}
              onRecenter={recenter}
              onToggleVoice={onToggleVoice}
              onCancelRoute={onCancelRoute}
              onEnd={close}
            />
          ) : (
            <PreviewOverlay
              nav={nav}
              steps={steps}
              trip={trip}
              destination={destination}
              blocked={blocked}
              onRoute={onRoute}
              avoided={avoided}
              loading={loading}
              routeElapsed={routeElapsed}
              showDirections={showDirections}
              onToggleDirections={() => setShowDirections(!showDirections)}
              onRecenter={recenter}
              onCancelRoute={onCancelRoute}
              onClose={close}
            />
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}
