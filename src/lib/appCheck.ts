import { Capacitor, registerPlugin } from '@capacitor/core';
import { CustomProvider, ReCaptchaEnterpriseProvider, initializeAppCheck } from 'firebase/app-check';
import type { FirebaseApp } from 'firebase/app';

const nativeCheck = registerPlugin<{
  getToken(options: { projectId: string }): Promise<{ token: string; expireTimeMillis: number }>;
}>('WalletAppCheck');

/** App Check is opt-in until the matching providers are registered in Firebase. */
export function configureAppCheck(app: FirebaseApp): void {
  const platform = Capacitor.getPlatform();
  if (platform === 'android' && import.meta.env.VITE_ANDROID_APP_CHECK_ENABLED === 'true') {
    const projectId = app.options.projectId;
    if (!projectId) throw new Error('Firebase project ID is required for App Check.');
    initializeAppCheck(app, {
      provider: new CustomProvider({ getToken: () => nativeCheck.getToken({ projectId }) }),
      isTokenAutoRefreshEnabled: true,
    });
  } else if (platform === 'web' && import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }
}
