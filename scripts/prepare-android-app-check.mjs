import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

// The Android config is optional until the app is registered for Play Integrity.
const raw = process.env.FIREBASE_ANDROID_CONFIG;
if (!raw) {
  console.log('Android App Check configuration is not supplied; leaving it disabled.');
  process.exit(0);
}
const android = JSON.parse(raw);
const web = JSON.parse(readFileSync('firebase-applet-config.json', 'utf8'));
const client = android.client?.find(c => c.client_info?.android_client_info?.package_name === 'com.smswallet.finance');
if (!web.projectId || android.project_info?.project_id !== web.projectId || !client?.client_info?.mobilesdk_app_id) {
  throw new Error('Android Firebase configuration must match the web project and package com.smswallet.finance.');
}
writeFileSync('android/app/google-services.json', raw, { mode: 0o600 });
if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, 'VITE_ANDROID_APP_CHECK_ENABLED=true\n');
console.log('Android App Check configuration prepared.');
