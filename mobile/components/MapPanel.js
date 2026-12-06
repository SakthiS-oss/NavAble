import { Modal, SafeAreaView, Text, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";

import { UMD_CENTER } from "../constants";
import {
  issueMessage,
  placeToLatLng,
  routeReports,
  routeWithChoice,
  toLatLng,
} from "../lib/routes";
import { remainingTrip } from "../lib/trip";
import { COLORS, styles } from "../theme";
import Button from "./Button";
import HazardMarker from "./HazardMarker";

const FIT_PADDING = { top: 180, right: 45, bottom: 240, left: 45 };

function statusLine({ loading, routeElapsed, navigating, gpsLocked }) {
  if (loading) return `Updating your route… ${routeElapsed}s · no time limit`;
  if (!navigating) return "Route preview";
  return gpsLocked ? "Navigation active" : "Waiting for GPS…";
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
  const { onRoute, avoided } = routeReports(route, routeChoice);
  const markers = [...new Map([...onRoute, ...avoided].map((h) => [h.id, h])).values()];
  const trip = remainingTrip(routePoints, nav.navigating ? location : null, displayRoute);
  const close = () => (nav.navigating ? nav.endNavigation() : nav.setMapOpen(false));

  const fitAll = () => {
    if (allPoints.length > 1) {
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
          initialRegion={{
            ...(routePoints[0] || location || UMD_CENTER),
            latitudeDelta: 0.006,
            longitudeDelta: 0.006,
          }}
          showsUserLocation={showsUserLocation}
          onLayout={fitAll}
          onMapReady={fitAll}
        >
          {routeChoice?.startsWith("alternative:") && routePoints.length > 1 && (
            <Polyline
              coordinates={routePoints}
              strokeColor={COLORS.green}
              strokeWidth={7}
              zIndex={4}
            />
          )}
          {mobilityPoints.length > 1 && (
            <Polyline
              coordinates={mobilityPoints}
              strokeColor={COLORS.green}
              strokeWidth={10}
              zIndex={1}
            />
          )}
          {standardPoints.length > 1 && (
            <Polyline
              coordinates={standardPoints}
              strokeColor={COLORS.red}
              strokeWidth={4}
              lineDashPattern={[8, 7]}
              zIndex={2}
            />
          )}
          {avoidingPoints.length > 1 && avoiding && !avoiding.blocked && (
            <Polyline
              coordinates={avoidingPoints}
              strokeColor={COLORS.blue}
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
          <View style={styles.mapPanel}>
            <Text style={styles.cardTitle}>
              {nav.navigating ? nav.turnText : destination?.name}
            </Text>
            {nav.navigating && !!nav.thenText && (
              <Text style={styles.body}>Next: {nav.thenText}</Text>
            )}
            {nav.navigating && !!nav.trackingMessage && (
              <Text style={styles.caption}>{nav.trackingMessage}</Text>
            )}
            <Text style={styles.body}>
              {statusLine({
                loading,
                routeElapsed,
                navigating: nav.navigating,
                gpsLocked: nav.gpsLocked,
              })}
            </Text>
            <Text style={styles.caption}>
              Dashed red over green: standard and mobility share this section · green: mobility only
              · blue: avoids a reported issue.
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
            <Text style={styles.title}>
              {trip.minutes} min · {trip.distance} m
            </Text>
            <Text style={styles.caption}>
              {nav.navigating ? "Estimated remaining" : "Estimated trip"} · Conditions may be
              unassessed
            </Text>
            {nav.navigating && <Button label={repeatLabel} onPress={nav.repeatDirection} />}
            {loading && <Button label="Cancel route request" onPress={onCancelRoute} />}
            <View style={styles.row}>
              <Button
                label="Recenter"
                onPress={() => {
                  if (location) {
                    nav.fullMapRef.current?.animateToRegion(
                      { ...location, latitudeDelta: 0.004, longitudeDelta: 0.004 },
                      500,
                    );
                  }
                }}
              />
              {blocked && <Button label="Close map" onPress={() => nav.setMapOpen(false)} />}
              {!blocked && nav.navigating && (
                <Button label={voice ? "Mute" : "Unmute"} onPress={onToggleVoice} />
              )}
              {!blocked && !nav.navigating && (
                <Button
                  label={nav.starting ? "Starting…" : "Start"}
                  selected
                  disabled={nav.starting || loading}
                  onPress={nav.startNavigation}
                />
              )}
              <Button label={nav.navigating ? "End trip" : "Back"} onPress={close} />
            </View>
            <Text style={styles.caption}>© OpenStreetMap contributors · USGS terrain</Text>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
