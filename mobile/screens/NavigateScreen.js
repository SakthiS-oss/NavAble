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
import { t } from "../lib/i18n";

function StatusPill({ online }) {
  const { styles } = useTheme();
  return (
    <View style={[styles.statusPill, online ? styles.statusOnline : styles.statusOffline]}>
      <View style={[styles.statusDot, online ? styles.dotOnline : styles.dotOffline]} />
      <Text style={[styles.status, online ? styles.good : styles.bad]}>
        {online ? t("nav.connected") : t("nav.offline")}
      </Text>
    </View>
  );
}

function Legend({ showAvoiding }) {
  const { colors, styles } = useTheme();
  const items = [
    [colors.red, t("nav.legendStandard")],
    [colors.green, t("nav.legendMobility")],
  ];
  if (showAvoiding) items.push([colors.blue, t("nav.legendAvoids")]);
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
  if (locating) return t("nav.gettingLocation");
  if (loading) return t("nav.findingRoute", { seconds: routeElapsed });
  return t("nav.findRoute");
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

  let startLabel = t("nav.startMobility");
  if (nav.starting) startLabel = t("nav.starting");
  else if (routeChoice === "avoid") startLabel = t("nav.startAvoiding");

  return (
    <>
      <View style={styles.navHeader}>
        <View>
          <Text style={styles.eyebrow}>{t("nav.eyebrow")}</Text>
          <Text style={styles.title}>{t("nav.title")}</Text>
        </View>
        <StatusPill online={backend.online} />
      </View>
      <Text style={styles.subtitle}>{t("nav.subtitle")}</Text>
      {!backend.online && <Text style={styles.offline}>{t("nav.connectBackend")}</Text>}

      <Button label={voiceWords.voice} icon="microphone" selected onPress={onVoice} />
      <Text style={styles.caption}>{t("nav.languageHint", { language: languageName })}</Text>

      <Text style={styles.label}>{t("nav.start")}</Text>
      <PlaceSearch
        places={backend.places}
        label="start"
        selected={planner.originPlace || { name: t("common.myLocation") }}
        api={backend.api}
        onSelect={planner.chooseOrigin}
      />
      <Pressable accessibilityRole="button" onPress={planner.chooseMyLocation}>
        <Text style={styles.link}>
          {location.locating ? t("nav.gettingYourLocation") : t("nav.useMyLocation")}
        </Text>
      </Pressable>
      {location.locating && (
        <Button label={t("nav.cancelLocation")} onPress={location.cancelLocation} />
      )}
      {!planner.originPlace && !!location.locationError && (
        <Text style={styles.offline}>{location.locationError}</Text>
      )}

      <Text style={styles.label}>{t("nav.destination")}</Text>
      <PlaceSearch
        places={backend.places}
        label="destination"
        selected={planner.destination}
        api={backend.api}
        onSelect={planner.chooseDestination}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("nav.editProfileA11y")}
        onPress={onEditProfile}
        style={styles.profileLink}
      >
        <Text style={styles.body} numberOfLines={2}>
          {profile.savedNeeds
            ? t("nav.yourProfile", { needs: profile.savedNeeds })
            : t("nav.setUpProfile")}
        </Text>
        <Text style={styles.link}>{profile.savedNeeds ? t("nav.edit") : t("nav.addProfile")}</Text>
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
        <Text style={styles.offline}>{t("nav.referenceOnly")}</Text>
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
      <Text style={styles.caption}>{t("nav.mapCaption")}</Text>

      {loading && (
        <View>
          <ActivityIndicator accessibilityLabel={t("nav.findingRouteA11y")} color={colors.green} />
          <Text accessibilityRole="text" style={styles.caption}>
            {t("nav.waitingForRoute", { seconds: routeElapsed })}
            {routeElapsed >= 15 ? t("nav.takingLonger") : ""}
          </Text>
          <Button label={t("nav.cancelRouteRequest")} onPress={planner.cancelRoute} />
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
          <Text style={styles.reportWarningTitle}>{t("nav.noRouteTitle")}</Text>
          <Text style={styles.body}>
            {route.walking?.points?.length > 1
              ? t("nav.noRouteReference")
              : t("nav.noRouteGeometry")}
          </Text>
        </View>
      )}
      {route && !blocked && <StepList steps={active.steps} language={profile.language} />}
      {route?.warnings?.map((warning) => (
        <Text key={warning} style={styles.caption}>
          {warning}
        </Text>
      ))}
    </>
  );
}
