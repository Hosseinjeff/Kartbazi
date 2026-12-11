// Android app checks: the project has to line up with the rest of the game
// (one public/ site, the table's microphone, one address to change), and the
// APK has to be built by GitHub Actions because this machine has no shell.
// This reads the files only; the APK itself is built on GitHub Actions.
// Run with: node test/android.test.js

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const manifest = read('android/app/src/main/AndroidManifest.xml');
const activity = read('android/app/src/main/java/ir/mryamani/pasur/MainActivity.java');
const appGradle = read('android/app/build.gradle.kts');
const workflow = read('.github/workflows/android.yml');

// --- 1. the phone side: internet, microphone, one launcher entry ------------
{
  assert.match(manifest, /android\.permission\.INTERNET/, 'internet permission');
  assert.match(manifest, /android\.permission\.RECORD_AUDIO/, 'microphone for table voice');
  assert.match(manifest, /android\.permission\.MODIFY_AUDIO_SETTINGS/, 'audio routing');
  assert.match(manifest, /android:name="\.MainActivity"/, 'one activity');
  assert.match(manifest, /android\.intent\.action\.MAIN/, 'starts from the launcher');
  assert.match(manifest, /android:icon="@drawable\/ic_launcher"/, 'launcher icon is linked');
  assert.match(manifest, /android:supportsRtl="true"/, 'Persian layout is right-to-left');
  assert.match(manifest, /android:windowSoftInputMode="adjustResize"/, 'typing does not cover the table');
}

// --- 2. the WebView: the same public/ site, not a second copy of the game ----
{
  assert.match(activity, /setJavaScriptEnabled\(true\)/, 'the game is JavaScript');
  assert.match(activity, /setDomStorageEnabled\(true\)/, 'name, coins and settings are kept');
  assert.match(activity, /setMediaPlaybackRequiresUserGesture\(false\)/, 'table audio plays');
  assert.match(activity, /RESOURCE_AUDIO_CAPTURE/, 'voice asks for the microphone only');
  assert.match(activity, /Manifest\.permission\.RECORD_AUDIO/, 'phone permission is requested');
  assert.match(activity, /BuildConfig\.SITE_URL/, 'the address comes from the build');
  assert.match(activity, /shouldOverrideUrlLoading/, 'other sites open in the browser');
  assert.doesNotMatch(activity, /loadDataWithBaseURL|file:\/\/\/android_asset/,
    'the pages come from the server, not a frozen copy');
}

// --- 3. the build: one namespace, one address, a readable APK name ----------
{
  const namespace = appGradle.match(/namespace = "([^"]+)"/);
  assert.ok(namespace, 'namespace is set');
  assert.match(activity, new RegExp(`^package ${namespace[1].replace(/\./g, '\\.')};`, 'm'),
    'the activity is in the build namespace');
  assert.match(appGradle, /buildConfigField\("String", "SITE_URL"/, 'SITE_URL is a build field');
  assert.match(appGradle, /-PpasurSiteUrl/, 'the address can be passed at build time');
  assert.match(appGradle, /buildFeatures\s*\{\s*buildConfig = true/, 'BuildConfig is generated');
}

// --- 4. the workflow: builds the APK and leaves it as an artifact ----------
{
  assert.match(workflow, /gradle assembleDebug/, 'the debug APK is built there');
  assert.match(workflow, /actions\/upload-artifact@v4/, 'the APK is attached to the run');
  assert.match(workflow, /path: pasur-shelem-hokm\.apk/, 'the APK keeps a readable name');
  assert.match(workflow, /workflow_dispatch/, 'the address can be changed by hand');
}

console.log('android OK: WebView shell, microphone, one address, APK on GitHub Actions');
