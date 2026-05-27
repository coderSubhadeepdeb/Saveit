import React, { useState, useEffect } from 'react';
import {
  loginSpotify,
  getSpotifyToken,
  logoutSpotify,
  loginGoogle,
  getGoogleToken,
  logoutGoogle,
  getClientIds,
  saveClientIds,
} from '../../services/auth';
import {
  getSpotifyPlaylists,
  createSpotifyPlaylist,
  searchSpotifyTrack,
  addTrackToSpotifyPlaylist,
  SpotifyPlaylist,
} from '../../services/spotify';
import {
  getYouTubePlaylists,
  createYouTubePlaylist,
  searchYouTubeTrack,
  addTrackToYouTubePlaylist,
  YouTubePlaylist,
} from '../../services/youtube';

interface DetectedTrack {
  tabId: number;
  title: string;
  artist: string;
  artwork: string;
  isPlaying: boolean;
  platform: 'spotify' | 'youtube' | 'ytmusic' | string;
  audible: boolean;
  tabTitle: string;
  url: string;
  videoId?: string;
}

export function Popup() {
  // App view state
  const [showSettings, setShowSettings] = useState(false);
  const [loading, setLoading] = useState(false);

  // Settings state
  const [spotifyClientId, setSpotifyClientId] = useState('');
  const [googleClientId, setGoogleClientId] = useState('');

  // Track detection state
  const [tracks, setTracks] = useState<DetectedTrack[]>([]);
  const [selectedTrackIndex, setSelectedTrackIndex] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Target platform state
  const [targetPlatform, setTargetPlatform] = useState<'spotify' | 'youtube'>('spotify');

  // Auth states
  const [isSpotifyConnected, setIsSpotifyConnected] = useState(false);
  const [isGoogleConnected, setIsGoogleConnected] = useState(false);

  // Playlists
  const [playlists, setPlaylists] = useState<(SpotifyPlaylist | YouTubePlaylist)[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('');
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  // Save states
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [saveMessage, setSaveMessage] = useState('');

  // Load client IDs and active auth states
  useEffect(() => {
    async function init() {
      const ids = await getClientIds();
      setSpotifyClientId(ids.spotifyClientId === 'YOUR_SPOTIFY_CLIENT_ID' ? '' : ids.spotifyClientId);
      setGoogleClientId(ids.googleClientId === 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com' ? '' : ids.googleClientId);

      // Check current connection status
      const spotToken = await getSpotifyToken();
      const googToken = await getGoogleToken();
      setIsSpotifyConnected(!!spotToken);
      setIsGoogleConnected(!!googToken);

      // Default the target service based on active playback
      detectTracks();
    }
    init();
  }, []);

  // Whenever target platform changes or authentication triggers, load corresponding playlists
  useEffect(() => {
    loadPlaylistsForTarget();
  }, [targetPlatform, isSpotifyConnected, isGoogleConnected]);

  // Load tracks when popup opens
  const detectTracks = async () => {
    setIsRefreshing(true);
    try {
      const response = await browser.runtime.sendMessage({ action: 'get_playing_tracks' });
      if (response && response.success && response.tracks) {
        setTracks(response.tracks);
        setSelectedTrackIndex(0);
        // Automatically match target platform based on source
        if (response.tracks.length > 0) {
          const firstTrack = response.tracks[0];
          if (firstTrack.platform === 'spotify') {
            setTargetPlatform('spotify');
          } else {
            setTargetPlatform('youtube');
          }
        }
      }
    } catch (err) {
      console.error('Error contacting background script:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  const loadPlaylistsForTarget = async () => {
    setPlaylists([]);
    setSelectedPlaylistId('');
    setShowCreatePlaylist(false);

    if (targetPlatform === 'spotify' && isSpotifyConnected) {
      setLoadingPlaylists(true);
      try {
        const data = await getSpotifyPlaylists();
        setPlaylists(data);
        if (data.length > 0) setSelectedPlaylistId(data[0].id);
      } catch (err: any) {
        console.error('Error fetching Spotify playlists:', err);
        if (err.message.includes('expired') || err.message.includes('authenticated')) {
          setIsSpotifyConnected(false);
        }
      } finally {
        setLoadingPlaylists(false);
      }
    } else if (targetPlatform === 'youtube' && isGoogleConnected) {
      setLoadingPlaylists(true);
      try {
        const data = await getYouTubePlaylists();
        setPlaylists(data);
        if (data.length > 0) setSelectedPlaylistId(data[0].id);
      } catch (err: any) {
        console.error('Error fetching YouTube playlists:', err);
        if (err.message.includes('expired') || err.message.includes('authenticated')) {
          setIsGoogleConnected(false);
        }
      } finally {
        setLoadingPlaylists(false);
      }
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await saveClientIds({
        spotifyClientId: spotifyClientId.trim(),
        googleClientId: googleClientId.trim(),
      });
      setShowSettings(false);
      // Re-trigger auth check
      const spotToken = await getSpotifyToken();
      const googToken = await getGoogleToken();
      setIsSpotifyConnected(!!spotToken);
      setIsGoogleConnected(!!googToken);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSpotifyConnect = async () => {
    try {
      const tokens = await loginSpotify();
      setIsSpotifyConnected(true);
      setTargetPlatform('spotify');
    } catch (err: any) {
      alert(`Spotify Connect Error: ${err.message}`);
    }
  };

  const handleGoogleConnect = async () => {
    try {
      const tokens = await loginGoogle();
      setIsGoogleConnected(true);
      setTargetPlatform('youtube');
    } catch (err: any) {
      alert(`Google Connect Error: ${err.message}`);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;

    setLoading(true);
    try {
      if (targetPlatform === 'spotify') {
        const newPlaylist = await createSpotifyPlaylist(newPlaylistName.trim());
        setPlaylists([newPlaylist, ...playlists]);
        setSelectedPlaylistId(newPlaylist.id);
      } else {
        const newPlaylist = await createYouTubePlaylist(newPlaylistName.trim());
        setPlaylists([newPlaylist, ...playlists]);
        setSelectedPlaylistId(newPlaylist.id);
      }
      setShowCreatePlaylist(false);
      setNewPlaylistName('');
    } catch (err: any) {
      alert(`Failed to create playlist: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTrack = async () => {
    const activeTrack = tracks[selectedTrackIndex];
    if (!activeTrack) return;

    setIsSaving(true);
    setSaveStatus('idle');
    setSaveMessage('');

    try {
      const sourcePlatform = activeTrack.platform;
      const title = activeTrack.title;
      const artist = activeTrack.artist;

      // 1. YouTube/YTMusic -> YouTube/YTMusic
      if ((sourcePlatform === 'youtube' || sourcePlatform === 'ytmusic') && targetPlatform === 'youtube') {
        if (!activeTrack.videoId) {
          throw new Error('No video ID found for this YouTube track.');
        }
        await addTrackToYouTubePlaylist(selectedPlaylistId, activeTrack.videoId);
        setSaveStatus('success');
        setSaveMessage('Track successfully added to your YouTube playlist!');
      }

      // 2. Spotify -> Spotify
      else if (sourcePlatform === 'spotify' && targetPlatform === 'spotify') {
        // Find Spotify track first via search (or DOM selector might get URI in future, search is robust)
        const match = await searchSpotifyTrack(title, artist);
        if (!match) throw new Error('Could not find this track on Spotify.');
        await addTrackToSpotifyPlaylist(selectedPlaylistId, match.uri);
        setSaveStatus('success');
        setSaveMessage(`Added "${match.title}" to Spotify playlist!`);
      }

      // 3. YouTube/YTMusic -> Spotify (Cross-platform)
      else if ((sourcePlatform === 'youtube' || sourcePlatform === 'ytmusic') && targetPlatform === 'spotify') {
        const match = await searchSpotifyTrack(title, artist);
        if (!match) throw new Error('Could not match this YouTube track on Spotify.');
        await addTrackToSpotifyPlaylist(selectedPlaylistId, match.uri);
        setSaveStatus('success');
        setSaveMessage(`Matched & added "${match.title}" to Spotify playlist!`);
      }

      // 4. Spotify -> YouTube (Cross-platform)
      else if (sourcePlatform === 'spotify' && targetPlatform === 'youtube') {
        const match = await searchYouTubeTrack(title, artist);
        if (!match) throw new Error('Could not match this Spotify track on YouTube.');
        await addTrackToYouTubePlaylist(selectedPlaylistId, match.videoId);
        setSaveStatus('success');
        setSaveMessage(`Matched & added "${match.title}" to YouTube playlist!`);
      }

    } catch (err: any) {
      console.error(err);
      setSaveStatus('error');
      setSaveMessage(err.message || 'An error occurred while saving.');
    } finally {
      setIsSaving(false);
    }
  };

  const getPlatformIcon = (platform: string) => {
    if (platform === 'spotify') {
      return (
        <svg className="platform-icon spotify" viewBox="0 0 24 24" width="16" height="16">
          <path fill="#1DB954" d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm4.586 14.424c-.18.295-.565.387-.86.207-2.377-1.454-5.37-1.783-8.893-.982-.336.075-.668-.135-.744-.47-.077-.336.135-.668.47-.743 3.856-.88 7.15-.502 9.82 1.13.295.178.387.563.207.858zm1.225-2.72c-.227.367-.707.487-1.074.26-2.72-1.672-6.87-2.157-10.076-1.182-.413.125-.847-.11-1.073-.52-.125-.413.11-.847.52-1.073 3.66-1.11 8.224-.563 11.365 1.367.366.227.486.707.26 1.074zm.106-2.833C14.384 8.78 8.16 8.575 4.566 9.667c-.55.166-1.124-.148-1.29-.7-.167-.55.148-1.123.7-1.29 4.133-1.255 11.01-1.02 15.132 1.427.494.293.655.93.36 1.425-.29.493-.925.655-1.42.36z" />
        </svg>
      );
    } else if (platform === 'youtube' || platform === 'ytmusic') {
      return (
        <svg className="platform-icon youtube" viewBox="0 0 24 24" width="16" height="16">
          <path fill="#FF0000" d="M23.498 6.163a3.003 3.003 0 0 0-2.11-2.11C19.518 3.5 12 3.5 12 3.5s-7.518 0-9.388.553a3.003 3.003 0 0 0-2.11 2.11C0 8.033 0 12 0 12s0 3.967.502 5.837a3.003 3.003 0 0 0 2.11 2.11C4.482 20.5 12 20.5 12 20.5s7.518 0 9.388-.553a3.003 3.003 0 0 0 2.11-2.11C24 15.967 24 12 24 12s0-3.967-.502-5.837zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      );
    }
    return null;
  };

  const activeTrack = tracks[selectedTrackIndex];
  const needsSettings = !spotifyClientId || !googleClientId;

  return (
    <div className="popup-container">
      {/* HEADER */}
      <header className="header">
        <div className="logo-group">
          <svg className="logo-wave" viewBox="0 0 24 24" width="24" height="24">
            <path fill="url(#wave-grad)" d="M12 3v18M8 6v12M4 9v6M16 6v12M20 9v6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            <defs>
              <linearGradient id="wave-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#ec4899" />
              </linearGradient>
            </defs>
          </svg>
          <h1>SyncStream</h1>
        </div>

        <button className="icon-btn" onClick={() => setShowSettings(!showSettings)} aria-label="Settings">
          {showSettings ? (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </header>

      {/* SETTINGS VIEW */}
      {showSettings ? (
        <div className="view settings-view">
          <h2>API Configurations</h2>
          <p className="settings-help">
            Enter your developer Client IDs to enable OAuth connections.
          </p>

          <form onSubmit={handleSaveSettings}>
            <div className="form-group">
              <label>Spotify Client ID</label>
              <input
                type="text"
                placeholder="Paste Spotify Client ID"
                value={spotifyClientId}
                onChange={(e) => setSpotifyClientId(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Google Client ID</label>
              <input
                type="text"
                placeholder="Paste Google Client ID"
                value={googleClientId}
                onChange={(e) => setGoogleClientId(e.target.value)}
              />
            </div>

            <button type="submit" className="primary-btn">
              Save Configurations
            </button>
          </form>

          <div className="settings-actions">
            {isSpotifyConnected && (
              <button className="secondary-btn logout-btn" onClick={async () => { await logoutSpotify(); setIsSpotifyConnected(false); }}>
                Disconnect Spotify
              </button>
            )}
            {isGoogleConnected && (
              <button className="secondary-btn logout-btn" onClick={async () => { await logoutGoogle(); setIsGoogleConnected(false); }}>
                Disconnect Google
              </button>
            )}
          </div>
        </div>
      ) : needsSettings ? (
        /* MISSING SETTINGS WARNING */
        <div className="view empty-view">
          <div className="empty-icon-wrapper warning">
            <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h3>API Keys Required</h3>
          <p>You need to configure Spotify and Google Developer Client IDs before saving playlists.</p>
          <button className="primary-btn" onClick={() => setShowSettings(true)}>
            Configure Keys
          </button>
        </div>
      ) : (
        /* MAIN EXTENSION VIEW */
        <div className="view main-view">

          {/* TRACK DETECTION */}
          <section className="section-track">
            <div className="section-header">
              <span className="badge">Detected Tracks ({tracks.length})</span>
              <button className={`refresh-btn ${isRefreshing ? 'spinning' : ''}`} onClick={detectTracks} aria-label="Refresh">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H17" />
                </svg>
              </button>
            </div>

            {tracks.length === 0 ? (
              <div className="no-tracks-card">
                <div className="pulse-circle">
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                  </svg>
                </div>
                <h4>Scanning active tabs...</h4>
                <p>Play some music on Spotify, YouTube, or YT Music to save.</p>
              </div>
            ) : (
              <>
                {/* ACTIVE PLAYING ARTWORK & META */}
                <div className="active-track-card">
                  <div className="artwork-wrapper">
                    {activeTrack.artwork ? (
                      <img src={activeTrack.artwork} alt="Album Art" className="artwork-img" />
                    ) : (
                      <div className="artwork-fallback">
                        <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z" />
                        </svg>
                      </div>
                    )}
                    {getPlatformIcon(activeTrack.platform)}

                    {activeTrack.isPlaying && (
                      <div className="playing-indicator">
                        <span className="bar bar-1"></span>
                        <span className="bar bar-2"></span>
                        <span className="bar bar-3"></span>
                      </div>
                    )}
                  </div>

                  <div className="track-details">
                    <h3 className="track-title" title={activeTrack.title}>
                      {activeTrack.title}
                    </h3>
                    <p className="track-artist" title={activeTrack.artist}>
                      {activeTrack.artist}
                    </p>
                    <span className={`status-pill ${activeTrack.audible ? 'audible' : ''}`}>
                      {activeTrack.audible ? 'Emitting Sound' : activeTrack.isPlaying ? 'Playing' : 'Paused'}
                    </span>
                  </div>
                </div>

                {/* MULTIPLE TABS ACCORDION / LIST */}
                {tracks.length > 1 && (
                  <div className="track-list-dropdown">
                    <label className="label-heading">Select Source Tab:</label>
                    <div className="track-list-scroller">
                      {tracks.map((t, idx) => (
                        <div
                          key={t.tabId}
                          className={`track-item-row ${idx === selectedTrackIndex ? 'selected' : ''}`}
                          onClick={() => setSelectedTrackIndex(idx)}
                        >
                          <span className={`indicator-dot ${t.audible ? 'audible' : t.isPlaying ? 'playing' : ''}`}></span>
                          <span className="track-row-title">{t.title}</span>
                          <span className="track-row-platform">{t.platform === 'spotify' ? 'Spotify' : 'YouTube'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* DESTINATION PLAYLIST SECTION */}
          {activeTrack && (
            <section className="section-destination">
              <label className="label-heading">Save Destination:</label>

              {/* TARGET SERVICE TOGGLE */}
              <div className="target-toggle">
                <button
                  className={`toggle-btn ${targetPlatform === 'spotify' ? 'active spotify' : ''}`}
                  onClick={() => setTargetPlatform('spotify')}
                >
                  <svg className="toggle-svg" viewBox="0 0 24 24" width="16" height="16">
                    <path fill="currentColor" d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm4.586 14.424c-.18.295-.565.387-.86.207-2.377-1.454-5.37-1.783-8.893-.982-.336.075-.668-.135-.744-.47-.077-.336.135-.668.47-.743 3.856-.88 7.15-.502 9.82 1.13.295.178.387.563.207.858zm1.225-2.72c-.227.367-.707.487-1.074.26-2.72-1.672-6.87-2.157-10.076-1.182-.413.125-.847-.11-1.073-.52-.125-.413.11-.847.52-1.073 3.66-1.11 8.224-.563 11.365 1.367.366.227.486.707.26 1.074zm.106-2.833C14.384 8.78 8.16 8.575 4.566 9.667c-.55.166-1.124-.148-1.29-.7-.167-.55.148-1.123.7-1.29 4.133-1.255 11.01-1.02 15.132 1.427.494.293.655.93.36 1.425-.29.493-.925.655-1.42.36z" />
                  </svg>
                  Spotify
                </button>

                <button
                  className={`toggle-btn ${targetPlatform === 'youtube' ? 'active youtube' : ''}`}
                  onClick={() => setTargetPlatform('youtube')}
                >
                  <svg className="toggle-svg" viewBox="0 0 24 24" width="16" height="16">
                    <path fill="currentColor" d="M23.498 6.163a3.003 3.003 0 0 0-2.11-2.11C19.518 3.5 12 3.5 12 3.5s-7.518 0-9.388.553a3.003 3.003 0 0 0-2.11 2.11C0 8.033 0 12 0 12s0 3.967.502 5.837a3.003 3.003 0 0 0 2.11 2.11C4.482 20.5 12 20.5 12 20.5s7.518 0 9.388-.553a3.003 3.003 0 0 0 2.11-2.11C24 15.967 24 12 24 12s0-3.967-.502-5.837zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                  </svg>
                  YouTube
                </button>
              </div>

              {/* AUTHENTICATION OR PLAYLIST SELECTOR */}
              {targetPlatform === 'spotify' && !isSpotifyConnected ? (
                <div className="auth-prompt-card">
                  <p>Log in to load your personal Spotify playlists.</p>
                  <button className="primary-btn spotify-btn" onClick={handleSpotifyConnect}>
                    Connect Spotify
                  </button>
                </div>
              ) : targetPlatform === 'youtube' && !isGoogleConnected ? (
                <div className="auth-prompt-card">
                  <p>Log in to load your personal YouTube playlists.</p>
                  <button className="primary-btn youtube-btn" onClick={handleGoogleConnect}>
                    Connect Google / YouTube
                  </button>
                </div>
              ) : (
                <div className="playlist-selector-group">
                  {loadingPlaylists ? (
                    <div className="playlists-loading">
                      <div className="spinner"></div>
                      <span>Loading playlists...</span>
                    </div>
                  ) : showCreatePlaylist ? (
                    /* CREATE NEW PLAYLIST FORM */
                    <form onSubmit={handleCreatePlaylist} className="create-playlist-form">
                      <input
                        type="text"
                        placeholder="Enter new playlist name"
                        value={newPlaylistName}
                        onChange={(e) => setNewPlaylistName(e.target.value)}
                        autoFocus
                        required
                      />
                      <div className="form-buttons">
                        <button type="submit" className="primary-btn inline-btn">Create</button>
                        <button type="button" className="secondary-btn inline-btn" onClick={() => setShowCreatePlaylist(false)}>Cancel</button>
                      </div>
                    </form>
                  ) : (
                    /* PLAYLIST SELECTOR DROPDOWN */
                    <div className="dropdown-row">
                      {playlists.length === 0 ? (
                        <p className="no-playlists">No playlists found. Create one!</p>
                      ) : (
                        <select
                          className="playlist-select"
                          value={selectedPlaylistId}
                          onChange={(e) => setSelectedPlaylistId(e.target.value)}
                        >
                          {playlists.map((pl) => (
                            <option key={pl.id} value={pl.id}>
                              {pl.name} ({pl.trackCount} tracks)
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        className="create-btn"
                        onClick={() => setShowCreatePlaylist(true)}
                        title="Create New Playlist"
                      >
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                        </svg>
                      </button>
                    </div>
                  )}

                  {/* SAVE TRIGGER BUTTON */}
                  {!showCreatePlaylist && playlists.length > 0 && (
                    <button
                      className={`save-btn ${(isSaving || saveStatus === 'success') ? 'loading-btn' : ''}`}
                      disabled={isSaving}
                      onClick={handleSaveTrack}
                    >
                      {isSaving ? (
                        <>
                          <div className="spinner-small"></div> Saving Track...
                        </>
                      ) : saveStatus === 'success' ? (
                        'Added Successfully!'
                      ) : (
                        'Add to Playlist'
                      )}
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* STATUS TOAST / PANEL */}
          {saveStatus !== 'idle' && (
            <div className={`status-banner ${saveStatus}`}>
              <div className="status-icon">
                {saveStatus === 'success' ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                )}
              </div>
              <div className="status-content">
                <p>{saveMessage}</p>
              </div>
              <button className="close-banner" onClick={() => setSaveStatus('idle')}>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}

        </div>
      )}
    </div>
  );
}
