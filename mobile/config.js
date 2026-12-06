import Constants from "expo-constants";

// The backend URL comes from EXPO_PUBLIC_API_URL (see .env.example and the README).
// A phone cannot reach "localhost": use the laptop's LAN IP, or an ngrok HTTPS URL on
// networks that block device-to-device traffic.
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || Constants.expoConfig?.extra?.apiUrl || "";
