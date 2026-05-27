
export default defineContentScript({
  matches: ['https://music.youtube.com/*', 'https://www.youtube.com/*'],
  main() {
    // Listen for requests coming from the background script
    browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'scrape_metadata') {
        const isYTMusic = window.location.hostname.includes('music.youtube.com');

        let title = '';
        let artist = '';
        let artwork = '';

        if (isYTMusic) {
          // Selectors for YouTube Music player bar
          title = document.querySelector('.ytmusic-player-bar .title')?.textContent?.trim() || '';
          // Artist can contain links/divs, we get the text content and clean up extra whitespace
          const bylineEl = document.querySelector('.ytmusic-player-bar .byline');
          artist = bylineEl?.textContent?.trim().replace(/\s+/g, ' ') || '';
          
          // Get player artwork
          const imgEl = document.querySelector('.ytmusic-player-bar img');
          artwork = imgEl?.getAttribute('src') || '';
        } else {
          // Selectors for standard YouTube main site
          title = document.querySelector('#above-the-fold #title h1')?.textContent?.trim() || '';
          artist = document.querySelector('#above-the-fold #text-container yt-formatted-string')?.textContent?.trim() || '';
        }

        // Fallback: Get YouTube video ID from URL query parameters to construct artwork
        const videoId = new URLSearchParams(window.location.search).get('v') || '';
        if (!artwork && videoId) {
          artwork = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
        }

        // HTML5 video element is the definitive way to check if media is playing
        const videoEl = document.querySelector('video');
        const isPlaying = videoEl ? !videoEl.paused && !videoEl.ended && videoEl.readyState > 2 : false;

        sendResponse({
          title,
          artist,
          artwork,
          isPlaying,
          platform: isYTMusic ? 'ytmusic' : 'youtube',
          videoId
        });
      }
    });
  },
});