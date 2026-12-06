// Photon can return the same OSM object more than once (for different tags).
export function uniquePlaces(matches) {
  const seen = new Set();
  return (Array.isArray(matches) ? matches : [])
    .filter((place) => {
      if (!place || !Number.isFinite(place.lat) || !Number.isFinite(place.lon)) return false;
      const key = place.id || `${place.name}:${place.lat}:${place.lon}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((place) => ({ ...place, id: place.id || `${place.name}:${place.lat}:${place.lon}` }));
}
