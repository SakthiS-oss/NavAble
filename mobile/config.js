// Set this to the laptop's Wi-Fi IPv4 address so a phone on the same network can reach it.
// For campus networks, point it to an ngrok HTTPS URL while Expo runs with --tunnel.
export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://10.172.74.198:8000'
