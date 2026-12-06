function shouldReroute(offRouteFixes, lastReroute, now, requestPending, hasDestination) {
  return (
    offRouteFixes >= 2 &&
    now - lastReroute >= 10000 &&
    !requestPending &&
    hasDestination
  );
}

module.exports = shouldReroute;
