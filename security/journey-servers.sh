# shellcheck shell=bash
# Starts what the journeys need and makes both bundles: source security/journey-servers.sh PLATFORM HOST
# HOST is this computer, as the phone sees it. The caller defines finish, which runs before the servers stop.
platform=$1
host=$2
rm -f device-results.json
printf '{"account":"setup","plan":"free"}\n' > device-state.json
node security/device_server.mjs device-state.json > device-server.log 2>&1 &
server=$!
(cd apps/mobile && EXPO_PUBLIC_TEST_SERVER_URL=http://$host:8787 CI=1 exec npx expo start --dev-client --port 8081) > device-metro.log 2>&1 &
metro=$!
# A second bundler gives the app sign-in settings, with a stand-in for the service that checks them.
(cd apps/mobile && EXPO_PUBLIC_API_BASE_URL=http://$host:8787 EXPO_PUBLIC_TEST_AUTH_URL=http://$host:8787 \
  EXPO_PUBLIC_FIREBASE_API_KEY=stand-in EXPO_PUBLIC_FIREBASE_PROJECT_ID=relish-journeys EXPO_PUBLIC_FIREBASE_APP_ID=1:1:web:1 \
  CI=1 exec npx expo start --dev-client --port 8082) > device-metro-accounts.log 2>&1 &
accounts=$!
stop_servers() {
  finish
  kill "$server" "$metro" "$accounts" || true
}
trap stop_servers EXIT

# The first bundle takes minutes, so each is made before the app asks for it.
for port in 8081 8082; do
  for _ in $(seq 1 60); do
    curl -fsS "http://127.0.0.1:$port/status" > /dev/null 2>&1 && break
    sleep 2
  done
  bundle=$(curl -fsS -H 'expo-platform: '"$platform" -H 'accept: application/expo+json,application/json' "http://127.0.0.1:$port/" |
    python3 -c 'import json, sys; print(json.load(sys.stdin)["launchAsset"]["url"])')
  curl -fsS --max-time 600 "$bundle" -o /dev/null
done
grep -q ready device-server.log
