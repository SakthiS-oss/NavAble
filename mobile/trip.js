// Project the current position onto the route to estimate remaining distance.
export function remainingTrip(points, location, route) {
  const total=route?.length_m||0;
  if(!location||points.length<2)return {distance:Math.round(total),minutes:route?.minutes||0};
  const scale=111320,cos=Math.cos(location.latitude*Math.PI/180);
  let length=0,along=0,best=Infinity,progress=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    const ax=(a.longitude-location.longitude)*scale*cos,ay=(a.latitude-location.latitude)*scale;
    const bx=(b.longitude-location.longitude)*scale*cos,by=(b.latitude-location.latitude)*scale;
    const dx=bx-ax,dy=by-ay,squared=dx*dx+dy*dy,segment=Math.sqrt(squared);
    const t=squared?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/squared)):0;
    const distance=Math.hypot(ax+t*dx,ay+t*dy);
    if(distance<best){best=distance;progress=along+t*segment;}
    along+=segment;length+=segment;
  }
  // Off-route positions should not falsely reduce the remaining trip.
  const fraction=best>50||!length?1:Math.max(0,1-progress/length);
  return {distance:Math.round(total*fraction),minutes:Math.round((route?.minutes||0)*fraction*10)/10};
}
