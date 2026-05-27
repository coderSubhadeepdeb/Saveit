export default defineBackground(() => {
  // Listen for actions from the extension popup
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'get_playing_tracks') {
      getPlayingTracks()
        .then((tracks) => {
          sendResponse({ success: true, tracks });
        })
        .catch((error) => {
          console.error('Error fetching playing tracks:', error);
          sendResponse({ success: false, error: error.message });
        });
      return true; // Keep the message channel open for async response
    }
  });
});

/**
 * Query all tabs matching supported music services and request metadata
 */
async function getPlayingTracks() {
  const tabs = await browser.tabs.query({
    url: [
      'https://open.spotify.com/*',
      'https://music.youtube.com/*',
      'https://www.youtube.com/*',
    ],
  });

  const trackPromises = tabs.map(async (tab) => {
    if (tab.id === undefined) return null;
    
    try {
      // Send a message to the content script running in that specific tab
      const response = await browser.tabs.sendMessage(tab.id, { action: 'scrape_metadata' });
      
      if (response && (response.title || response.artist)) {
        return {
          tabId: tab.id,
          title: response.title || 'Unknown Track',
          artist: response.artist || 'Unknown Artist',
          artwork: response.artwork || '',
          isPlaying: response.isPlaying || false,
          platform: response.platform || 'unknown',
          audible: tab.audible || false,
          tabTitle: tab.title || '',
          url: tab.url || '',
        };
      }
    } catch (err) {
      // Content script may not be loaded yet or tab is sleeping
      console.warn(`Could not contact content script in tab ${tab.id} (${tab.url}):`, err);
    }
    return null;
  });

  const results = await Promise.all(trackPromises);
  // Filter out nulls and sort so that actively playing/audible tracks appear first
  return results
    .filter((track): track is NonNullable<typeof track> => track !== null)
    .sort((a, b) => {
      // Sort audible tracks first
      if (a.audible && !b.audible) return -1;
      if (!a.audible && b.audible) return 1;
      // Then sort playing tracks first
      if (a.isPlaying && !b.isPlaying) return -1;
      if (!a.isPlaying && b.isPlaying) return 1;
      return 0;
    });
}
