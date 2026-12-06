import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { File } from "expo-file-system";
import * as Speech from "expo-speech";

import { choiceNumber, isMyLocation, words } from "../lib/voiceLanguage";
import VoiceAssistantView from "./VoiceAssistantView";

// A recording counts as speech above this level (dBFS).
const SPEECH_LEVEL_DB = -38;
// After speech, this much silence ends the answer.
const END_OF_ANSWER_SILENCE_MS = 1800;
const METER_POLL_MS = 200;
const MAX_PLACE_CHOICES = 3;
const YES = /^(yes|yeah|confirm|ok|okay|sí|si|oui|हाँ|हां|是|确认|نعم|موافق)[.!।。\s]*$/i;

function erase(uri) {
  try {
    if (uri) new File(uri).delete();
  } catch {
    // The recording may already be gone; nothing else to clean up.
  }
}

// A spoken conversation that collects a trip (start and destination) or a profile
// description. Recording starts only after a spoken question ends; silence ends each answer.
export default function VoiceAssistant({ mode, language, api, onClose, onTrip, onProfile }) {
  const w = words(language);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const firstStage = mode === "profile" ? "profile" : "start";
  const firstQuestion = mode === "profile" ? w.profile : w.start;
  // intro -> prompt -> recording -> processing -> (review | ready | error)
  const [phase, setPhase] = useState("intro");
  const [question, setQuestion] = useState(firstQuestion);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");
  const [choices, setChoices] = useState([]);
  const [summary, setSummary] = useState(null);
  const active = useRef(true);
  const busy = useRef(false);
  // profile | start | end | confirm
  const stage = useRef(firstStage);
  const trip = useRef({});
  const options = useRef([]);
  const poll = useRef(null);
  const abort = useRef(null);
  const heard = useRef(false);
  const lastSound = useRef(0);
  // Incremented whenever a new question is asked so stale "done speaking" callbacks are ignored.
  const promptId = useRef(0);
  const handler = useRef(null);
  const finisher = useRef(null);

  const fail = (e) => {
    if (active.current) {
      setError(e.message || "Voice input unavailable. Please try typing.");
      setPhase("error");
    }
  };
  async function close() {
    active.current = false;
    promptId.current++;
    clearInterval(poll.current);
    abort.current?.abort();
    await Speech.stop();
    try {
      await recorder.stop();
      erase(recorder.uri);
    } catch {
      // Not recording.
    }
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    onClose();
  }
  async function listen() {
    if (!active.current || busy.current) return;
    busy.current = true;
    promptId.current++;
    setError("");
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error("Allow microphone access to use voice input.");
      await Speech.stop();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (!active.current) return;
      await recorder.prepareToRecordAsync();
      if (!active.current) {
        await recorder.stop();
        erase(recorder.uri);
        return;
      }
      recorder.record();
      heard.current = false;
      lastSound.current = Date.now();
      setPhase("recording");
      poll.current = setInterval(() => {
        try {
          const state = recorder.getStatus();
          if (typeof state.metering === "number" && state.metering > SPEECH_LEVEL_DB) {
            heard.current = true;
            lastSound.current = Date.now();
          }
          const silentFor = Date.now() - lastSound.current;
          if (heard.current && silentFor > END_OF_ANSWER_SILENCE_MS) finisher.current?.();
        } catch {
          // The recorder can be torn down between polls.
        }
      }, METER_POLL_MS);
    } catch (e) {
      fail(e);
    } finally {
      busy.current = false;
    }
  }
  async function ask(text) {
    const id = ++promptId.current;
    setQuestion(text);
    setPhase("prompt");
    setError("");
    await Speech.stop();
    if (!active.current) return;
    Speech.speak(text, {
      language,
      onDone: () => {
        if (active.current && id === promptId.current) listen();
      },
      onError: () => {
        if (active.current) setPhase("ready");
      },
    });
  }
  async function finish() {
    if (busy.current) return;
    busy.current = true;
    clearInterval(poll.current);
    setPhase("processing");
    let uri;
    try {
      await recorder.stop();
      uri = recorder.uri;
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (!active.current) return;
      const form = new FormData();
      form.append("audio", { uri, name: "speech.m4a", type: "audio/mp4" });
      abort.current = new AbortController();
      const result = await api("/voice/transcribe", {
        method: "POST",
        body: form,
        signal: abort.current.signal,
      });
      if (!active.current) return;
      setTranscript(result.text);
      busy.current = false;
      await handler.current(result.text);
    } catch (e) {
      fail(e);
    } finally {
      erase(uri);
      busy.current = false;
    }
  }
  finisher.current = finish;
  async function selectChoice(place) {
    promptId.current++;
    clearInterval(poll.current);
    await Speech.stop();
    try {
      if (recorder.getStatus().isRecording) {
        await recorder.stop();
        erase(recorder.uri);
      }
    } catch {
      // Not recording.
    }
    await setAudioModeAsync({ allowsRecording: false });
    options.current = [];
    await selected(place);
  }
  async function selected(place) {
    if (stage.current === "start") {
      trip.current.start = place;
      stage.current = "end";
      setChoices([]);
      await ask(w.end);
    } else {
      trip.current.end = place;
      setChoices([]);
      setSummary({ ...trip.current });
      stage.current = "confirm";
      await ask(`${trip.current.start?.name || w.myLocation}. ${place.name}. ${w.confirm}?`);
    }
  }
  handler.current = async (text) => {
    if (stage.current === "profile") {
      setPhase("review");
      return;
    }
    if (stage.current === "confirm") {
      const answer = text.trim();
      if (YES.test(answer) || answer.toLowerCase() === w.confirm.toLowerCase()) {
        onTrip(trip.current);
        return;
      }
      setPhase("review");
      setError("Review the places below, then confirm or try again.");
      return;
    }
    if (stage.current === "start" && isMyLocation(text)) {
      await selected(null);
      return;
    }
    if (options.current.length) {
      const n = choiceNumber(text);
      if (n >= 0 && options.current[n]) {
        const pick = options.current[n];
        options.current = [];
        await selected(pick);
        return;
      }
    }
    setPhase("processing");
    abort.current = new AbortController();
    const results = await api(`/places/search?q=${encodeURIComponent(text.trim())}`, {
      signal: abort.current.signal,
    });
    if (!active.current) return;
    const picks = results.slice(0, MAX_PLACE_CHOICES);
    options.current = picks;
    setChoices(picks);
    if (!picks.length) {
      setError("No matching places. Say another name or type it.");
      setPhase("ready");
      return;
    }
    // Never silently choose the first geocoder match.
    await ask(
      `${w.choose}. ${picks.map((p, i) => `${i + 1}. ${p.name}`).join(". ")}. ${w.chooseNumber}`,
    );
  };
  useEffect(() => {
    active.current = true;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") close();
    });
    return () => {
      active.current = false;
      promptId.current++;
      clearInterval(poll.current);
      abort.current?.abort();
      subscription.remove();
      Speech.stop();
      try {
        recorder
          .stop()
          .then(() => erase(recorder.uri))
          .catch(() => {});
      } catch {
        // Not recording.
      }
      setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    };
  }, []);
  function retry() {
    options.current = [];
    setChoices([]);
    setSummary(null);
    stage.current = firstStage;
    ask(firstQuestion);
  }

  return (
    <VoiceAssistantView
      mode={mode}
      words={w}
      phase={phase}
      question={question}
      transcript={transcript}
      onTranscriptChange={setTranscript}
      choices={choices}
      summary={summary}
      error={error}
      onStart={() => ask(question)}
      onListen={listen}
      onFinish={finish}
      onChoose={(place) => selectChoice(place).catch(fail)}
      onConfirmTrip={() => onTrip(trip.current)}
      onUseProfile={() => onProfile(transcript.trim())}
      onRetry={retry}
      onClose={close}
    />
  );
}
