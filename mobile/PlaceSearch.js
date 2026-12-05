import React, {useEffect, useRef, useState} from 'react';
import {uniquePlaces} from './placeResults';
import {Linking, Text, TextInput, View} from 'react-native';

export default function PlaceSearch({label, selected, onSelect, api, Button, styles}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const version = useRef(0);
  useEffect(()=>{setQuery(selected?.name||'');setResults([]);setError('');version.current++;},[selected?.name]);
  const search = async () => {
    if (busy || query.trim().length < 2) return;
    const requestVersion = ++version.current;
    setBusy(true); setError(''); setResults([]);
    try {
      const matches = uniquePlaces(await api(`/places/search?q=${encodeURIComponent(query.trim())}`));
      if (requestVersion !== version.current) return;
      setResults(matches);
      if (!matches.length) setError('No matching places. Try a building name or street address.');
    } catch (failure) {
      if (requestVersion === version.current) setError(failure.message);
    } finally { setBusy(false); }
  };
  return <View>
    <TextInput accessibilityLabel={`Search ${label} places`} placeholder="Search buildings, places, or addresses" value={query} returnKeyType="search" onSubmitEditing={search} onChangeText={value => {version.current++; setQuery(value); setResults([]); setError('');}} style={styles.input}/>
    {(busy||query.trim().length>=2&&query!==selected?.name)&&<Button label={busy ? 'Searching places…' : `Search ${label} places`} disabled={busy || query.trim().length < 2} onPress={search}/>}
    {!!error && <Text accessibilityRole="alert" style={styles.offline}>{error}</Text>}
    {results.map(place => <Button key={place.id} label={`${place.name}${place.address ? ' · ' + place.address : ''}`} selected={selected?.id === place.id} onPress={() => {onSelect(place);setQuery(place.name);setResults([]);}}/>)}
    {results.length > 0 && <Text accessibilityRole="link" style={styles.body} onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}>Search: Photon · © OpenStreetMap contributors</Text>}
  </View>;
}
