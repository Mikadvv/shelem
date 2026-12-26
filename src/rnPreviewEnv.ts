const origin =
  typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://shelem.ccmaker.ir';

export const APP_CONFIG = {
  API_BASE_URL: origin,
  WEB_APP_URL: origin,
  PACKAGE_NAME: 'com.shelem.live',
  APP_VERSION_NAME: '1.0.10',
  APP_VERSION_CODE: 14,
  ENABLE_GOOGLE_AUTH: false,
  ENABLE_APPLOVIN_ADS: false,
  GOOGLE_WEB_CLIENT_ID: '',
  APPLOVIN_REWARDED_AD_UNIT_ID: '',
} as const;
