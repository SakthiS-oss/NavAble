const distance=(a,b)=>Math.hypot((a.longitude-b.longitude)*111320*Math.cos(a.latitude*Math.PI/180),(a.latitude-b.latitude)*111320);
export function project(points,point){
 let best=Infinity,progress=0,total=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],cos=Math.cos(a.latitude*Math.PI/180),dx=(b.longitude-a.longitude)*cos,dy=b.latitude-a.latitude;
  const t=Math.max(0,Math.min(1,((point.longitude-a.longitude)*cos*dx+(point.latitude-a.latitude)*dy)/(dx*dx+dy*dy||1)));
  const p={latitude:a.latitude+t*(b.latitude-a.latitude),longitude:a.longitude+t*(b.longitude-a.longitude)},length=distance(a,b),gap=distance(p,point);
  if(gap<best){best=gap;progress=total+t*length;}total+=length;
 }
 return {progress,gap:best};
}
export function guidance(route,location,previous=1){
 const points=(route?.profile_route?.points||[]).map(([latitude,longitude])=>({latitude,longitude}));
 const steps=route?.steps||[];if(points.length<2||steps.length<2||!location)return null;
 const current=project(points,location);
 let index=Math.max(1,Math.min(previous,steps.length-1));
 const target=step=>project(points,{latitude:step.lat,longitude:step.lon}).progress;
 while(index<steps.length-1&&target(steps[index])<current.progress-8)index++;
 const meters=Math.max(0,target(steps[index])-current.progress);
 const rounded=Math.max(5,Math.round(meters/5)*5);
 const instruction=String(steps[index].instruction||'Continue straight').replaceAll('_',' ');
 const arrived=index===steps.length-1&&meters<8&&current.gap<25;
 const text=arrived?'You have arrived':meters<8?instruction:
   index===steps.length-1?`Continue straight for ${rounded} meters`:`Continue straight for ${rounded} meters, then ${instruction}`;
 const following=steps[index+1];
 const nextDistance=following?Math.max(0,target(following)-target(steps[index])):null;
 const thenText=following?`Continue straight for ${Math.max(5,Math.round(nextDistance/5)*5)} meters, then ${String(following.instruction||'Continue straight').replaceAll('_',' ')}`:'';
 const bucket=meters<8?'now':meters<=35?'near':meters<=100?'approaching':'ahead';
 return {index,text,thenText,meters,progress:current.progress,gap:current.gap,offRoute:current.gap>30,announcementKey:`${index}:${bucket}`,arrived};
}

// GPS progress along the selected path, not straight-line distance to a report.
// Return only the nearest pending warning per fix; the caller marks it delivered.
export function hazardWarning(route,location,announced=new Set()){
 const points=(route?.profile_route?.points||[]).map(([latitude,longitude])=>({latitude,longitude}));
 if(points.length<2||!location)return null;
 const current=project(points,location);if(current.gap>30)return null;
 const onRoute=route?.profile_route?.hazards||[],ids=new Set(onRoute.map(h=>h.id));
 const avoided=(route?.walking?.hazards||[]).filter(h=>!ids.has(h.id));
 const candidates=[];
 for(const [reports,isAvoided] of [[onRoute,false],[avoided,true]])for(const report of reports){
  if(!Number.isFinite(report.lat)||!Number.isFinite(report.lon))continue;
  const target=project(points,{latitude:report.lat,longitude:report.lon});
  const meters=target.progress-current.progress;
  if(target.gap>30||meters< -3||meters>30)continue;
  const threshold=meters<=10?10:30,key=`${report.id}:${isAvoided}:${threshold}`;
  // A 10 m warning supersedes an undelivered 30 m warning after a GPS jump.
  if(announced.has(key)||threshold===30&&announced.has(`${report.id}:${isAvoided}:10`))continue;
  candidates.push({key,meters,threshold,report,avoided:isAvoided});
 }
 return candidates.sort((a,b)=>a.meters-b.meters)[0]||null;
}
