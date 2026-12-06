import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Modal,SafeAreaView,ScrollView,Text,TextInput,View} from 'react-native';
import {AudioModule,RecordingPresets,setAudioModeAsync,useAudioRecorder} from 'expo-audio';
import {File} from 'expo-file-system';
import * as Speech from 'expo-speech';
import {choiceNumber,isMyLocation,words} from './voiceLanguage';

// Recording starts only after a spoken question ends; silence ends each answer.
export default function VoiceAssistant({mode,language,api,onClose,onTrip,onProfile,Button,styles}){
 const w=words(language),recorder=useAudioRecorder({...RecordingPresets.HIGH_QUALITY,isMeteringEnabled:true});
 const [phase,setPhase]=useState('intro'),[question,setQuestion]=useState(mode==='profile'?w.profile:w.start),[transcript,setTranscript]=useState(''),[error,setError]=useState(''),[choices,setChoices]=useState([]),[summary,setSummary]=useState(null);
 const active=useRef(true),busy=useRef(false),stage=useRef(mode==='profile'?'profile':'start'),trip=useRef({}),options=useRef([]),poll=useRef(null),abort=useRef(null),heard=useRef(false),lastSound=useRef(0),promptId=useRef(0),handler=useRef(null),finisher=useRef(null);
 const erase=uri=>{try{if(uri)new File(uri).delete();}catch{}};
 const fail=e=>{if(active.current){setError(e.message||'Voice input unavailable. Please try typing.');setPhase('error');}};
 async function close(){
  active.current=false;promptId.current++;clearInterval(poll.current);abort.current?.abort();await Speech.stop();
  try{await recorder.stop();erase(recorder.uri);}catch{}
  await setAudioModeAsync({allowsRecording:false}).catch(()=>{});onClose();
 }
 async function listen(){
  if(!active.current||busy.current)return;
  busy.current=true;promptId.current++;setError('');
  try{
   const permission=await AudioModule.requestRecordingPermissionsAsync();if(!permission.granted)throw new Error('Allow microphone access to use voice input.');
   await Speech.stop();await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});
   if(!active.current)return;
   await recorder.prepareToRecordAsync();if(!active.current){await recorder.stop();erase(recorder.uri);return;}
   recorder.record();heard.current=false;lastSound.current=Date.now();setPhase('recording');
   poll.current=setInterval(()=>{try{const state=recorder.getStatus();if(typeof state.metering==='number'&&state.metering>-38){heard.current=true;lastSound.current=Date.now();}if(heard.current&&Date.now()-lastSound.current>1800)finisher.current?.();}catch{}},200);
  }catch(e){fail(e);}finally{busy.current=false;}
 }
 async function ask(text){
  const id=++promptId.current;setQuestion(text);setPhase('prompt');setError('');
  await Speech.stop();if(!active.current)return;
  Speech.speak(text,{language,onDone:()=>{if(active.current&&id===promptId.current)listen();},onError:()=>{if(active.current)setPhase('ready');}});
 }
 async function finish(){
  if(busy.current)return;busy.current=true;clearInterval(poll.current);setPhase('processing');
  let uri;
  try{
   await recorder.stop();uri=recorder.uri;await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true});
   if(!active.current)return;
   const form=new FormData();form.append('audio',{uri,name:'speech.m4a',type:'audio/mp4'});abort.current=new AbortController();
   const result=await api('/voice/transcribe',{method:'POST',body:form,signal:abort.current.signal});
   if(!active.current)return;setTranscript(result.text);busy.current=false;await handler.current(result.text);
  }catch(e){fail(e);}finally{erase(uri);busy.current=false;}
 }
 finisher.current=finish;
 async function selectChoice(place){
  promptId.current++;clearInterval(poll.current);await Speech.stop();
  try{if(recorder.getStatus().isRecording){await recorder.stop();erase(recorder.uri);}}catch{}
  await setAudioModeAsync({allowsRecording:false});options.current=[];await selected(place);
 }
 async function selected(place){
  if(stage.current==='start'){trip.current.start=place;stage.current='end';setChoices([]);await ask(w.end);}
  else {trip.current.end=place;setChoices([]);setSummary({...trip.current});stage.current='confirm';await ask(`${trip.current.start?.name||w.myLocation}. ${place.name}. ${w.confirm}?`);}
 }
 handler.current=async text=>{
  if(stage.current==='profile'){setPhase('review');return;}
  if(stage.current==='confirm'){
   const yes=/^(yes|yeah|confirm|ok|okay|sí|si|oui|हाँ|हां|是|确认|نعم|موافق)[.!।。\s]*$/i.test(text.trim());
   if(yes||text.trim().toLowerCase()===w.confirm.toLowerCase()){onTrip(trip.current);return;}setPhase('review');setError('Review the places below, then confirm or try again.');return;
  }
  if(stage.current==='start'&&isMyLocation(text)){await selected(null);return;}
  if(options.current.length){const n=choiceNumber(text);if(n>=0&&options.current[n]){const pick=options.current[n];options.current=[];await selected(pick);return;}}
  setPhase('processing');abort.current=new AbortController();
  const results=await api(`/places/search?q=${encodeURIComponent(text.trim())}`,{signal:abort.current.signal});if(!active.current)return;
  const picks=results.slice(0,3);options.current=picks;setChoices(picks);
  if(!picks.length){setError('No matching places. Say another name or type it.');setPhase('ready');return;}
  // Never silently choose the first geocoder match.
  await ask(`${w.choose}. ${picks.map((p,i)=>`${i+1}. ${p.name}`).join('. ')}. ${w.chooseNumber}`);
 };
 useEffect(()=>{
  active.current=true;
  const subscription=AppState.addEventListener('change',state=>{if(state!=='active')close();});
  return()=>{active.current=false;promptId.current++;clearInterval(poll.current);abort.current?.abort();subscription.remove();Speech.stop();try{recorder.stop().then(()=>erase(recorder.uri)).catch(()=>{});}catch{}setAudioModeAsync({allowsRecording:false}).catch(()=>{});};
 },[]);
 return <Modal animationType="slide" onRequestClose={close}><SafeAreaView style={styles.page}><ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
 <Text style={styles.title}>{mode==='profile'?w.dictate:w.voice}</Text><Text style={styles.body}>{question}</Text>
 {phase==='intro'?<><Text style={styles.body}>Voice input sends each recording to OpenAI through NavAble for transcription. NavAble does not store recordings. Continue to allow microphone access. Spoken output on iPhone needs Silent Mode off.</Text><Button label={w.listen} selected onPress={()=>ask(question)}/></>:<>
 {phase==='processing'&&<ActivityIndicator/>}<Text accessibilityLiveRegion="polite" style={styles.caption}>{phase==='recording'?w.listening:phase==='processing'?w.processing:''}</Text>
 {phase==='recording'?<Button label={w.finish} selected onPress={finish}/>:phase!=='processing'&&phase!=='prompt'&&<Button label={w.listen} onPress={listen}/>}
 {phase==='prompt'&&<Button label={w.listen} onPress={listen}/>}
 {!!transcript&&<TextInput accessibilityLabel="Recognized speech" multiline value={transcript} onChangeText={setTranscript} style={styles.input}/>}
 {choices.map((p,i)=><Button key={p.id||i} label={`${i+1}. ${p.name}`} disabled={phase==='processing'} onPress={()=>selectChoice(p).catch(fail)}/>)}
 {summary&&phase!=='processing'&&phase!=='recording'&&phase!=='prompt'&&<View style={styles.card}><Text style={styles.body}>{summary.start?.name||w.myLocation} → {summary.end?.name}</Text><Button label={w.confirm} selected onPress={()=>onTrip(trip.current)}/></View>}
 {mode==='profile'&&phase==='review'&&<Button label={w.useProfile} selected disabled={!transcript.trim()} onPress={()=>onProfile(transcript.trim())}/>}
 {!!error&&<Text accessibilityRole="alert" style={styles.offline}>{error}</Text>}
 {phase!=='processing'&&phase!=='recording'&&<Button label={w.retry} onPress={()=>{options.current=[];setChoices([]);setSummary(null);stage.current=mode==='profile'?'profile':'start';ask(mode==='profile'?w.profile:w.start);}}/>}
 </>}<Button label={w.cancel} onPress={close}/>
 </ScrollView></SafeAreaView></Modal>;
}
