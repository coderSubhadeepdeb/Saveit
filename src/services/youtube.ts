import { getGoogleToken } from './auth';

export interface YouTubePlaylist {
  id: string;
  name: string;
  description: string;
  trackCount: number;
}

export interface YouTubeTrackMatch {
  videoId: string;
  title: string;
  artist: string;
}

// Custom fetch wrapper that automatically appends Google OAuth token
async function googleFetch(endpoint: string, options: RequestInit = {}): Promise<any> {
  const token = await getGoogleToken();
  if (!token) {
    throw new Error('Google/YouTube is not authenticated.');
  }

  const url = endpoint.startsWith('http') ? endpoint : `https://www.googleapis.com/youtube/v3${endpoint}`;
  
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('Content-Type', 'application/json');

  const response = await fetch(url, { ...options, headers });

  if (response.status === 401) {
    throw new Error('Google session expired. Please reconnect.');
  }

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`YouTube API error: ${response.status} - ${errText}`);
  }

  return response.json();
}

/**
 * Fetch all playlists owned by the authenticated Google user
 */
export async function getYouTubePlaylists(): Promise<YouTubePlaylist[]> {
  let playlists: YouTubePlaylist[] = [];
  let nextPageToken: string | null = '';

  try {
    while (nextPageToken !== null) {
      const pageQuery = nextPageToken ? `&pageToken=${nextPageToken}` : '';
      const data = await googleFetch(`/playlists?part=snippet,contentDetails&mine=true&maxResults=50${pageQuery}`);
      
      const items = data.items.map((item: any) => ({
        id: item.id,
        name: item.snippet.title,
        description: item.snippet.description || '',
        trackCount: item.contentDetails?.itemCount || 0,
      }));

      playlists = [...playlists, ...items];
      nextPageToken = data.nextPageToken || null;
    }
  } catch (err) {
    console.error('Failed to get YouTube playlists:', err);
    throw err;
  }

  return playlists;
}

/**
 * Create a new YouTube playlist
 */
export async function createYouTubePlaylist(name: string): Promise<YouTubePlaylist> {
  const playlist = await googleFetch('/playlists?part=snippet,status', {
    method: 'POST',
    body: JSON.stringify({
      snippet: {
        title: name,
        description: 'Created by SyncStream Playlist Saver',
      },
      status: {
        privacyStatus: 'private',
      },
    }),
  });

  return {
    id: playlist.id,
    name: playlist.snippet.title,
    description: playlist.snippet.description || '',
    trackCount: 0,
  };
}

/**
 * Search YouTube for a music track or video by title and artist. Returns the best match.
 */
export async function searchYouTubeTrack(title: string, artist: string): Promise<YouTubeTrackMatch | null> {
  const cleanTitle = title.replace(/\(.*?\)|\d+p|official|music|video|audio|lyric|hd/gi, '').trim();
  const query = `${artist} - ${cleanTitle}`;
  
  // We query for video type, specifically looking for music uploads or audio tracks
  const data = await googleFetch(`/search?part=snippet&maxResults=5&q=${encodeURIComponent(query)}&type=video`);
  const items = data.items || [];

  if (items.length === 0) {
    return null;
  }

  return {
    videoId: items[0].id.videoId,
    title: items[0].snippet.title,
    artist: items[0].snippet.channelTitle,
  };
}

/**
 * Add a video/track (by YouTube Video ID) to a YouTube playlist
 */
export async function addTrackToYouTubePlaylist(playlistId: string, videoId: string): Promise<void> {
  await googleFetch('/playlistItems?part=snippet', {
    method: 'POST',
    body: JSON.stringify({
      snippet: {
        playlistId: playlistId,
        resourceId: {
          kind: 'youtube#video',
          videoId: videoId,
        },
      },
    }),
  });
}
