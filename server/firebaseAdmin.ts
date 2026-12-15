import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId?: string;
}

let cachedAdminApp: App | null = null;

function getFirebaseAdminApp(): App {
  if (cachedAdminApp) return cachedAdminApp;

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('Firebase configuration file is missing.');
  }

  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  const projectId = parsed.projectId?.trim();

  if (!projectId || projectId === 'remixed-project-id') {
    throw new Error('Firebase project is not provisioned yet.');
  }

  cachedAdminApp = getApps().length ? getApp() : initializeApp({ projectId });
  return cachedAdminApp;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const app = getFirebaseAdminApp();
  return getAuth(app).verifyIdToken(idToken);
}
