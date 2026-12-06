import {
  ActivityIndicator,
  Modal,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import useTheme from "../hooks/useTheme";
import Button from "./Button";

function statusText(phase, words) {
  if (phase === "recording") return words.listening;
  if (phase === "processing") return words.processing;
  return "";
}

// Presentation for VoiceAssistant. Holds no state of its own.
export default function VoiceAssistantView({
  mode,
  words,
  phase,
  question,
  transcript,
  onTranscriptChange,
  choices,
  summary,
  error,
  onStart,
  onListen,
  onFinish,
  onChoose,
  onConfirmTrip,
  onUseProfile,
  onRetry,
  onClose,
}) {
  const { styles } = useTheme();
  const working = phase === "processing" || phase === "recording";
  const waiting = working || phase === "prompt";

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.page}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{mode === "profile" ? words.dictate : words.voice}</Text>
          <Text style={styles.body}>{question}</Text>

          {phase === "intro" ? (
            <>
              <Text style={styles.body}>
                Voice input sends each recording to OpenAI through NavAble for transcription.
                NavAble does not store recordings. Continue to allow microphone access. Spoken
                output on iPhone needs Silent Mode off.
              </Text>
              <Button label={words.listen} icon="microphone" selected onPress={onStart} />
            </>
          ) : (
            <>
              {phase === "processing" && <ActivityIndicator />}
              <Text accessibilityLiveRegion="polite" style={styles.caption}>
                {statusText(phase, words)}
              </Text>
              {phase === "recording" && (
                <Button label={words.finish} icon="stop" selected onPress={onFinish} />
              )}
              {phase !== "recording" && phase !== "processing" && (
                <Button label={words.listen} icon="microphone" onPress={onListen} />
              )}
              {!!transcript && (
                <TextInput
                  accessibilityLabel="Recognized speech"
                  multiline
                  value={transcript}
                  onChangeText={onTranscriptChange}
                  style={styles.input}
                />
              )}
              {choices.map((place, i) => (
                <Button
                  key={place.id || `${i}:${place.name}`}
                  label={`${i + 1}. ${place.name}`}
                  disabled={phase === "processing"}
                  onPress={() => onChoose(place)}
                />
              ))}
              {summary && !waiting && (
                <View style={styles.card}>
                  <Text style={styles.body}>
                    {summary.start?.name || words.myLocation} → {summary.end?.name}
                  </Text>
                  <Button label={words.confirm} selected onPress={onConfirmTrip} />
                </View>
              )}
              {mode === "profile" && phase === "review" && (
                <Button
                  label={words.useProfile}
                  selected
                  disabled={!transcript.trim()}
                  onPress={onUseProfile}
                />
              )}
              {!!error && (
                <Text accessibilityRole="alert" style={styles.offline}>
                  {error}
                </Text>
              )}
              {!working && <Button label={words.retry} onPress={onRetry} />}
            </>
          )}
          <Button label={words.cancel} onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
