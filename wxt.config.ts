import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: 'src',
  manifest: {
    name: 'SyncStream Playlist Saver',
    version: '1.0.0',
    description: 'Save playing tracks from YouTube, YT Music, or Spotify to your personal accounts.',
    permissions: ['activeTab', 'tabs', 'storage', 'identity'],
    host_permissions: [
      'https://api.spotify.com/*',
      'https://accounts.spotify.com/*',
      'https://www.googleapis.com/*',
      'https://oauth2.googleapis.com/*'
    ],
    action: {}
  }
});
