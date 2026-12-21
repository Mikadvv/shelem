const origin =
  typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://shelem.ccmaker.ir';

export const APP_CONFIG = {
  API_BASE_URL: origin,
  WEB_APP_URL: origin,
  PACKAGE_NAME: 'com.shelem.live',
  ENABLE_GOOGLE_AUTH: false,
  ENABLE_APPLOVIN_ADS: false,
  GOOGLE_WEB_CLIENT_ID: '',
  APPLOVIN_REWARDED_AD_UNIT_ID: '',
} as const;
