import { useEffect, useRef, useState } from "react";
import { Linking, Text, TextInput, View } from "react-native";

import { uniquePlaces } from "../lib/placeResults";
import useTheme from "../hooks/useTheme";
import Button from "./Button";
import { t } from "../lib/i18n";
import { userMessage } from "../lib/errors";

const searchCache = new Map();
export default function PlaceSearch({ places = [], label, selected, onSelect, api }) {
  const { styles } = useTheme();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0),
    pending = useRef(null);
  const [focused, setFocused] = useState(false);
  const localMatches =
    query.trim().length >= 2
      ? places
          .filter((place) =>
            query
              .toLowerCase()
              .trim()
              .split(/\s+/)
              .every((word) => place.name.toLowerCase().includes(word)),
          )
          .map((place) => ({
            ...place,
            id: place.id || `campus:${place.name}`,
            address: place.address || "UMD College Park",
          }))
      : [];
  const visibleMatches = focused
    ? uniquePlaces([...localMatches, ...results]).filter(
        (place, index, all) =>
          all.findIndex(
            (other) =>
              other.name === place.name &&
              Math.abs(other.lat - place.lat) < 0.0001 &&
              Math.abs(other.lon - place.lon) < 0.0001,
          ) === index,
      )
    : [];
  useEffect(
    () => () => {
      version.current++;
      pending.current?.abort();
    },
    [],
  );
  useEffect(() => {
    pending.current?.abort();
    setBusy(false);
    setQuery(selected?.name || "");
    setResults([]);
    setError("");
    version.current++;
  }, [selected?.name]);
  const search = async () => {
    if (busy || query.trim().length < 2) return;
    const requestVersion = ++version.current;
    const cacheKey = query.trim().toLowerCase();
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.time < 3600000) {
      setResults(cached.results);
      return;
    }
    pending.current = new AbortController();
    setBusy(true);
    setError("");
    try {
      const matches = uniquePlaces(
        await api(`/places/search?q=${encodeURIComponent(query.trim())}`, {
          signal: pending.current.signal,
        }),
      );
      if (requestVersion !== version.current) return;
      searchCache.set(cacheKey, { time: Date.now(), results: matches });
      if (searchCache.size > 128) searchCache.delete(searchCache.keys().next().value);
      setResults(matches);
      if (!matches.length && !localMatches.length) setError(t("search.noMatches"));
    } catch (failure) {
      if (requestVersion === version.current) setError(userMessage(failure, "search.failed", t));
    } finally {
      if (requestVersion === version.current) setBusy(false);
    }
  };
  return (
    <View>
      <TextInput
        accessibilityLabel={label === "start" ? t("search.a11yStart") : t("search.a11yDestination")}
        placeholder={t("search.placeholder")}
        value={query}
        onFocus={() => setFocused(true)}
        returnKeyType="search"
        onSubmitEditing={search}
        onChangeText={(value) => {
          version.current++;
          pending.current?.abort();
          setBusy(false);
          setFocused(true);
          setQuery(value);
          setResults([]);
          setError("");
        }}
        style={styles.input}
      />
      {(busy || (query.trim().length >= 2 && query !== selected?.name)) && (
        <Button
          label={
            busy
              ? t("search.searching")
              : label === "start"
                ? t("search.allStart")
                : t("search.allDestination")
          }
          disabled={busy || query.trim().length < 2}
          onPress={search}
        />
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={styles.offline}>
          {error}
        </Text>
      )}
      {visibleMatches.length > 0 && (
        <Text style={styles.caption || styles.body}>{t("search.matching")}</Text>
      )}
      {visibleMatches.map((place) => (
        <Button
          key={place.id}
          label={`${place.name}${place.address ? " · " + place.address : ""}`}
          selected={selected?.id === place.id}
          onPress={() => {
            version.current++;
            pending.current?.abort();
            setBusy(false);
            onSelect(place);
            setQuery(place.name);
            setResults([]);
            setFocused(false);
          }}
        />
      ))}
      {focused && results.length > 0 && (
        <Text
          accessibilityRole="link"
          style={styles.body}
          onPress={() => Linking.openURL("https://www.openstreetmap.org/copyright")}
        >
          {t("search.attribution")}
        </Text>
      )}
    </View>
  );
}
