import type { OAuthClient } from '@mosaic-home/ha-client';

/**
 * OAuth client identity shown on Home Assistant's login page. Home Assistant accepts the redirect
 * without fetching anything because it is on the same host as the client id, and the app catches the
 * redirect inside its login window, so the page itself is never loaded during login. The static site
 * in /site (published at this address) only describes the app; it holds no user data.
 */
export const OAUTH_CLIENT: OAuthClient = {
  clientId: 'https://mosaic-home.github.io/mosaic-home-assistant-widgets/',
  redirectUri: 'https://mosaic-home.github.io/mosaic-home-assistant-widgets/auth/callback',
};

export const APP_VERSION = '0.3.0';

export const SOURCE_URL = 'https://github.com/mosaic-home/mosaic-home-assistant-widgets';
export const PRIVACY_URL = 'https://mosaic-home.github.io/mosaic-home-assistant-widgets/privacy.html';
