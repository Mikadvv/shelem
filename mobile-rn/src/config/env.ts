/**
 * Central runtime configuration.
 *
 * On the web build every endpoint (REST, WebSocket, assets, share links) follows the
 * origin the page was served from, so the app works identically over the public
 * domain, the bare server IP (https://40.233.70.119) or a fallback hostname without
 * rebuilding. The native Android build keeps using the production domain.
 */
function resolveWebOrigin(): string | null {
  try {
    if (
      typeof window !== 'undefined' &&
      window.location &&
      typeof window.location.origin === 'string' &&
      /^https?:$/.test(window.location.protocol || '')
    ) {
      return window.location.origin;
    }
  } catch {
    // ignore — non-browser runtime
  }
  return null;
}

const WEB_ORIGIN = resolveWebOrigin();
const DEFAULT_ORIGIN = 'https://shelem.ccmaker.ir';

export const APP_CONFIG = {
  API_BASE_URL: WEB_ORIGIN || DEFAULT_ORIGIN,
  WEB_APP_URL: WEB_ORIGIN || DEFAULT_ORIGIN,
  PACKAGE_NAME: 'com.shelem.live',
  // Unified pre-launch version (all platforms share the same version name).
  APP_VERSION_NAME: '1.0.10',
  APP_VERSION_CODE: 14,
  // Deferred until sister sets up Google Cloud Console & AppLovin MAX accounts:
  ENABLE_GOOGLE_AUTH: false,
  ENABLE_APPLOVIN_ADS: false,
  GOOGLE_WEB_CLIENT_ID: '',
  APPLOVIN_REWARDED_AD_UNIT_ID: '',
} as const;
