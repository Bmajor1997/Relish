set -euo pipefail
python3 security/snap_variant.py "$1"
top=$PWD; cd apps/mobile; npm ci --ignore-scripts
mkdir -p /tmp/out/assets
NODE_ENV=production npx expo export:embed --platform android --dev false --reset-cache --entry-file node_modules/expo-router/entry.js --bundle-output /tmp/out/index.js --assets-dest /tmp/out/res
hermesc=$(find node_modules -path '*linux64-bin/hermesc' | head -1); chmod +x "$hermesc"
"$hermesc" -emit-binary -O -out /tmp/out/assets/index.android.bundle /tmp/out/index.js -w
grep -c "SNAP" /tmp/out/index.js; grep -ac "SNAP" /tmp/out/assets/index.android.bundle
cd /tmp/out; cp "$top/probe.apk" a.apk; zip -d a.apk 'META-INF/*.SF' 'META-INF/*.RSA' || true
unzip -l a.apk | grep -i bundle; zip -0 a.apk assets/index.android.bundle; unzip -l a.apk | grep -i bundle
bt=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$bt/zipalign" -f -P 16 4 a.apk b.apk
keytool -genkeypair -keystore k.jks -storepass android -keypass android -alias a -dname CN=probe -keyalg RSA -validity 100
"$bt/apksigner" sign --ks k.jks --ks-pass pass:android --out "$top/probe.apk" b.apk
