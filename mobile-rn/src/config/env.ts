/**
 * Central Android runtime configuration.
 * Replace YOUR_SERVER_IP with your VPS IPv4 before domain/HTTPS setup,
 * then switch to https://api.yourdomain.com once TLS is configured.
 */
export const APP_CONFIG = {
  API_BASE_URL: 'https://shelem.ccmaker.ir',
  WEB_APP_URL: 'https://shelem.ccmaker.ir',
  PACKAGE_NAME: 'com.shelem.live',
  // Deferred until sister sets up Google Cloud Console & AppLovin MAX accounts:
  ENABLE_GOOGLE_AUTH: false,
  ENABLE_APPLOVIN_ADS: false,
  GOOGLE_WEB_CLIENT_ID: '',
  APPLOVIN_REWARDED_AD_UNIT_ID: '',
} as const;
