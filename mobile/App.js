import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, Image, Modal, SafeAreaView, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View} from 'react-native';
import MapView, {Callout, Marker, Polyline} from 'react-native-maps';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {API_BASE_URL} from './config';
import PlaceSearch from './PlaceSearch';
import {getCurrentFix} from './location';
import {requestJson} from './api';
import VoiceAssistant from './VoiceAssistant';
import {LANGUAGES,words,localizedDirection,localizedHazard} from './voiceLanguage';
import {guidance,hazardWarning} from './guidance';
import {remainingTrip} from './trip';
import {defaultCapabilities} from './CapabilitiesEditor';
import shouldReroute from './reroute.cjs';

const COLORS={ink:'#122a36',muted:'#617780',green:'#087f5b',red:'#cf4b43',blue:'#355fda',bg:'#f3f7f5',line:'#dbe5e0',amber:'#a45b00'};
const TYPES=[['stairs','🪜'],['steep_slope','↗️'],['rough_surface','🪨'],['construction','🚧'],['narrow_path','↔️'],['no_curb_cut','♿'],['heavy_door','🚪'],['broken_elevator','🛗'],['other','⚠️']];
const PROFILE_KEY='navable.mobilityProfile.v1';
const meters=(a,b)=>{const r=6371000,p=Math.PI/180,d1=(b.latitude-a.latitude)*p,d2=(b.longitude-a.longitude)*p,x=Math.sin(d1/2)**2+Math.cos(a.latitude*p)*Math.cos(b.latitude*p)*Math.sin(d2/2)**2;return 2*r*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));};
function Button({label,onPress,selected=false,style,role='button',disabled=false,destructive=false}){return <Pressable accessibilityRole={role} accessibilityLabel={label} accessibilityState={{selected,disabled}} disabled={disabled} onPress={onPress} style={[styles.button,selected&&styles.selected,destructive&&styles.destructiveButton,disabled&&{opacity:.55},style]}><Text style={[styles.buttonText,selected&&styles.selectedText,destructive&&styles.destructiveButtonText]}>{label}</Text></Pressable>}
function routeWithChoice(data,choice){if(choice?.startsWith('alternative:')){const option=data?.alternatives?.[Number(choice.split(':')[1])];if(option&&!option.blocked)return {...data,profile_route:option,steps:option.steps||[]};}const alternate=data?.hazard_avoiding_route;if(choice==='avoid'&&alternate&&!alternate.blocked)return {...data,profile_route:alternate,steps:alternate.steps||[]};return data;}
function issueMessage(report){if(report?.implicit)return `${report.description||'Mapped path feature'} (OpenStreetMap). This is mapped information, not a verified community report.`;const labels={stairs:'a staircase',steep_slope:'a steep slope',rough_surface:'a rough surface',construction:'construction or a path obstruction',narrow_path:'a narrow path',no_curb_cut:'a missing curb cut',heavy_door:'a heavy door',broken_elevator:'an elevator issue',other:'a path issue'};return `Possible issue with ${labels[report?.hazard_type]||'this path'}; it might be best to avoid this route. This community report is unverified.${Number.isFinite(report?.confidence)?` Confidence weight: ${Math.round(report.confidence*100)}%; a prioritization heuristic, not a safety rating.`:''}`;}
function App(){
 const [capabilities,setCapabilities]=useState(defaultCapabilities('walking')),[interpretedMultipliers,setInterpretedMultipliers]=useState(null),[interpretation,setInterpretation]=useState(null),[assessing,setAssessing]=useState(false),[assessment,setAssessment]=useState(null),[photoAiAvailable,setPhotoAiAvailable]=useState(false),[reportLocation,setReportLocation]=useState(null),[clearWidth,setClearWidth]=useState(''),[pathClosed,setPathClosed]=useState(false);
 const [savedNeeds,setSavedNeeds]=useState(''),[profileReady,setProfileReady]=useState(false),[profileMessage,setProfileMessage]=useState(''),[mapOpen,setMapOpen]=useState(false);
 const [language,setLanguage]=useState('en-US'),[voiceMode,setVoiceMode]=useState(null),[voiceNotice,setVoiceNotice]=useState('');
 const voiceWords=words(language);
 const fullMap=useRef(null),locationAbort=useRef(null),navigationSession=useRef(0);
 const [thenText,setThenText]=useState(''),[trackingMessage,setTrackingMessage]=useState('');
 const tracking=useRef({offRoute:0,progress:0,lastReroute:0}),rawDirection=useRef(''),hazardAnnouncements=useRef(new Set());
 const [routeElapsed,setRouteElapsed]=useState(0),[turnText,setTurnText]=useState('Follow your route');
 const preferences=useRef({}),routeGeneration=useRef(0);
 const [locating,setLocating]=useState(false),[locationError,setLocationError]=useState('');
 const routeAbort=useRef(null),routeBusy=useRef(false),locationRequest=useRef(null);
 const [tab,setTab]=useState('Navigate'),[places,setPlaces]=useState([]),[placesError,setPlacesError]=useState(''),[profile,setProfile]=useState('walking'),[mobilityNeeds,setMobilityNeeds]=useState(''),[voice,setVoice]=useState(true),[vibration,setVibration]=useState(true),[online,setOnline]=useState(false),[location,setLocation]=useState(null),[permission,setPermission]=useState(false),[destination,setDestination]=useState(null),[originPlace,setOriginPlace]=useState(null),[selectingOrigin,setSelectingOrigin]=useState(false),[route,setRoute]=useState(null),[routeChoice,setRouteChoice]=useState('mobility'),[hazards,setHazards]=useState([]),[loading,setLoading]=useState(false),[routeError,setRouteError]=useState(''),[recommending,setRecommending]=useState(false),[startingNavigation,setStartingNavigation]=useState(false),[navigating,setNavigating]=useState(false),[gpsLocked,setGpsLocked]=useState(false),[stepIndex,setStepIndex]=useState(0),[photo,setPhoto]=useState(null),[hazardType,setHazardType]=useState('stairs'),[severity,setSeverity]=useState(3),[description,setDescription]=useState(''),[expiry,setExpiry]=useState(null),[apiMessage,setApiMessage]=useState('');
 const watch=useRef(null), spoken=useRef(-1), map=useRef(null), locationRef=useRef(null), routeRef=useRef(null), stepIndexRef=useRef(0), gpsFixTimer=useRef(null), liveState=useRef({}), hazardSnapshot=useRef(''), announcedReports=useRef(new Set());
 useEffect(()=>{locationRef.current=location;},[location]);
 useEffect(()=>{if(!loading)return;const started=Date.now();setRouteElapsed(0);const timer=setInterval(()=>setRouteElapsed(Math.floor((Date.now()-started)/1000)),1000);return()=>clearInterval(timer);},[loading]);
 useEffect(()=>{routeRef.current=route;},[route]);
 preferences.current={profile,capabilities,multipliers:interpretedMultipliers,voice,vibration,routeChoice,language};
 const api=(path,options={},timeout=null)=>requestJson(API_BASE_URL,path,options,timeout);
 const invalidateRoute=()=>{routeGeneration.current++;routeRef.current=null;setRoute(null);setRouteChoice('mobility');setRouteError('');if(liveState.current.navigating)endNavigation();};
 const changeCapabilities=next=>{setCapabilities(next);invalidateRoute();};

 const ping=async()=>{try{const health=await api('/health');setPhotoAiAvailable(!!health.photo_ai_available);setOnline(true);setApiMessage('Connected to NavAble backend');}catch{setOnline(false);setApiMessage('Backend offline. Check the API address and Wi-Fi.');}};
 const refresh=async()=>{const [placesResult,hazardsResult]=await Promise.allSettled([api('/places/campus'),api('/hazards')]);if(placesResult.status==='fulfilled'&&Array.isArray(placesResult.value)){setPlaces(placesResult.value);setPlacesError(placesResult.value.length?'':'No campus destinations were returned by the backend.');}else setPlacesError(`Could not load campus destinations: ${placesResult.reason?.message||'unexpected response'}`);if(hazardsResult.status==='fulfilled'&&Array.isArray(hazardsResult.value)){setHazards(hazardsResult.value);hazardSnapshot.current=JSON.stringify(hazardsResult.value);}else setOnline(false);};
 const acquireLocation=()=>{
  if(locationRequest.current)return locationRequest.current;
  setLocating(true);setLocationError('');locationAbort.current=new AbortController();
  locationRequest.current=(async()=>{
   const permissionResult=await Location.requestForegroundPermissionsAsync();setPermission(permissionResult.status==='granted');
   if(permissionResult.status!=='granted')throw new Error('Allow location access for Expo Go in your phone settings to use My location.');
   const pos=await getCurrentFix(Location,null,locationAbort.current.signal);
   const here={latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy:pos.coords.accuracy,timestamp:pos.timestamp};
   setLocation(here);return here;
  })().catch(error=>{setLocationError(error.message);throw error;}).finally(()=>{locationRequest.current=null;setLocating(false);});
  return locationRequest.current;
 };
 const chooseCurrentLocation=()=>{setOriginPlace(null);invalidateRoute();setSelectingOrigin(false);acquireLocation().catch(()=>{});};
 useEffect(()=>{
  let active=true;
  ping();refresh();
  (async()=>{
   try{
    const saved=await AsyncStorage.multiGet([PROFILE_KEY,'voice','vibration','voiceLanguage']);if(!active)return;
    if(saved[0][1]){const stored=JSON.parse(saved[0][1]);if(typeof stored.description==='string'&&stored.capabilities&&stored.multipliers){setMobilityNeeds(stored.description);setSavedNeeds(stored.description);setCapabilities(stored.capabilities);setInterpretedMultipliers(stored.multipliers);if(['walking','manual_wheelchair','power_wheelchair','crutches','stroller','low_vision'].includes(stored.profile))setProfile(stored.profile);setInterpretation(stored);}}
    if(saved[1][1])setVoice(saved[1][1]==='true');if(saved[2][1])setVibration(saved[2][1]==='true');if(LANGUAGES.some(([code])=>code===saved[3]?.[1]))setLanguage(saved[3][1]);
   }catch{if(active)setProfileMessage('Could not load your saved profile. Please save your needs again.');}finally{if(active)setProfileReady(true);}
   if(active)acquireLocation().catch(()=>{});
  })();
  return()=>{active=false;Speech.stop();navigationSession.current++;locationAbort.current?.abort();routeAbort.current?.abort();watch.current?.remove();clearTimeout(gpsFixTimer.current);};
 },[]);
 const getRoute=async(dest=destination,from=location,activeProfile=profile)=>{
  if(!dest||!from||routeBusy.current)return;
  routeBusy.current=true;
  routeAbort.current=new AbortController();
  const generation=++routeGeneration.current;
  setRouteElapsed(0);setLoading(true);setRouteError('');setApiMessage('Requesting route from backend…');
  try{
   const prefs=preferences.current;
   const data=await api('/route/personalized',{method:'POST',signal:routeAbort.current.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({start:`${from.latitude},${from.longitude}`,end:`${dest.lat},${dest.lon}`,compact:true,max_alternatives:liveState.current.navigating?1:3,profile:prefs.profile,capabilities:prefs.capabilities,multipliers:prefs.multipliers})},null);
   if(generation!==routeGeneration.current)return;
   const nextChoice=prefs.routeChoice?.startsWith('alternative:')&&data.alternatives?.[Number(prefs.routeChoice.split(':')[1])]?prefs.routeChoice:prefs.routeChoice==='avoid'&&data.hazard_avoiding_route&&!data.hazard_avoiding_route.blocked?'avoid':'mobility';
   if(nextChoice!==prefs.routeChoice)setRouteChoice(nextChoice);
   const selectedData=routeWithChoice(data,nextChoice);
   if(selectedData.profile_route.blocked&&liveState.current.navigating){endNavigation(true);Alert.alert('No route matches your profile','Navigation stopped because no route meets your selected restrictions. The standard walking route will remain visible for reference.');}

   if(liveState.current.navigating&&!selectedData.profile_route?.blocked){
    const onRoute=selectedData.profile_route?.hazards||[];
    const onRouteIds=new Set(onRoute.map(h=>h.id));
    const avoided=(data.walking?.hazards||[]).filter(h=>!onRouteIds.has(h.id));
    const relevant=[...onRoute.map(h=>({h,onRoute:true})),...avoided.map(h=>({h,onRoute:false}))];
    const newReports=relevant.filter(({h})=>h.id&&!announcedReports.current.has(h.id));
    for(const {h} of newReports)announcedReports.current.add(h.id);
    if(newReports.length){
     const {h,onRoute}=newReports[0];
     const message=issueMessage(h);
     if(preferences.current.voice){Speech.stop();Speech.speak(onRoute?`Caution. ${message}`:`The route avoids a report: ${message}`,{language:'en-US'});}
     if(preferences.current.vibration)void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(()=>{});
    }
   }

   routeRef.current=data;hazardAnnouncements.current=new Set();setStepIndex(1);stepIndexRef.current=1;spoken.current=-1;tracking.current.progress=0;
   setRoute(data);setRouteError('');setApiMessage('');setHazards(data.hazards||[]);hazardSnapshot.current=JSON.stringify(data.hazards||[]);setOnline(true);
   const points=selectedData.profile_route?.points||[];
   if(points.length>1)map.current?.fitToCoordinates(points.map(([latitude,longitude])=>({latitude,longitude})),{edgePadding:{top:40,right:35,bottom:40,left:35},animated:true});
  }catch(error){if(generation===routeGeneration.current){setRoute(null);setRouteError(error.message);setApiMessage(error.message);if(liveState.current.navigating)endNavigation();}}
  finally{routeAbort.current=null;routeBusy.current=false;setLoading(false);}
 };
 const applyNeeds=async(descriptionOverride,preset=profile)=>{
  const description=(descriptionOverride??mobilityNeeds).trim();
  if(!description||recommending)return;setRecommending(true);setProfileMessage('');
  setMobilityNeeds(description);
  try{
   const draft=await api('/capabilities/interpret',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description,profile:preset})},null);
   const stored={...draft,description,profile:preset};await AsyncStorage.setItem(PROFILE_KEY,JSON.stringify(stored));
   setProfile(preset);setSavedNeeds(description);setInterpretedMultipliers(draft.multipliers);changeCapabilities(draft.capabilities);setInterpretation(stored);setProfileMessage('Profile saved on this phone. It will be used for your routes.');
  }catch(error){setProfileMessage(`Could not save profile: ${error.message}`);}finally{setRecommending(false);}
 };
 const assessPhoto=async()=>{
  if(!photo)return;setAssessing(true);setAssessment(null);
  try{const form=new FormData();form.append('description',description);form.append('photo',{uri:photo,name:'barrier.jpg',type:'image/jpeg'});const result=await api('/report/assess',{method:'POST',body:form},null);setAssessment(result);if(result.is_barrier){setHazardType(result.hazard_type);setSeverity(result.severity);}}
  catch(error){Alert.alert('Photo assessment unavailable',error.message);}finally{setAssessing(false);}
 };
 const requestRoute=async(voiceTrip=null)=>{
  const target=voiceTrip?.end||destination;const origin=voiceTrip?voiceTrip.start:originPlace;
  if(locating||routeBusy.current||!profileReady)return;
  if(!savedNeeds){setTab('Settings');setProfileMessage('Describe your needs and save your profile first.');return;}
  setRouteError('');
  if(!target){setRouteError('Choose a destination before finding a route.');return;}
  const requestGeneration=routeGeneration.current;
  let from=origin?{latitude:origin.lat,longitude:origin.lon}:null;
  if(!from){
   try{from=await acquireLocation();}
   catch(error){setRouteError(`Location: ${error.message}`);return;}
  }
  if(requestGeneration===routeGeneration.current)await getRoute(target,from);
 };

 useEffect(()=>{liveState.current={destination,location,originPlace,profile,mobilityNeeds,navigating};},[destination,location,originPlace,profile,mobilityNeeds,navigating]);
 useEffect(()=>{let polling=false,disposed=false;const timer=setInterval(async()=>{if(polling)return;polling=true;try{const latest=await api('/hazards');if(disposed)return;const signature=JSON.stringify(latest);const changed=signature!==hazardSnapshot.current;if(!routeBusy.current)hazardSnapshot.current=signature;setOnline(true);if(changed){setHazards(latest);const state=liveState.current;const from=state.navigating?state.location:state.originPlace?{latitude:state.originPlace.lat,longitude:state.originPlace.lon}:state.location;if(state.destination&&from&&routeRef.current){getRoute(state.destination,from,state.profile);}}}catch{if(!disposed)setOnline(false);}finally{polling=false;}},5000);return()=>{disposed=true;clearInterval(timer);};},[]);
 const startNavigation=async()=>{
  if(startingNavigation||navigating)return;
  const initialRoute=routeWithChoice(routeRef.current||route,preferences.current.routeChoice);
  if(initialRoute?.offline_fallback){Alert.alert('Live route unavailable','This saved route is for preview only. Connect to the NavAble backend to check current hazards before navigating.');return;}
  if(!initialRoute?.steps?.length||initialRoute.profile_route?.blocked){Alert.alert('Route not ready','Choose a destination and wait for an accessible route before starting navigation.');return;}
  setStartingNavigation(true);
  const session=++navigationSession.current;
  try{
   let permissionResult=await Location.getForegroundPermissionsAsync();
   if(permissionResult.status!=='granted')permissionResult=await Location.requestForegroundPermissionsAsync();
   if(permissionResult.status!=='granted'){setPermission(false);Alert.alert('Location permission needed','Allow NavAble to use your location while the app is open to start step-by-step navigation.');return;}
   setPermission(true);
   if(!(await Location.hasServicesEnabledAsync())){Alert.alert('Location services are off','Turn on Location Services, then try starting navigation again.');return;}
   if(session!==navigationSession.current)return;
   hazardAnnouncements.current=new Set();setStepIndex(1);stepIndexRef.current=1;spoken.current='';setGpsLocked(false);tracking.current={offRoute:0,progress:0,lastReroute:0};
   const firstPoint=initialRoute.profile_route.points[0];
   const preview=guidance(initialRoute,{latitude:firstPoint[0],longitude:firstPoint[1]},1);
   rawDirection.current=preview?.text||'Waiting for GPS…';
   setTurnText(localizedDirection(rawDirection.current,preferences.current.language));
   setThenText(localizedDirection(preview?.thenText||'',preferences.current.language));
   setTrackingMessage('Route-start preview. Waiting for an accurate GPS fix to follow your position.');
   const onRoute=initialRoute.profile_route?.hazards||[],onRouteIds=new Set(onRoute.map(h=>h.id));
   const avoided=(initialRoute.walking?.hazards||[]).filter(h=>!onRouteIds.has(h.id));
   const currentReports=[...onRoute.map(h=>({h,onRoute:true})),...avoided.map(h=>({h,onRoute:false}))];
   for(const {h} of currentReports)if(h.id)announcedReports.current.add(h.id);
   const reportNotice=currentReports.length?onRoute.length?` Caution. ${issueMessage(onRoute[0])}`:` This route avoids a report: ${issueMessage(avoided[0])}`:'';
   if(preferences.current.voice){Speech.stop();Speech.speak('From the route start.',{language:'en-US'});Speech.speak(localizedDirection(rawDirection.current,preferences.current.language),{language:preferences.current.language});if(reportNotice)Speech.speak(reportNotice,{language:'en-US'});}setMapOpen(true);setNavigating(true);setApiMessage('Waiting for GPS location…');
   if(reportNotice&&preferences.current.vibration)void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(()=>{});
   const updateGuidance=pos=>{
    if(session!==navigationSession.current)return;
    const here={latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy:pos.coords.accuracy,timestamp:pos.timestamp};
    if(!Number.isFinite(here.latitude)||!Number.isFinite(here.longitude))return;
    setLocation(here);
    const stale=Number.isFinite(pos.timestamp)&&Date.now()-pos.timestamp>30000;
    if(stale||!Number.isFinite(here.accuracy)||here.accuracy>35){setGpsLocked(false);setTrackingMessage('Waiting for a more accurate GPS fix. Turn guidance is paused.');return;}
    setGpsLocked(true);
    const activeRoute=routeWithChoice(routeRef.current||initialRoute,preferences.current.routeChoice);
    const next=guidance(activeRoute,here,stepIndexRef.current);
    if(!next){setTrackingMessage('This route has no turn instructions. Please find a new route.');return;}
    if(next.offRoute){
     tracking.current.offRoute++;
     setTrackingMessage('Checking your position against the route…');
     if(tracking.current.offRoute>=2){
      setTurnText('Off route. Updating directions…');setTrackingMessage('You are away from the mapped route.');
      const now=Date.now();
      if(shouldReroute(tracking.current.offRoute,tracking.current.lastReroute,now,routeBusy.current,!!liveState.current.destination)){tracking.current.lastReroute=now;if(preferences.current.voice){Speech.stop();Speech.speak('You are off route. Updating directions.',{language:'en-US'});}getRoute(liveState.current.destination,here);}
     }
     return;
    }
    tracking.current.offRoute=0;
    const backward=next.progress<tracking.current.progress-20;
    setTrackingMessage(backward?'You appear to be moving away from the next turn. Check your direction.':'Following your position on the route');
    tracking.current.progress=Math.max(tracking.current.progress,next.progress);
    stepIndexRef.current=next.index;setStepIndex(next.index);rawDirection.current=next.text;
    setTurnText(localizedDirection(next.text,preferences.current.language));setThenText(localizedDirection(next.thenText,preferences.current.language));
    fullMap.current?.animateCamera({center:here,zoom:18},{duration:600});
    const warning=hazardWarning(activeRoute,here,hazardAnnouncements.current);
    const newTurn=spoken.current!==next.announcementKey;
    if(warning)setTrackingMessage(localizedHazard(warning,preferences.current.language));
    if(newTurn||warning){
     spoken.current=next.announcementKey;
     if(preferences.current.voice){
      if(warning)hazardAnnouncements.current.add(warning.key);
      speakDirection(next.text,warning);
     }
     if(preferences.current.vibration)void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
   };
   const seed=locationRef.current;
   if(seed&&Number.isFinite(seed.timestamp)&&Date.now()-seed.timestamp<30000)updateGuidance({coords:seed,timestamp:seed.timestamp});
   const watchPromise=Location.watchPositionAsync({accuracy:Location.Accuracy.BestForNavigation,distanceInterval:1,timeInterval:1000},updateGuidance);

   const subscription=await watchPromise;
   if(session!==navigationSession.current){subscription.remove();return;}
   watch.current=subscription;setApiMessage('Navigation started. Waiting for GPS updates if needed.');
  }catch(error){if(session!==navigationSession.current)return;watch.current?.remove();watch.current=null;setNavigating(false);setGpsLocked(false);Alert.alert('Could not start navigation',error.message||'Check location permission and try again.');}
  finally{setStartingNavigation(false);}
 };
 const endNavigation=(keepMapOpen=false)=>{navigationSession.current++;setStartingNavigation(false);if(!keepMapOpen)setMapOpen(false);clearTimeout(gpsFixTimer.current);gpsFixTimer.current=null;watch.current?.remove();watch.current=null;setNavigating(false);setGpsLocked(false);Speech.stop();};
 const snapPhoto=async()=>{const p=await ImagePicker.requestCameraPermissionsAsync();if(!p.granted){Alert.alert('Camera permission needed','Allow camera access to attach a hazard photo.');return;}const result=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:.8});if(!result.canceled){setPhoto(result.assets[0].uri);setAssessment(null);if(location)setReportLocation({latitude:location.latitude,longitude:location.longitude});}};
 const submitHazard=async()=>{
  const point=reportLocation||location;
  if(!point){Alert.alert('Choose report location','Tap the map to mark the actual barrier.');return;}
  if(clearWidth&&(!Number.isFinite(Number(clearWidth))||Number(clearWidth)<=0||Number(clearWidth)>5)){Alert.alert('Invalid width','Enter a measured width between 0 and 5 meters, or leave it blank.');return;}
  try{
   const form=new FormData();const item={lat:point.latitude,lon:point.longitude,hazard_type:hazardType,severity,wheelchair_passable:false,description,source:'app',path_closed:pathClosed};
   if(clearWidth)item.clear_width_m=Number(clearWidth);if(expiry)item.expires_in_hours=expiry;
   if(assessment)item.assessment_id=assessment.assessment_id;
   Object.entries(item).forEach(([k,v])=>form.append(k,String(v)));
   if(photo)form.append('photo',{uri:photo,name:'barrier.jpg',type:'image/jpeg'});
   const submitted=await api('/report',{method:'POST',body:form});setPhoto(null);setAssessment(null);setDescription('');
   const updated=[...hazards.filter(h=>h.id!==submitted.id),submitted];setHazards(updated);hazardSnapshot.current=JSON.stringify(updated);
   const state=liveState.current;const from=state.navigating?state.location:state.originPlace?{latitude:state.originPlace.lat,longitude:state.originPlace.lon}:state.location;
   // The poll also observes this report; don't consume its snapshot while a route is in flight.
   if(state.destination&&from&&!routeBusy.current)await getRoute(state.destination,from);
   Alert.alert('Report submitted','Your community report will be considered against each traveler’s capabilities.');
  }catch(error){Alert.alert('Could not send report',error.message);}
 };

 const speakDirection=async (text,warning=null)=>{
  const lang=preferences.current.language||'en-US';const translated=localizedDirection(text,lang);
  await Speech.stop();Speech.speak(translated+(warning?' '+localizedHazard(warning,lang):''),{language:translated===text&&/^(Turn|Bear|Sharp|Slight|Continue|You have|Caution)/.test(text)?'en-US':lang});
 };
 const repeatDirection=async()=>{await Speech.stop();speakDirection(rawDirection.current||turnText);};
 const voiceTrip=trip=>{setVoiceMode(null);setOriginPlace(trip.start);setDestination(trip.end);invalidateRoute();setTab('Navigate');requestRoute(trip);};
 const chooseLanguage=async code=>{
  Speech.stop();setLanguage(code);await AsyncStorage.setItem('voiceLanguage',code);
  const voices=await Speech.getAvailableVoicesAsync();
  setVoiceNotice(voices.some(v=>v.language?.toLowerCase().startsWith(code.split('-')[0]))?'':'A spoken voice for this language is not installed. Add it in your phone’s speech settings.');
 };
 const savePrefs=async(k,v)=>{await AsyncStorage.setItem(k,String(v));};
 const deleteHazard=item=>Alert.alert('Delete this community report?',`${item.hazard_type.replaceAll('_',' ')} · severity ${item.severity}/5. This removes the report for everyone using this backend.`,[
  {text:'Cancel',style:'cancel'},
  {text:'Delete report',style:'destructive',onPress:async()=>{try{await api(`/hazards/${encodeURIComponent(item.id)}`,{method:'DELETE'});const remaining=hazards.filter(h=>h.id!==item.id);setHazards(remaining);hazardSnapshot.current=JSON.stringify(remaining);const state=liveState.current;const from=state.navigating?state.location:state.originPlace?{latitude:state.originPlace.lat,longitude:state.originPlace.lon}:state.location;if(state.destination&&from&&!routeBusy.current)await getRoute(state.destination,from,state.profile);}catch(error){Alert.alert('Could not delete report',error.message);}}}
 ]);
 const hazardAvoidingRoute=route?.hazard_avoiding_route||null;
 const activeRouteData=routeWithChoice(route,routeChoice);
 const activeRouteReports=activeRouteData?.profile_route?.hazards||[];
 const activeRouteReportIds=new Set(activeRouteReports.map(h=>h.id));
 const activeAvoidedReports=(route?.walking?.hazards||[]).filter(h=>!activeRouteReportIds.has(h.id));
 const mapReports=[...new Map([...activeRouteReports,...activeAvoidedReports].map(h=>[h.id,h])).values()];
 const reportDetails=h=>issueMessage(h);
 const end=destination?{latitude:destination.lat,longitude:destination.lon}:location;const initial=location||{latitude:38.9869,longitude:-76.9426};
 const mapBlock=<View style={styles.mapWrap}><MapView ref={map} style={styles.map} initialRegion={{...initial,latitudeDelta:.012,longitudeDelta:.012}} showsUserLocation={permission} onPress={selectingOrigin?event=>{const {latitude,longitude}=event.nativeEvent.coordinate;setOriginPlace({name:'Map selection',lat:latitude,lon:longitude});invalidateRoute();setSelectingOrigin(false);}:undefined} onMapReady={()=>{if(end)map.current?.fitToCoordinates([initial,end],{edgePadding:{top:50,right:40,bottom:50,left:40},animated:false});}}>{route?.profile_route?.points?.length>1&&<Polyline coordinates={route.profile_route.points.map(([latitude,longitude])=>({latitude,longitude}))} strokeColor={COLORS.green} strokeWidth={10} zIndex={1}/>}{route?.walking?.points?.length>1&&<Polyline coordinates={route.walking.points.map(([latitude,longitude])=>({latitude,longitude}))} strokeColor={COLORS.red} strokeWidth={4} lineDashPattern={[8,7]} zIndex={2}/>}{route?.hazard_avoiding_route?.points?.length>1&&<Polyline coordinates={route.hazard_avoiding_route.points.map(([latitude,longitude])=>({latitude,longitude}))} strokeColor={COLORS.blue} strokeWidth={5} zIndex={3}/>}{destination&&<Marker coordinate={{latitude:destination.lat,longitude:destination.lon}} title={destination.name}/ >}{originPlace&&<Marker key="selected-start" coordinate={{latitude:originPlace.lat,longitude:originPlace.lon}} title={originPlace.name||'Chosen start'} pinColor="green"/>}{hazards.map(h=><Marker key={h.id} coordinate={{latitude:h.lat,longitude:h.lon}} title={`${h.hazard_type.replaceAll('_',' ')} — severity ${h.severity}`} description={issueMessage(h)} pinColor={h.severity>=4?'red':h.severity>=3?'orange':'yellow'}><Callout><View style={{maxWidth:240,padding:6}}><Text accessibilityRole="header" style={styles.cardTitle}>{h.hazard_type.replaceAll('_',' ')} · severity {h.severity}</Text><Text style={styles.body}>{issueMessage(h)}</Text>{h.photo&&<Image source={{uri:`${API_BASE_URL}/${h.photo}`}} style={{width:210,height:130,resizeMode:'cover',marginTop:6}} accessibilityLabel="Hazard report photo"/>}</View></Callout></Marker>)}</MapView></View>;
 const navScreen=<>
  <View style={styles.navHeader}><View><Text style={styles.eyebrow}>NAVABLE · UMD CAMPUS</Text><Text style={styles.title}>Navigate</Text></View><View style={[styles.statusPill,online?styles.statusOnline:styles.statusOffline]}><View style={[styles.statusDot,online?styles.dotOnline:styles.dotOffline]}/><Text style={[styles.status,online?styles.good:styles.bad]}>{online?'Connected':'Offline'}</Text></View></View><Text style={styles.subtitle}>A better path starts with what you need.</Text>
  {!online&&<Text style={styles.offline}>Connect to the backend to find routes.</Text>}
  <Button label={voiceWords.voice} selected onPress={()=>setVoiceMode('trip')}/><Text style={styles.caption}>{LANGUAGES.find(([code])=>code===language)?.[1]} · Change voice language in Settings</Text>
  <Text style={styles.label}>Start</Text><PlaceSearch places={places} label="start" selected={originPlace||{name:'My location'}} api={api} Button={Button} styles={styles} onSelect={place=>{setOriginPlace(place);invalidateRoute();}}/>
  <Pressable accessibilityRole="button" onPress={chooseCurrentLocation}><Text style={styles.link}>{locating?'Getting your location…':'Use my location'}</Text></Pressable>
  {locating&&<Button label="Cancel location request" onPress={()=>locationAbort.current?.abort()}/>}
  {!originPlace&&!!locationError&&<Text style={styles.offline}>{locationError}</Text>}
  <Text style={styles.label}>Destination</Text><PlaceSearch places={places} label="destination" selected={destination} api={api} Button={Button} styles={styles} onSelect={place=>{setDestination(place);invalidateRoute();}}/>
  <Pressable accessibilityRole="button" accessibilityLabel="Edit saved mobility profile" onPress={()=>setTab('Settings')} style={styles.profileLink}><Text style={styles.body} numberOfLines={2}>{savedNeeds?`Your profile: ${savedNeeds}`:'Set up your mobility profile'}</Text><Text style={styles.link}>{savedNeeds?'Edit':'Add profile'}</Text></Pressable>
  <Button label={locating?'Getting location…':loading?`Finding route… ${routeElapsed}s`:'Find route'} selected disabled={!profileReady||locating||loading||recommending||startingNavigation} onPress={()=>requestRoute()} style={styles.fullButton}/>
  {route?.fallback_route?.blocked&&<Text style={styles.offline}>Reference route only: it violates your constraints. Navigation is disabled for this path.</Text>}
  {!!routeError&&<Text accessibilityRole="alert" style={styles.offline}>{routeError}</Text>}
  {mapBlock}<View style={styles.routeLegend}><View style={styles.routeLegendItem}><View style={[styles.routeLegendLine,{backgroundColor:COLORS.red}]}/><Text style={styles.caption}>Standard walking</Text></View><View style={styles.routeLegendItem}><View style={[styles.routeLegendLine,{backgroundColor:COLORS.green}]}/><Text style={styles.caption}>Your mobility route</Text></View>{hazardAvoidingRoute&&!hazardAvoidingRoute.blocked&&<View style={styles.routeLegendItem}><View style={[styles.routeLegendLine,{backgroundColor:COLORS.blue}]}/><Text style={styles.caption}>Avoids reported issue</Text></View>}</View><Text style={styles.caption}>UMD College Park · © OpenStreetMap contributors · USGS terrain</Text>
  {loading&&<View><ActivityIndicator accessibilityLabel="Finding route" color={COLORS.green}/><Text accessibilityRole="text" style={styles.caption}>Waiting for route · {routeElapsed}s · no time limit{routeElapsed>=15?'. Taking longer than expected, still waiting.':''}</Text><Button label="Cancel route request" onPress={()=>routeAbort.current?.abort()}/></View>}
  {route&&<View style={[styles.card,styles.routeCard]}><Text style={styles.eyebrow}>ROUTE OPTIONS</Text><View style={styles.routeOptionRow}><View style={[styles.routeSwatch,{backgroundColor:COLORS.red}]}/><View style={styles.routeOptionCopy}><Text style={styles.routeOptionTitle}>Standard walking</Text><Text style={styles.routeOptionMeta}>{route.walking?.blocked?'No standard route found':`${route.walking?.minutes||0} min  ·  ${route.walking?.length_m||0} m`}</Text></View></View><View style={styles.routeOptionRow}><View style={[styles.routeSwatch,{backgroundColor:COLORS.green}]}/><View style={styles.routeOptionCopy}><Text style={styles.routeOptionTitle}>Your mobility route</Text><Text style={styles.routeOptionMeta}>{route.profile_route?.blocked?'No route matches your saved needs':`${route.profile_route?.minutes} min  ·  ${route.profile_route?.length_m} m`}</Text></View></View><Button label={routeChoice==='mobility'?'Mobility route selected':'Use mobility route'} selected={routeChoice==='mobility'} disabled={!!route.profile_route?.blocked} onPress={()=>setRouteChoice('mobility')} style={styles.routeSelectButton}/></View>}
  {hazardAvoidingRoute&&<View style={styles.card}><Text style={styles.cardTitle}>Alternative avoiding reported issue</Text><Text style={styles.body}>{hazardAvoidingRoute.blocked?route.hazard_avoiding_message:`${hazardAvoidingRoute.minutes} min · ${hazardAvoidingRoute.length_m} m`}</Text>{!hazardAvoidingRoute.blocked&&<Button label={routeChoice==='avoid'?'Alternative selected':'Use this alternative'} selected={routeChoice==='avoid'} onPress={()=>setRouteChoice('avoid')}/>}</View>}
  {route?.alternatives?.length>1&&<View style={styles.card}><Text style={styles.cardTitle}>Other suitable routes</Text>{route.alternatives.slice(1).map((option,i)=><View key={i}><Text style={styles.body}>{option.reason}</Text><Button label={`Route ${i+2}: ${option.minutes} min · ${option.length_m} m`} selected={routeChoice===`alternative:${i+1}`} onPress={()=>{setRouteChoice(`alternative:${i+1}`);setMapOpen(true);}}/></View>)}<Text style={styles.caption}>{route.alternatives_note}</Text></View>}
  {!!route?.hazard_avoiding_message&&!hazardAvoidingRoute&&<View style={styles.reportNotice}><Text style={styles.body}>{route.hazard_avoiding_message}</Text></View>}
  {route&&!activeRouteData?.profile_route?.blocked&&<Button label={startingNavigation?'Starting…':routeChoice==='avoid'?'Start issue-avoiding route':'Start mobility route'} selected disabled={startingNavigation||loading} onPress={startNavigation} style={styles.fullButton}/>}
  {activeRouteReports.length>0&&<View accessibilityRole="alert" style={styles.reportWarning}><Text style={styles.reportWarningTitle}>Reported issue on the selected route</Text>{activeRouteReports.slice(0,3).map(h=><Text key={h.id} style={styles.body}>{reportDetails(h)}</Text>)}{activeRouteReports.length>3&&<Text style={styles.caption}>{activeRouteReports.length-3} more reports are marked on the map.</Text>}</View>}
  {activeAvoidedReports.length>0&&<View accessibilityRole="alert" style={styles.reportNotice}><Text style={styles.reportWarningTitle}>Reported issue on the standard route</Text>{activeAvoidedReports.slice(0,2).map(h=><Text key={h.id} style={styles.body}>{reportDetails(h)}</Text>)}</View>}
  {activeRouteData?.profile_route?.blocked&&<View style={styles.reportNotice}><Text style={styles.reportWarningTitle}>No route matches your saved needs</Text><Text style={styles.body}>{route?.walking?.points?.length>1?'The standard walking route stays visible for reference and may not meet your needs.':'No route geometry is available for this start and destination.'}</Text></View>}
  {route?.warnings?.map((warning,index)=><Text key={index} style={styles.caption}>{warning}</Text>)}
 </>;
 const reportScreen=<><Text style={styles.title}>Report a barrier</Text><Text style={styles.body}>Tap the map to mark the actual barrier. Your phone position may not be the barrier’s position.</Text><MapView style={{height:220,marginVertical:10}} initialRegion={{...(location||{latitude:38.9869,longitude:-76.9426}),latitudeDelta:.008,longitudeDelta:.008}} onPress={event=>setReportLocation(event.nativeEvent.coordinate)}>{(reportLocation||location)&&<Marker coordinate={reportLocation||location} title="Reported barrier"/>}</MapView><Button label={photo?'Retake photo':'Take a photo'} onPress={snapPhoto} style={styles.fullButton}/>{photo&&<Image source={{uri:photo}} style={styles.preview} accessibilityLabel="Photo attached to this hazard report"/>}{photo&&<><Text style={styles.body}>Optional: send this photo to OpenAI to suggest a barrier type. Review the result before submitting. AI does not measure passability or certify safety.</Text><Button label={assessing?'Assessing photo…':'Assess photo with AI'} disabled={assessing||!photoAiAvailable} onPress={assessPhoto}/>{!photoAiAvailable&&<Text style={styles.body}>Photo assessment is unavailable. You can still report the barrier manually.</Text>}</>}{assessment&&<View style={styles.card}><Text style={styles.cardTitle}>AI suggestion · unverified</Text><Text style={styles.body}>{assessment.evidence}</Text><Text style={styles.body}>Confidence: {assessment.confidence}. {assessment.uncertainties.join(' ')}</Text><Text style={styles.body}>Correct the type and severity below before sending.</Text></View>}<Text style={styles.label}>What is the hazard?</Text><View style={styles.grid}>{TYPES.map(([t,icon])=><Button key={t} label={`${icon} ${t.replaceAll('_',' ')}`} selected={hazardType===t} onPress={()=>setHazardType(t)} style={styles.gridButton}/>)}</View><Text style={styles.label}>Severity: {severity} of 5</Text><View style={styles.row}>{[1,2,3,4,5].map(n=><Button key={n} label={String(n)} selected={severity===n} onPress={()=>setSeverity(n)}/>)}</View><View style={styles.setting}><Text style={styles.body}>Path is completely closed</Text><Switch accessibilityLabel="Path completely closed" value={pathClosed} onValueChange={setPathClosed}/></View><Text style={styles.label}>Measured clear width (meters, optional)</Text><TextInput accessibilityLabel="Measured clear width" value={clearWidth} onChangeText={setClearWidth} keyboardType="decimal-pad" placeholder="Leave blank if not measured" style={styles.input}/><Text style={styles.body}>Each traveler’s preferences determine whether to avoid this barrier.</Text><TextInput accessibilityLabel="Optional hazard description" placeholder="Optional description" value={description} onChangeText={text=>{setDescription(text);setAssessment(null);}} style={[styles.input,{height:90}]} multiline/><Text style={styles.label}>Temporary? Set expiry</Text><View style={styles.row}>{[[null,'No expiry'],[1,'1 hour'],[24,'1 day'],[168,'1 week']].map(([v,label])=><Button key={String(v)} label={label} selected={expiry===v} onPress={()=>setExpiry(v)}/>)}</View><Button label="Send hazard report" selected disabled={assessing} onPress={submitHazard} style={styles.fullButton}/>
<Text style={styles.label}>Community reports</Text>
{hazards.length === 0 ? <Text style={styles.body}>No active community reports.</Text> : [...hazards].sort((a,b)=>(b.reported_at||'').localeCompare(a.reported_at||'')).map(h=><View key={h.id} style={styles.card}>
 <Text style={styles.cardTitle}>{h.hazard_type.replaceAll('_',' ')} · severity {h.severity}/5</Text>
 <Text style={styles.body}>{h.description||'No description provided.'}</Text>
 {h.photo&&<Image source={{uri:`${API_BASE_URL}/${h.photo}`}} style={styles.preview} accessibilityLabel="Community-reported barrier photo"/>}
 <Text style={styles.caption}>{h.reported_at?new Date(h.reported_at).toLocaleString():'Report time unavailable'} · unverified community report</Text>
 <Button label={`Delete ${h.hazard_type.replaceAll('_',' ')} report`} destructive onPress={()=>deleteHazard(h)} style={styles.fullButton}/>
</View>)}</>;
 const settingsScreen=<><Text style={styles.title}>Your profile</Text><Text style={styles.label}>Voice language / Idioma / भाषा</Text><View style={styles.grid}>{LANGUAGES.map(([code,label])=><Button key={code} label={label} selected={language===code} onPress={()=>chooseLanguage(code).catch(e=>setVoiceNotice(e.message))}/>)}</View>{!!voiceNotice&&<Text style={styles.offline}>{voiceNotice}</Text>}<Button label="Test voice" onPress={()=>{Speech.stop();Speech.speak(voiceWords.start,{language});}}/><Text style={styles.body}>Tell us about your condition and what makes a path difficult for you. Save it once, and edit it here anytime.</Text><Text style={styles.label}>Quick presets · tap to save</Text><View style={styles.grid}><Button label="Manual wheelchair" disabled={!profileReady||recommending} onPress={()=>applyNeeds('I use a manual wheelchair. Avoid stairs, steep slopes, rough surfaces, missing curb cuts, broken elevators, and narrow paths.','manual_wheelchair')} style={styles.gridButton}/><Button label="Power wheelchair" disabled={!profileReady||recommending} onPress={()=>applyNeeds('I use a power wheelchair. Avoid stairs, steep slopes, rough surfaces, missing curb cuts, broken elevators, and narrow paths.','power_wheelchair')} style={styles.gridButton}/><Text style={styles.caption}>More presets</Text><Button label="Crutches" disabled style={styles.gridButton}/><Button label="Cane or walker" disabled style={styles.gridButton}/><Button label="Low vision" disabled style={styles.gridButton}/><Button label="Stroller" disabled style={styles.gridButton}/></View>
 <Button label={voiceWords.dictate} onPress={()=>setVoiceMode('profile')}/>
 <TextInput accessibilityLabel="Your condition and mobility needs" placeholder="For example: I use crutches. Stairs are okay, but I cannot walk downhill and need to avoid rough paths." value={mobilityNeeds} onChangeText={text=>{setMobilityNeeds(text);setProfileMessage('');}} editable={profileReady&&!recommending} multiline maxLength={500} textAlignVertical="top" style={[styles.input,{minHeight:160,marginTop:18}]}/>
 <Button label={recommending?'Saving…':'Save profile'} selected disabled={!profileReady||recommending||!mobilityNeeds.trim()} onPress={()=>applyNeeds()} style={styles.fullButton}/>
 {!!profileMessage&&<Text accessibilityRole="alert" style={styles.body}>{profileMessage}</Text>}
 {savedNeeds&&<Text style={styles.caption}>Routes use your last saved profile. Unsaved edits do not change it.</Text>}
 {interpretation&&<View style={styles.card}><Text style={styles.cardTitle}>How we understand your needs</Text><Text style={styles.body}>{interpretation.summary||interpretation.explanation}</Text>{interpretation.notes?.map((note,index)=><Text key={index} style={styles.body}>{note}</Text>)}<Text style={styles.caption}>If this misses a need, edit the description above. A condition name alone may not tell us which paths work for you.</Text></View>}
 <View style={styles.setting}><Text style={styles.body}>Spoken directions</Text><Switch accessibilityLabel="Spoken directions" value={voice} onValueChange={v=>{setVoice(v);savePrefs('voice',v);}}/></View><View style={styles.setting}><Text style={styles.body}>Vibration cues</Text><Switch accessibilityLabel="Vibration cues" value={vibration} onValueChange={v=>{setVibration(v);savePrefs('vibration',v);}}/></View><Button label="Check connection" onPress={ping}/><Text style={styles.caption}>{apiMessage}</Text><Text style={styles.caption}>Backend: {API_BASE_URL}</Text></>;
 const displayRoute=activeRouteData?.profile_route?.blocked?route?.walking:activeRouteData?.profile_route;
 const routePoints=(displayRoute?.points||[]).map(([latitude,longitude])=>({latitude,longitude}));
 const standardRoutePoints=(route?.walking?.points||[]).map(([latitude,longitude])=>({latitude,longitude}));
 const mobilityRoutePoints=(route?.profile_route?.points||[]).map(([latitude,longitude])=>({latitude,longitude}));
 const hazardAvoidingPoints=(hazardAvoidingRoute?.points||[]).map(([latitude,longitude])=>({latitude,longitude}));
 const allRoutePoints=[...standardRoutePoints,...mobilityRoutePoints,...hazardAvoidingPoints];
 const trip=remainingTrip(routePoints,navigating?location:null,displayRoute);
 const fullScreenMap=mapOpen&&route?<Modal visible={mapOpen&&!!route} animationType="slide" onRequestClose={()=>{if(navigating)endNavigation();else setMapOpen(false);}}>
  <View style={styles.page}><MapView ref={fullMap} style={{position:"absolute",top:0,left:0,right:0,bottom:0,width:"100%",height:"100%"}} initialRegion={{...(routePoints[0]||initial),latitudeDelta:.006,longitudeDelta:.006}} showsUserLocation={permission} onLayout={()=>{if(allRoutePoints.length>1)fullMap.current?.fitToCoordinates(allRoutePoints,{edgePadding:{top:180,right:45,bottom:240,left:45},animated:false});}} onMapReady={()=>{if(allRoutePoints.length>1)fullMap.current?.fitToCoordinates(allRoutePoints,{edgePadding:{top:180,right:45,bottom:240,left:45},animated:false});}}>
   {routeChoice?.startsWith('alternative:')&&routePoints.length>1&&<Polyline coordinates={routePoints} strokeColor={COLORS.green} strokeWidth={7} zIndex={4}/>}{mobilityRoutePoints.length>1&&<Polyline coordinates={mobilityRoutePoints} strokeColor={COLORS.green} strokeWidth={10} zIndex={1}/>}{standardRoutePoints.length>1&&<Polyline coordinates={standardRoutePoints} strokeColor={COLORS.red} strokeWidth={4} lineDashPattern={[8,7]} zIndex={2}/>}{hazardAvoidingPoints.length>1&&hazardAvoidingRoute&&!hazardAvoidingRoute.blocked&&<Polyline coordinates={hazardAvoidingPoints} strokeColor={COLORS.blue} strokeWidth={5} zIndex={3}/>}{destination&&<Marker coordinate={{latitude:destination.lat,longitude:destination.lon}} title={destination.name}/>}{mapReports.map(h=><Marker key={`route-report-${h.id}`} coordinate={{latitude:h.lat,longitude:h.lon}} title={`${h.implicit?'Mapped':'Reported'} ${h.hazard_type?.replaceAll('_',' ')||'barrier'} · severity ${h.severity}/5`} description={issueMessage(h)} pinColor={h.severity>=4?'red':'orange'}><Callout><View style={{maxWidth:240,padding:6}}><Text accessibilityRole="header" style={styles.cardTitle}>{h.hazard_type?.replaceAll('_',' ')||'Reported barrier'} · severity {h.severity}/5</Text><Text style={styles.body}>{issueMessage(h)}</Text>{h.suggested&&<Text style={styles.caption}>Unreviewed photo suggestion: {String(h.suggested.hazard_type||'other').replaceAll('_',' ')} · severity {h.suggested.severity}. Not applied to routing.</Text>}{h.photo&&<Image source={{uri:`${API_BASE_URL}/${h.photo}`}} style={{width:210,height:130,resizeMode:'cover',marginTop:6}} accessibilityLabel="Community-reported barrier photo"/>}</View></Callout></Marker>)}
  </MapView><SafeAreaView pointerEvents="box-none" style={styles.mapOverlay}>
   <View style={styles.mapPanel}><Text style={styles.cardTitle}>{navigating?turnText:destination?.name}</Text>{navigating&&!!thenText&&<Text style={styles.body}>Next: {thenText}</Text>}{navigating&&!!trackingMessage&&<Text style={styles.caption}>{trackingMessage}</Text>}<Text style={styles.body}>{loading?`Updating your route… ${routeElapsed}s · no time limit`:navigating?(gpsLocked?'Navigation active':'Waiting for GPS…'):'Route preview'}</Text><Text style={styles.caption}>Dashed red over green: standard and mobility share this section · green: mobility only · blue: avoids a reported issue.</Text>{activeRouteData?.profile_route?.blocked&&<View accessibilityRole="alert" style={styles.reportWarning}><Text style={styles.reportWarningTitle}>Reference route only</Text><Text style={styles.body}>No route matches your saved needs. The dashed standard route may be unsuitable.</Text></View>}{activeRouteReports.length>0&&<View accessibilityRole="alert" style={styles.reportWarning}><Text style={styles.reportWarningTitle}>Possible issue on the selected route</Text><Text style={styles.body}>{reportDetails(activeRouteReports[0])}</Text></View>}{activeAvoidedReports.length>0&&<View accessibilityRole="alert" style={styles.reportNotice}><Text style={styles.reportWarningTitle}>Issue reported on the standard route</Text><Text style={styles.body}>{reportDetails(activeAvoidedReports[0])}</Text></View>}</View>
   <View style={styles.mapPanel}><Text style={styles.title}>{trip.minutes} min · {trip.distance} m</Text><Text style={styles.caption}>{navigating?'Estimated remaining':'Estimated trip'} · Conditions may be unassessed</Text>
   {navigating&&<Button label={voiceWords.repeat} onPress={repeatDirection}/>}
   {loading&&<Button label="Cancel route request" onPress={()=>routeAbort.current?.abort()}/>}<View style={styles.row}><Button label="Recenter" onPress={()=>{if(location)fullMap.current?.animateToRegion({...location,latitudeDelta:.004,longitudeDelta:.004},500);}}/>{activeRouteData?.profile_route?.blocked?<Button label="Close map" onPress={()=>setMapOpen(false)}/>:navigating?<Button label={voice?'Mute':'Unmute'} onPress={()=>{setVoice(!voice);savePrefs('voice',!voice);if(voice)Speech.stop();else Speech.speak(turnText,{language:preferences.current.language});}}/>:<Button label={startingNavigation?'Starting…':'Start'} selected disabled={startingNavigation||loading} onPress={startNavigation}/>}<Button label={navigating?'End trip':'Back'} onPress={()=>{if(navigating)endNavigation();else setMapOpen(false);}}/></View><Text style={styles.caption}>© OpenStreetMap contributors · USGS terrain</Text></View>
  </SafeAreaView></View>
 </Modal>:null;
 const content=tab==='Navigate'?navScreen:tab==='Report'?reportScreen:settingsScreen;
 return <View style={styles.page}><StatusBar barStyle="dark-content"/>{voiceMode&&<VoiceAssistant mode={voiceMode} language={language} api={api} Button={Button} styles={styles} onClose={()=>setVoiceMode(null)} onTrip={voiceTrip} onProfile={text=>{setMobilityNeeds(text.slice(0,500));setProfileMessage('Review your dictation, then save your profile.');setVoiceMode(null);setTab('Settings');}}/>}{fullScreenMap}<ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">{content}</ScrollView><View style={styles.tabs}>{['Navigate','Report','Settings'].map(t=><Pressable key={t} accessibilityRole="tab" accessibilityLabel={`${t} tab`} accessibilityState={{selected:tab===t}} onPress={()=>setTab(t)} style={styles.tab}><Text style={[styles.tabText,tab===t&&styles.tabActive]}>{t}</Text></Pressable>)}</View></View>;
}

const styles=StyleSheet.create({
 link:{color:COLORS.green,fontSize:16,fontWeight:'800',paddingVertical:10},
 caption:{fontSize:13,lineHeight:19,color:COLORS.muted,marginVertical:5},
 eyebrow:{fontSize:11,fontWeight:'900',letterSpacing:1.4,color:COLORS.green,marginBottom:5},
 subtitle:{fontSize:15,lineHeight:22,color:COLORS.muted,marginTop:-3,marginBottom:12},
 navHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:4},
 profileLink:{marginTop:14,padding:16,borderRadius:16,backgroundColor:'#e6f3ed',borderWidth:1,borderColor:'#d5e9df'},
 routeLegend:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8,marginTop:9},
 routeLegendItem:{flexDirection:'row',alignItems:'center',marginRight:8},
 routeLegendLine:{width:22,height:4,borderRadius:2,marginRight:5},
 mapOverlay:{flex:1,justifyContent:'space-between',padding:16},
 mapPanel:{backgroundColor:'white',padding:17,borderRadius:20,marginVertical:12,shadowColor:'#122a36',shadowOpacity:.12,shadowRadius:16,elevation:6,borderWidth:1,borderColor:'#e8efec'},
 reportWarning:{backgroundColor:'#fff0ed',borderColor:'#f2c4bb',borderWidth:1,borderRadius:14,padding:14,marginVertical:8},
 reportNotice:{backgroundColor:'#fff7e8',borderColor:'#f0d7a4',borderWidth:1,borderRadius:14,padding:14,marginVertical:8},
 reportWarningTitle:{fontSize:16,fontWeight:'900',color:'#9a3326',marginBottom:4},
 page:{flex:1,backgroundColor:COLORS.bg},
 scroll:{paddingHorizontal:18,paddingTop:34,paddingBottom:30},
 title:{fontSize:30,fontWeight:'900',letterSpacing:-.8,color:COLORS.ink},
 label:{fontSize:17,fontWeight:'800',letterSpacing:-.2,color:COLORS.ink,marginTop:19,marginBottom:8},
 body:{fontSize:16,color:COLORS.ink,lineHeight:24},
 row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginVertical:7},
 statusPill:{flexDirection:'row',alignItems:'center',gap:7,borderRadius:999,paddingHorizontal:12,paddingVertical:8},
 status:{fontSize:13,fontWeight:'800'},
 statusOnline:{backgroundColor:'#e4f4ed'},statusOffline:{backgroundColor:'#fff0ed'},
 statusDot:{width:8,height:8,borderRadius:4},dotOnline:{backgroundColor:COLORS.green},dotOffline:{backgroundColor:COLORS.red},
 good:{color:COLORS.green},bad:{color:COLORS.red},
 offline:{backgroundColor:'#fff0ed',color:'#9a3326',padding:14,borderRadius:14,fontSize:15,lineHeight:22,marginVertical:8},
 input:{minHeight:52,borderWidth:1.5,borderColor:COLORS.line,borderRadius:14,paddingHorizontal:15,paddingVertical:12,backgroundColor:'white',fontSize:17,color:COLORS.ink},
 placeRow:{maxHeight:56,marginVertical:4},
 button:{minHeight:50,minWidth:48,paddingHorizontal:16,paddingVertical:13,borderRadius:14,borderWidth:1.5,borderColor:COLORS.line,backgroundColor:'white',alignItems:'center',justifyContent:'center',marginRight:7,marginVertical:4},
 selected:{backgroundColor:COLORS.green,borderColor:COLORS.green},
 buttonText:{fontSize:15,fontWeight:'700',color:COLORS.ink},
 selectedText:{color:'white'},
 destructiveButton:{borderColor:COLORS.red,backgroundColor:'#fff8f7'},destructiveButtonText:{color:COLORS.red,fontWeight:'800'},
 mapWrap:{height:300,marginTop:12,overflow:'hidden',borderRadius:20,borderWidth:1,borderColor:'#e2ebe6',elevation:3},map:{flex:1},
 card:{backgroundColor:'white',padding:18,marginVertical:11,borderRadius:20,borderWidth:1,borderColor:'#e6eeea',gap:7,shadowColor:'#122a36',shadowOpacity:.05,shadowRadius:12,elevation:2},
 routeCard:{padding:18,gap:12},routeOptionRow:{flexDirection:'row',alignItems:'center',gap:12},routeSwatch:{width:5,height:42,borderRadius:3},routeOptionCopy:{flex:1},routeOptionTitle:{fontSize:16,fontWeight:'800',color:COLORS.ink},routeOptionMeta:{fontSize:14,color:COLORS.muted,marginTop:3},routeSelectButton:{width:'100%',marginTop:3},
 cardTitle:{fontSize:18,fontWeight:'800',color:COLORS.ink,marginTop:5},
 fullButton:{width:'100%',minHeight:58,marginVertical:10,borderRadius:16,backgroundColor:COLORS.green,borderColor:COLORS.green},
 listLine:{fontSize:16,color:COLORS.ink,lineHeight:25,borderBottomWidth:1,borderColor:COLORS.line,paddingVertical:8},
 grid:{flexDirection:'row',flexWrap:'wrap',gap:4},gridButton:{width:'48%'},
 preview:{width:'100%',height:200,resizeMode:'cover',borderRadius:16,marginVertical:8},
 setting:{minHeight:60,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomColor:COLORS.line,borderBottomWidth:1},
 tabs:{height:68,flexDirection:'row',backgroundColor:'white',borderTopWidth:1,borderColor:'#e2ebe6',paddingBottom:3},
 tab:{flex:1,alignItems:'center',justifyContent:'center',minHeight:48},tabText:{fontSize:14,fontWeight:'700',color:COLORS.muted},tabActive:{color:COLORS.green,fontWeight:'900'}
});
export default App;
