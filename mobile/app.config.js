// Expo reads this file instead of a static app.json so the backend URL can come from the
// environment. Expo loads .env and .env.local automatically when the dev server starts.
module.exports = ({ config }) => ({
  ...config,
  name: "NavAble",
  slug: "navable",
  version: "1.0.0",
  orientation: "portrait",
  // "automatic" lets the app follow the phone's light/dark setting (Settings can override).
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        "NavAble uses your location to start and update accessible campus routes.",
      NSCameraUsageDescription: "NavAble uses the camera to document campus access barriers.",
      NSMicrophoneUsageDescription:
        "NavAble uses your microphone to enter places and mobility needs by voice.",
      NSMotionUsageDescription: "NavAble uses motion sensors to measure ramp slopes.",
    },
  },
  android: {
    permissions: ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "CAMERA", "RECORD_AUDIO"],
  },
  plugins: [
    "expo-location",
    [
      "expo-image-picker",
      { cameraPermission: "NavAble uses the camera to photograph access barriers." },
    ],
    [
      "expo-audio",
      {
        microphonePermission: "Allow NavAble to listen for your spoken places and mobility needs.",
      },
    ],
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL,
  },
});
