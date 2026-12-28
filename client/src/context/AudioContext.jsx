import React, { createContext, useContext, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { getOpeningCatchUpTime, OPENING_CLIMAX_MS } from '../components/WeddingEnvelope/openingTiming';
import { getOpeningClimax } from '../config/openingMusic';
import weddingConfig from '../config/weddingConfig';
import { resolveInvitationSide } from './LanguageContext';
import { resolveEffectivePlaylist, useCmsStore } from '../store/cmsStore';

const AudioContext = createContext(null);
const openingLengthSec = OPENING_CLIMAX_MS / 1000;
const minimumPlaybackReadyState = 3; // HAVE_FUTURE_DATA
const unavailableOpening = { status: 'failed', seconds: null, climaxSec: null };

function ease(progress) {
  const value = Math.max(0, Math.min(1, progress));
  return value * value * (3 - 2 * value);
}

function configureOpening(run, source) {
  run.climaxSec = getOpeningClimax(source);
  run.startSec = run.climaxSec === null
    ? 0
    : Math.max(0, run.climaxSec - (run.reducedMotion ? 0 : openingLengthSec));
  run.status = run.climaxSec === null ? 'failed' : 'pending';
}

function seekOpening(audio, run) {
  if (!run) return;
  try {
    audio.currentTime = run.startSec;
  } catch {
    // Some browsers defer seeking until loadedmetadata.
  }
}

function catchUpOpening(audio, run) {
  if (!run || run.reducedMotion) return;
  const target = getOpeningCatchUpTime({
    elapsedMs: performance.now() - run.requestedAt,
    seconds: audio.currentTime,
    startSec: run.startSec,
    climaxSec: run.climaxSec,
  });
  if (target === null) return;

  // Reuse decoded/buffered data so recovering the lead-in does not add another request.
  const buffered = audio.buffered;
  for (let index = 0; index < buffered.length; index += 1) {
    if (buffered.start(index) <= target && buffered.end(index) >= run.climaxSec + 0.2) {
      try {
        audio.currentTime = target;
      } catch {
        // The existing media time remains usable if the seek cannot be applied.
      }
      return;
    }
  }
}

export function AudioProvider({ children }) {
  const location = useLocation();
  const { settings: cms } = useCmsStore();
  const playlist = useMemo(() => resolveEffectivePlaylist(cms?.music), [cms?.music]);
  const isGroomSide = resolveInvitationSide(location.pathname, location.search) === 'groom';
  const configuredDefaultId =
    (isGroomSide ? cms?.music?.groomDefaultSongId : cms?.music?.brideDefaultSongId) ||
    cms?.music?.defaultSongId ||
    weddingConfig.music?.id;
  const defaultTrack = playlist.find((song) => song.id === configuredDefaultId) ||
    playlist[0] || weddingConfig.music;
  const query = new URLSearchParams(location.search);
  const requestedId = (query.get('music') || query.get('song') || query.get('track') || '').trim().toLowerCase();
  const preferredTrack = playlist.find((song) => song.id.toLowerCase() === requestedId) || defaultTrack;
  const [currentTrack, setCurrentTrack] = useState(preferredTrack);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef(null);
  const trackRef = useRef(preferredTrack);
  const mediaRef = useRef({ source: '', fallbackUsed: false, playingRequested: false, requestId: 0 });
  const openingRef = useRef(null);
  const fadeRafRef = useRef(0);

  const stopFade = useCallback(() => {
    cancelAnimationFrame(fadeRafRef.current);
    fadeRafRef.current = 0;
  }, []);

  const fadeIn = useCallback((audio, opening) => {
    stopFade();
    const started = performance.now();
    const synced = opening?.climaxSec != null && !opening.reducedMotion;
    const from = synced ? 0.52 : opening?.reducedMotion ? 0.92 : 0.45;
    const duration = opening?.reducedMotion ? 160 : 900;

    function tick(now) {
      if (audio.paused) return;
      const musicTime = audio.currentTime;
      let volume;
      let complete;
      if (synced) {
        const intro = ease((musicTime - opening.startSec) / 0.45);
        const swell = ease((musicTime - (opening.climaxSec - 0.65)) / 0.65);
        volume = from + (0.78 - from) * intro + 0.22 * swell;
        complete = musicTime >= opening.climaxSec;
      } else {
        const progress = (now - started) / duration;
        volume = from + (1 - from) * ease(progress);
        complete = progress >= 1;
      }
      try {
        audio.volume = volume;
      } catch {
        return;
      }
      fadeRafRef.current = complete ? 0 : requestAnimationFrame(tick);
    }
    tick(started);
  }, [stopFade]);

  const requestPlayback = useCallback(async (audio, opening) => {
    const media = mediaRef.current;
    media.playingRequested = true;
    const requestId = ++media.requestId;
    try {
      // Call play synchronously from the click or key activation.
      await audio.play();
    } catch (error) {
      if (requestId === media.requestId && error.name !== 'NotSupportedError') {
        media.playingRequested = false;
        if (opening) opening.status = 'failed';
      }
      return false;
    }
    if (requestId !== media.requestId) return false;
    if (opening?.climaxSec != null) {
      catchUpOpening(audio, opening);
      opening.status = 'playing';
    }
    fadeIn(audio, opening);
    setIsPlaying(true);
    return true;
  }, [fadeIn]);

  const loadSource = useCallback((audio, source) => {
    stopFade();
    const media = mediaRef.current;
    media.requestId += 1;
    media.source = source;
    audio.src = source;
    audio.load();
  }, [stopFade]);

  useEffect(() => {
    const audio = new Audio();
    const media = mediaRef.current;
    audio.preload = 'metadata';
    audio.loop = true;
    audioRef.current = audio;

    audio.onloadedmetadata = () => {
      const opening = openingRef.current;
      if (opening?.status === 'pending' && opening.startSec > 0) seekOpening(audio, opening);
    };
    audio.onplay = () => setIsPlaying(true);
    audio.onpause = () => setIsPlaying(false);
    audio.onended = () => setIsPlaying(false);
    audio.onerror = () => {
      const opening = openingRef.current;
      const fallback = trackRef.current?.fallbackSrc;
      if (!fallback || media.fallbackUsed || media.source === fallback) {
        media.playingRequested = false;
        if (opening) opening.status = 'failed';
        stopFade();
        setIsPlaying(false);
        return;
      }
      media.fallbackUsed = true;
      if (opening) configureOpening(opening, fallback);
      loadSource(audio, fallback);
      seekOpening(audio, opening);
      if (media.playingRequested) void requestPlayback(audio, opening);
    };
    media.fallbackUsed = false;
    loadSource(audio, trackRef.current.src);

    return () => {
      media.requestId += 1;
      media.playingRequested = false;
      stopFade();
      audio.onloadedmetadata = null;
      audio.onplay = null;
      audio.onpause = null;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    };
  }, [loadSource, requestPlayback, stopFade]);

  const selectTrack = useCallback((track, autoPlay) => {
    const audio = audioRef.current;
    trackRef.current = track;
    setCurrentTrack(track);
    openingRef.current = null;
    mediaRef.current.fallbackUsed = false;
    mediaRef.current.playingRequested = false;
    if (audio) {
      loadSource(audio, track.src);
      if (autoPlay) void requestPlayback(audio, null);
    }
  }, [loadSource, requestPlayback]);

  useEffect(() => {
    // Keep the chosen source through the opening if CMS defaults arrive late.
    if (openingRef.current?.locationKey === location.key || trackRef.current.id === preferredTrack.id) return;
    selectTrack(preferredTrack, mediaRef.current.playingRequested);
  }, [location.key, preferredTrack, selectTrack]);

  const changeTrack = useCallback((trackOrId, autoPlay = true) => {
    const track = typeof trackOrId === 'string'
      ? playlist.find((song) => song.id.toLowerCase() === trackOrId.toLowerCase()) || defaultTrack
      : trackOrId;
    if (track) selectTrack(track, autoPlay);
  }, [defaultTrack, playlist, selectTrack]);

  const playOpeningAudio = useCallback(({ reducedMotion = false } = {}) => {
    const audio = audioRef.current;
    if (!audio) return;
    const opening = { reducedMotion, locationKey: location.key, requestedAt: performance.now() };
    configureOpening(opening, mediaRef.current.source);
    openingRef.current = opening;
    seekOpening(audio, opening);
    try {
      audio.volume = reducedMotion ? 0.92 : 0.52;
    } catch {
      // Playback still works on devices that use hardware volume.
    }
    void requestPlayback(audio, opening);
  }, [location.key, requestPlayback]);

  const getOpeningPlayback = useCallback(() => {
    const audio = audioRef.current;
    const opening = openingRef.current;
    if (!audio || !opening || opening.status === 'failed') return unavailableOpening;
    const ready = opening.status === 'playing' && !audio.paused && !audio.seeking &&
      !audio.muted && audio.readyState >= minimumPlaybackReadyState &&
      audio.currentTime >= opening.startSec;
    return {
      status: ready ? 'playing' : 'pending',
      seconds: ready ? audio.currentTime : null,
      climaxSec: opening.climaxSec,
    };
  }, []);

  const playAudio = () => {
    const audio = audioRef.current;
    return audio ? requestPlayback(audio, null) : Promise.resolve(false);
  };

  const pauseAudio = () => {
    mediaRef.current.requestId += 1;
    mediaRef.current.playingRequested = false;
    stopFade();
    audioRef.current?.pause();
    setIsPlaying(false);
  };

  const toggleAudio = () => {
    if (isPlaying) pauseAudio();
    else void playAudio();
  };

  return (
    <AudioContext.Provider
      value={{
        isPlaying,
        currentTrack,
        playlist,
        changeTrack,
        playAudio,
        playOpeningAudio,
        pauseAudio,
        toggleAudio,
        getOpeningPlayback,
      }}
    >
      {children}
    </AudioContext.Provider>
  );
}

export function useAudio() {
  const context = useContext(AudioContext);
  if (!context) throw new Error('useAudio must be used within an AudioProvider');
  return context;
}

export default AudioContext;
