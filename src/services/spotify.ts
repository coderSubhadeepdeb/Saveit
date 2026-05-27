import { getSpotifyToken } from './auth';

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description: string;
  trackCount: number;
}

export interface SpotifyTrackMatch {
  uri: string;
  title: string;
  artist: string;
}

// Custom fetch wrapper that automatically appends Spotify Auth token
async function spotifyFetch(endpoint: string, options: RequestInit = {}): Promise<any> {
  const token = await getSpotifyToken();
  if (!token) {
    throw new Error('Spotify is not authenticated.');
  }

  const url = endpoint.startsWith('http') ? endpoint : `https://api.spotify.com/v1${endpoint}`;
  
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('Content-Type', 'application/json');

  const response = await fetch(url, { ...options, headers });

  if (response.status === 401) {
    throw new Error('Spotify session expired. Please reconnect.');
  }

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Spotify API error: ${response.status} - ${errText}`);
  }

  // Some endpoints return no content (like POSTing tracks or empty response status 204)
  if (response.status === 204) {
    return null;
  }

  return response.json();
}

/**
 * Fetch the current user's profile to get their user ID
 */
async function getSpotifyUserId(): Promise<string> {
  const user = await spotifyFetch('/me');
  return user.id;
}

/**
 * Fetch all playlists owned by the authenticated Spotify user
 */
export async function getSpotifyPlaylists(): Promise<SpotifyPlaylist[]> {
  let playlists: SpotifyPlaylist[] = [];
  let url = '/me/playlists?limit=50';

  while (url) {
    const data = await spotifyFetch(url);
    const items = data.items.map((item: any) => ({
      id: item.id,
      name: item.name,
      description: item.description || '',
      trackCount: item.tracks?.total || 0,
    }));
    playlists = [...playlists, ...items];
    url = data.next ? data.next : null;
  }

  return playlists;
}

/**
 * Create a new Spotify playlist
 */
export async function createSpotifyPlaylist(name: string): Promise<SpotifyPlaylist> {
  const userId = await getSpotifyUserId();
  const playlist = await spotifyFetch(`/users/${userId}/playlists`, {
    method: 'POST',
    body: JSON.stringify({
      name: name,
      public: false,
      description: 'Created by SyncStream Playlist Saver',
    }),
  });

  return {
    id: playlist.id,
    name: playlist.name,
    description: playlist.description || '',
    trackCount: 0,
  };
}

/**
 * Search Spotify for a track by title and artist. Returns the best matching track.
 */
export async function searchSpotifyTrack(title: string, artist: string): Promise<SpotifyTrackMatch | null> {
  // Build a clean search query
  const cleanTitle = title.replace(/\(.*?\)|\d+p|official|music|video|audio|lyric|hd/gi, '').trim();
  const cleanArtist = artist.split(/,|&|feat\.|ft\./i)[0].trim();
  const query = `track:"${cleanTitle}" artist:"${cleanArtist}"`;

  const data = await spotifyFetch(`/search?q=${encodeURIComponent(query)}&type=track&limit=5`);
  const tracks = data.tracks?.items || [];

  if (tracks.length === 0) {
    // Try fallback search with just keywords
    const fallbackQuery = `${cleanTitle} ${cleanArtist}`;
    const fallbackData = await spotifyFetch(`/search?q=${encodeURIComponent(fallbackQuery)}&type=track&limit=5`);
    const fallbackTracks = fallbackData.tracks?.items || [];
    if (fallbackTracks.length === 0) return null;
    
    return {
      uri: fallbackTracks[0].uri,
      title: fallbackTracks[0].name,
      artist: fallbackTracks[0].artists.map((a: any) => a.name).join(', '),
    };
  }

  return {
    uri: tracks[0].uri,
    title: tracks[0].name,
    artist: tracks[0].artists.map((a: any) => a.name).join(', '),
  };
}

/**
 * Add a track (by Spotify URI) to a Spotify playlist
 */
export async function addTrackToSpotifyPlaylist(playlistId: string, trackUri: string): Promise<void> {
  await spotifyFetch(`/playlists/${playlistId}/tracks`, {
    method: 'POST',
    body: JSON.stringify({
      uris: [trackUri],
    }),
  });
}
