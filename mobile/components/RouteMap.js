import { View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";

import { UMD_CENTER } from "../constants";
import { placeToLatLng, toLatLng } from "../lib/routes";
import useTheme from "../hooks/useTheme";
import HazardMarker from "./HazardMarker";
import { t } from "../lib/i18n";

const FIT_PADDING = { top: 50, right: 40, bottom: 50, left: 40 };

// The small map on the Navigate screen: standard, mobility and issue-avoiding routes.
export default function RouteMap({
  mapRef,
  route,
  hazards,
  location,
  destination,
  originPlace,
  showsUserLocation,
}) {
  const { colors, dark, styles } = useTheme();
  const initial = location || UMD_CENTER;
  const end = placeToLatLng(destination) || location;

  return (
    <View style={styles.mapWrap}>
      <MapView
        ref={mapRef}
        style={styles.map}
        userInterfaceStyle={dark ? "dark" : "light"}
        initialRegion={{ ...initial, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
        showsUserLocation={showsUserLocation}
        onMapReady={() => {
          if (end) {
            mapRef.current?.fitToCoordinates([initial, end], {
              edgePadding: FIT_PADDING,
              animated: false,
            });
          }
        }}
      >
        {route?.profile_route?.points?.length > 1 && (
          <Polyline
            coordinates={toLatLng(route.profile_route.points)}
            strokeColor={colors.green}
            strokeWidth={10}
            zIndex={1}
          />
        )}
        {route?.walking?.points?.length > 1 && (
          <Polyline
            coordinates={toLatLng(route.walking.points)}
            strokeColor={colors.red}
            strokeWidth={4}
            lineDashPattern={[8, 7]}
            zIndex={2}
          />
        )}
        {route?.hazard_avoiding_route?.points?.length > 1 && (
          <Polyline
            coordinates={toLatLng(route.hazard_avoiding_route.points)}
            strokeColor={colors.blue}
            strokeWidth={5}
            zIndex={3}
          />
        )}
        {destination && <Marker coordinate={placeToLatLng(destination)} title={destination.name} />}
        {originPlace && (
          <Marker
            key="selected-start"
            coordinate={placeToLatLng(originPlace)}
            title={originPlace.name || t("map.chosenStart")}
            pinColor="green"
          />
        )}
        {hazards.map((hazard) => (
          <HazardMarker key={hazard.id} hazard={hazard} />
        ))}
      </MapView>
    </View>
  );
}
