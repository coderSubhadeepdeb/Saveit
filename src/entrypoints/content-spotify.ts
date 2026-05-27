

export default defineContentScript({
  matches: ['https://open.spotify.com/*'],
  main() {
    // Listen for requests coming from the background script
    browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'scrape_metadata') {
        const titleEl = document.querySelector('[data-testid="now-playing-widget"] [data-testid="context-item-link"]');
        const artistEl = document.querySelector('[data-testid="now-playing-widget"] [data-testid="track-info-artists"]');
        const imgEl = document.querySelector('[data-testid="now-playing-widget"] img[data-testid="cover-art-image"]') || 
                       document.querySelector('[data-testid="now-playing-widget"] img');
        
        const title = titleEl?.textContent?.trim() || '';
        const artist = artistEl?.textContent?.trim() || '';
        const artwork = imgEl?.getAttribute('src') || '';

        // Spotify play/pause button changes its aria-label to 'Pause' when playing
        const playPauseBtn = document.querySelector('[data-testid="control-button-playpause"]');
        const ariaLabel = playPauseBtn?.getAttribute('aria-label');
        const isPlaying = ariaLabel === 'Pause' || ariaLabel?.toLowerCase().includes('pause') || false;

        sendResponse({ 
          title, 
          artist, 
          artwork,
          isPlaying,
          platform: 'spotify' 
        });
      }
    });
  },
});