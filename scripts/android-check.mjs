#!/usr/bin/env node
/**
 * Static invariants for the Capacitor Android wrapper, foreground location service,
 * release signing setup, web release notice, and hardened GitHub Actions workflow.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

function readText(file) {
  if (!existsSync(file)) {
    failures.push(`Missing required file: ${file}`);
    return '';
  }
  return readFileSync(file, 'utf8');
}

function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

// 1. capacitor.config.ts invariants
const capConfig = readText('capacitor.config.ts');
if (capConfig) {
  check(/appId:\s*'ph\.landas\.app'/.test(capConfig), 'capacitor.config.ts must set appId to ph.landas.app');
  check(/webDir:\s*'android\/shell'/.test(capConfig), 'capacitor.config.ts must set webDir to android/shell');
  check(/allowMixedContent:\s*false/.test(capConfig), 'capacitor.config.ts must set allowMixedContent: false');
  check(
    /webContentsDebuggingEnabled:\s*false/.test(capConfig),
    'capacitor.config.ts must set webContentsDebuggingEnabled: false',
  );
  check(
    [...capConfig.matchAll(/\burl\s*:\s*(\S+)/g)].map((m) => m[1]).join() === "'https://landas2.vercel.app',",
    'capacitor.config.ts must open the live site and nothing else',
  );
  check(!/allowNavigation\s*:/.test(capConfig), 'capacitor.config.ts must not let another site use the native bridge');
  check(/errorPath:\s*'index\.html'/.test(capConfig), 'capacitor.config.ts must show the bundled page when the site cannot load');
  check(!/cleartext\s*:\s*true/.test(capConfig), 'capacitor.config.ts must not enable cleartext');
}

const syncedConfigPath = 'android/app/src/main/assets/capacitor.config.json';
if (existsSync(syncedConfigPath)) {
  const synced = JSON.parse(readText(syncedConfigPath));
  check(synced.appId === 'ph.landas.app', 'Synced capacitor.config.json appId must be ph.landas.app');
  check(synced.server?.url === 'https://landas2.vercel.app', 'Synced capacitor.config.json must open the live site');
  check(!synced.server?.allowNavigation, 'Synced capacitor.config.json must not allow other sites');
  check(synced.server?.cleartext !== true, 'Synced capacitor.config.json must not set cleartext: true');
  check(
    synced.android?.webContentsDebuggingEnabled !== true,
    'Synced capacitor.config.json must not enable WebView debugging',
  );
}

// 2. .gitignore rules
const gitignore = readText('.gitignore');
if (gitignore) {
  for (const pattern of [
    'android/app/src/main/assets/public/',
    'android/capacitor-cordova-android-plugins/',
    'android/**/build/',
    'android/.gradle/',
    'android/local.properties',
    '*.jks',
    '*.keystore',
  ]) {
    check(gitignore.includes(pattern), `.gitignore must ignore ${pattern}`);
  }
}

// 3. AndroidManifest.xml invariants
const manifest = readText('android/app/src/main/AndroidManifest.xml');
if (manifest) {
  for (const perm of [
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_LOCATION',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.VIBRATE',
    'android.permission.WAKE_LOCK',
  ]) {
    check(manifest.includes(perm), `AndroidManifest.xml missing permission ${perm}`);
  }
  check(
    !manifest.includes('ACCESS_BACKGROUND_LOCATION'),
    'AndroidManifest.xml must not request ACCESS_BACKGROUND_LOCATION',
  );
  check(manifest.includes('android:allowBackup="false"'), 'AndroidManifest.xml must set android:allowBackup="false"');
  check(
    manifest.includes('android:usesCleartextTraffic="false"'),
    'AndroidManifest.xml must set android:usesCleartextTraffic="false"',
  );
  check(manifest.includes('.LandasGuidanceService'), 'AndroidManifest.xml must register .LandasGuidanceService');
  check(
    /LandasGuidanceService[\s\S]*android:exported="false"/.test(manifest) &&
      /LandasGuidanceService[\s\S]*android:foregroundServiceType="location"/.test(manifest),
    'LandasGuidanceService must set exported="false" and foregroundServiceType="location"',
  );
  check(
    manifest.includes('android.intent.action.TTS_SERVICE'),
    'AndroidManifest.xml must declare TTS_SERVICE in <queries> for Android 11+ TTS visibility',
  );
}

// 4. Native Java classes & instrumentation test
const serviceJava = readText('android/app/src/main/java/ph/landas/app/LandasGuidanceService.java');
if (serviceJava) {
  for (const token of [
    'ServiceCompat.startForeground',
    'FOREGROUND_SERVICE_TYPE_LOCATION',
    'TextToSpeech',
    'Vibrator',
    'PARTIAL_WAKE_LOCK',
    'injectLocationFix',
    'deliverPrompt',
    'speakPrompt',
    'vibratePattern',
    'LOCATION_MIN_DISTANCE_M = 0.0f',
    'locationFilter.accept',
  ]) {
    check(serviceJava.includes(token), `LandasGuidanceService.java missing ${token}`);
  }
}

const pluginJava = readText('android/app/src/main/java/ph/landas/app/LandasGuidancePlugin.java');
if (pluginJava) {
  check(pluginJava.includes('@CapacitorPlugin(') && pluginJava.includes('name = "LandasGuidance"'), 'LandasGuidancePlugin missing @CapacitorPlugin(name = "LandasGuidance")');
  for (const method of ['startGuidance', 'stopGuidance', 'speak', 'stopSpeech', 'vibrate', 'stopVibration']) {
    check(pluginJava.includes(`public void ${method}(`), `LandasGuidancePlugin.java missing @PluginMethod ${method}`);
  }
}

const mainActivityJava = readText('android/app/src/main/java/ph/landas/app/MainActivity.java');
if (mainActivityJava) {
  const regIndex = mainActivityJava.indexOf('registerPlugin(LandasGuidancePlugin.class)');
  const superIndex = mainActivityJava.indexOf('super.onCreate');
  check(
    regIndex !== -1 && superIndex !== -1 && regIndex < superIndex,
    'MainActivity.java must call registerPlugin(LandasGuidancePlugin.class) before super.onCreate',
  );
}

const testJava = readText('android/app/src/androidTest/java/ph/landas/app/ScreenOffGuidanceInstrumentedTest.java');
if (testJava) {
  for (const token of [
    'powerManager.isInteractive()',
    'LandasGuidanceService.isRunning()',
    'LandasGuidanceService.wasScreenOffDuringPrompt()',
    'LandasGuidanceService.getPromptsDelivered()',
    'LandasGuidanceService.getTtsSpokenCount()',
    'LandasGuidanceService.getVibrationCount()',
  ]) {
    check(testJava.includes(token), `ScreenOffGuidanceInstrumentedTest.java missing ${token}`);
  }
}

// 5. android/app/build.gradle signing & test runner
const appGradle = readText('android/app/build.gradle');
if (appGradle) {
  for (const envVar of [
    'ANDROID_KEYSTORE_PATH',
    'ANDROID_KEYSTORE_PASSWORD',
    'ANDROID_KEY_ALIAS',
    'ANDROID_KEY_PASSWORD',
  ]) {
    check(appGradle.includes(`System.getenv("${envVar}")`), `android/app/build.gradle must read ${envVar} from env`);
  }
  check(
    appGradle.includes('androidx.test.runner.AndroidJUnitRunner'),
    'android/app/build.gradle must configure AndroidJUnitRunner',
  );
  check(
    appGradle.includes('androidx.test.uiautomator:uiautomator'),
    'android/app/build.gradle must include uiautomator test dependency',
  );
  check(
    !/storePassword\s+["']|keyPassword\s+["']/.test(appGradle),
    'android/app/build.gradle must not contain hardcoded signing passwords',
  );
}

// 6. No keystores on disk or tracked generated web assets in git
const allAndroidFiles = walkFiles('android');
for (const file of allAndroidFiles) {
  if (/\.(jks|keystore)$/i.test(file)) {
    failures.push(`Keystore file must not be in workspace: ${file}`);
  }
}
if (existsSync('.git')) {
  const trackedAssets = execFileSync(
    'git',
    ['ls-files', '--', 'android/app/src/main/assets/public', '*.jks', '*.keystore'],
    { encoding: 'utf8' },
  ).trim();
  check(!trackedAssets, `Generated assets or keystores must not be tracked in git:\n${trackedAssets}`);
}

// 7. Hardened GitHub Actions android.yml workflow
const workflow = readText('.github/workflows/android.yml');
if (workflow) {
  check(/^\s*permissions:\s*\{\s*\}/m.test(workflow), '.github/workflows/android.yml must declare top-level permissions: {}');
  check(workflow.includes('persist-credentials: false'), '.github/workflows/android.yml must set persist-credentials: false');
  check(workflow.includes('npm run android:check'), '.github/workflows/android.yml must run npm run android:check');
  check(workflow.includes('assembleRelease'), '.github/workflows/android.yml must build release APK');
  check(workflow.includes('apksigner'), '.github/workflows/android.yml must verify APK with apksigner');
  check(workflow.includes('testDebugUnitTest'), '.github/workflows/android.yml must run the Java unit tests');
  check(workflow.includes('bash scripts/android-emulator-test.sh'), '.github/workflows/android.yml must run the emulator tests');
  const emulator = readText('scripts/android-emulator-test.sh');
  for (const token of ['run ScreenOffGuidanceInstrumentedTest', 'run LiveSiteInstrumentedTest#', 'grep -q "OK ("']) {
    check(emulator.includes(token), `scripts/android-emulator-test.sh missing ${token}`);
  }
  check(workflow.includes('gh release'), '.github/workflows/android.yml must publish to GitHub Releases');

  const usesLines = [...workflow.matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1]);
  check(usesLines.length >= 6, 'android.yml must include expected GitHub Actions steps');
  for (const ref of usesLines) {
    check(/@[0-9a-f]{40}$/.test(ref), `Action in android.yml must be pinned to a 40-char SHA: ${ref}`);
  }
}

// 8. Web release notice in WalkOptions.tsx
const walkOptions = readText('src/guidance/WalkOptions.tsx');
if (walkOptions) {
  check(
    walkOptions.includes('https://github.com/afkDen/landas2/releases'),
    'src/guidance/WalkOptions.tsx must link to GitHub Releases for the Android APK',
  );
  check(walkOptions.includes('isNativeAndroid'), 'src/guidance/WalkOptions.tsx must gate the notice on !isNativeAndroid()');
}

if (failures.length > 0) {
  console.error('android:check failed:');
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log('android:check ok (capacitor config, manifest, native service/plugin, gradle signing, workflow, and web notice verified)');
