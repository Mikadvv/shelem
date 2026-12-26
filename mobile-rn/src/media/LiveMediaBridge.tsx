import React, { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  acquireLocalMedia,
  attachEchoSafeAudioToStream,
  PlatformVideoView,
  setStreamMicEnabled,
  stopStreamSafely,
  VOICE_AUDIO_CONSTRAINTS,
  useCompositedFaceStream,
  useRtcRoom,
  type RtcRemotePeer,
} from './rnMediaShims';
import type { VipSkinId } from '../types';
import { getAbsoluteAssetUri } from '../data/tables';

// Shared raw media stream cache across Waiting Room -> Game Table handoff
const sharedStreamCache = new Map<string, MediaStream>();

export function getSharedRawStream(userId: string): MediaStream | null {
  const s = sharedStreamCache.get(userId);
  if (!s) return null;
  const isAlive = s.getTracks().some((t) => t.readyState === 'live');
  if (!isAlive) {
    sharedStreamCache.delete(userId);
    return null;
  }
  return s;
}

export function setSharedRawStream(userId: string, stream: MediaStream | null): void {
  if (stream) {
    sharedStreamCache.set(userId, stream);
  } else {
    sharedStreamCache.delete(userId);
  }
}

export function stopSharedRawStream(userId: string): void {
  const s = sharedStreamCache.get(userId);
  if (s) {
    stopStreamSafely(s);
    sharedStreamCache.delete(userId);
  }
}

interface UseLiveSeatMediaOptions {
  userId: string;
  roomId: string | null;
  rtcEnabled: boolean;
  camOn: boolean;
  micOn: boolean;
  displayName: string;
  activeSkin?: VipSkinId;
  autoRequest?: boolean;
  handoffOnMatchStartRef?: React.MutableRefObject<boolean>;
}

export function useLiveSeatMedia({
  userId,
  roomId,
  rtcEnabled,
  camOn,
  micOn,
  displayName,
  activeSkin = 'none',
  autoRequest = false,
  handoffOnMatchStartRef,
}: UseLiveSeatMediaOptions) {
  const isWeb = Platform.OS === 'web' && typeof navigator !== 'undefined';
  const [rawStream, setRawStream] = useState<MediaStream | null>(() => getSharedRawStream(userId));
  const rawStreamRef = useRef<MediaStream | null>(rawStream);
  rawStreamRef.current = rawStream;

  /** getUserMedia with one retry — after a laptop sleep the first attempt may fail. */
  const getUserMediaRetry = async (constraints: MediaStreamConstraints): Promise<MediaStream> => {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (e) {
      await new Promise((r) => setTimeout(r, 350));
      return await navigator.mediaDevices.getUserMedia(constraints);
    }
  };

  const activeCamOn = Boolean(camOn && rawStream?.getVideoTracks().some((t) => t.readyState === 'live'));

  // Bake smoothed face-centering/zoom and AR eyewear filter directly into stream before publishing (Web + Native Android)
  const { compositedStream } = useCompositedFaceStream(
    rawStream,
    activeCamOn,
    activeSkin
  );
  const effectiveLocalStream = compositedStream || rawStream;

  // WebRTC mesh (web + native): send composited/raw stream and camOn state to remote peers
  const rtc = useRtcRoom({
    roomId,
    enabled: Boolean(rtcEnabled && roomId),
    displayName,
    localStream: effectiveLocalStream,
    camOn: activeCamOn,
    micOn: Boolean(micOn && rawStream?.getAudioTracks().some((t) => t.readyState === 'live')),
  });

  const remotePeerByUserId = useMemo(() => {
    const map = new Map<string, RtcRemotePeer>();
    for (const peer of rtc.remotes) {
      if (peer.userId) {
        map.set(peer.userId, peer);
      }
    }
    return map;
  }, [rtc.remotes]);

  const requestMedia = async (opts?: {
    wantVideo?: boolean;
    wantAudio?: boolean;
  }): Promise<MediaStream | null> => {
    const wantVideo = opts?.wantVideo ?? true;
    const wantAudio = opts?.wantAudio ?? true;
    if (!wantVideo && !wantAudio) return null;

    // Native (Android): react-native-webrtc camera/mic through the native module.
    if (!isWeb) {
      try {
        const fresh = (await acquireLocalMedia({ wantVideo, wantAudio })) as unknown as MediaStream | null;
        if (!fresh) return null;
        const prev = rawStream || getSharedRawStream(userId);
        if (prev && prev !== fresh) stopStreamSafely(prev);
        setSharedRawStream(userId, fresh);
        setRawStream(fresh);
        return fresh;
      } catch {
        return null;
      }
    }
    if (!navigator.mediaDevices?.getUserMedia) return null;

    try {
      let fresh: MediaStream | null = null;
      if (wantVideo && wantAudio) {
        fresh = await getUserMediaRetry({
          video: {
            facingMode: 'user',
            width: { ideal: 240, max: 360 },
            height: { ideal: 320, max: 480 },
            frameRate: { ideal: 15, max: 15 },
          },
          audio: VOICE_AUDIO_CONSTRAINTS,
        });
      } else if (wantVideo) {
        fresh = await getUserMediaRetry({
          video: {
            facingMode: 'user',
            width: { ideal: 240, max: 360 },
            height: { ideal: 320, max: 480 },
            frameRate: { ideal: 15, max: 15 },
          },
          audio: false,
        });
      } else {
        fresh = await getUserMediaRetry({
          video: false,
          audio: VOICE_AUDIO_CONSTRAINTS,
        });
      }

      const processed =
        fresh.getAudioTracks().length > 0 ? attachEchoSafeAudioToStream(fresh) : fresh;

      const prev = rawStreamRef.current || getSharedRawStream(userId);
      const keepVideo =
        processed.getVideoTracks().length > 0
          ? processed.getVideoTracks()
          : prev?.getVideoTracks().filter((t) => t.readyState === 'live') || [];
      const keepAudio =
        processed.getAudioTracks().length > 0
          ? processed.getAudioTracks()
          : prev?.getAudioTracks().filter((t) => t.readyState === 'live') || [];

      if (prev) {
        if (processed.getVideoTracks().length > 0) {
          prev.getVideoTracks().forEach((t) => t.stop());
        }
        if (processed.getAudioTracks().length > 0) {
          prev.getAudioTracks().forEach((t) => t.stop());
        }
      }

      const merged = new MediaStream([...keepVideo, ...keepAudio]);
      setSharedRawStream(userId, merged);
      setRawStream(merged);
      return merged;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (autoRequest && !rawStream) {
      void requestMedia({ wantVideo: camOn, wantAudio: micOn });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRequest, isWeb]);

  // Sync micOn and camOn track enablements
  useEffect(() => {
    if (!rawStream) return;
    setStreamMicEnabled(rawStream, micOn);
    rawStream.getVideoTracks().forEach((t) => {
      t.enabled = camOn;
    });
  }, [rawStream, micOn, camOn]);

  // Tracks that die by themselves (camera released / tab slept) are dropped so the
  // UI falls back to the avatar and the camera button can acquire a fresh stream.
  useEffect(() => {
    if (!isWeb || !rawStream) return;
    const onEnded = () => {
      const tracks = [...rawStream.getVideoTracks(), ...rawStream.getAudioTracks()];
      if (tracks.length > 0 && tracks.every((t) => t.readyState !== 'live')) {
        setRawStream(null);
        rawStreamRef.current = null;
        setSharedRawStream(userId, null);
      }
    };
    const tracks = [...rawStream.getVideoTracks(), ...rawStream.getAudioTracks()];
    tracks.forEach((t) => t.addEventListener('ended', onEnded));
    return () => tracks.forEach((t) => t.removeEventListener('ended', onEnded));
  }, [isWeb, rawStream, userId]);

  // Recovery after the laptop/tab was frozen (hibernate, screen lock): the camera/mic
  // tracks die silently. When the page becomes visible again, drop the stale stream and
  // re-acquire if media was on, so streams + the camera button work again.
  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      const stream = rawStreamRef.current;
      if (!stream) return;
      const vid = stream.getVideoTracks();
      const aud = stream.getAudioTracks();
      const vidDead = vid.length > 0 && !vid.some((t) => t.readyState === 'live');
      const audDead = aud.length > 0 && !aud.some((t) => t.readyState === 'live');
      if (!vidDead && !audDead) return;
      setRawStream(null);
      rawStreamRef.current = null;
      setSharedRawStream(userId, null);
      if (camOn || micOn) {
        void requestMedia({ wantVideo: camOn, wantAudio: micOn });
      }
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWeb, userId, camOn, micOn]);

  // Cleanup on unmount only if NOT handing off to active match
  useEffect(() => {
    return () => {
      if (handoffOnMatchStartRef?.current) return;
      // If no handoff ref or handoff is false, stream cleanup happens when leaving screen
    };
  }, [handoffOnMatchStartRef]);

  return {
    rawStream,
    localDisplayStream: effectiveLocalStream,
    compositedStream,
    remotePeers: rtc.remotes,
    remotePeerByUserId,
    audioLevels: (rtc as any).audioLevels || {},
    localAudioLevel: Number((rtc as any).localAudioLevel || 0),
    transport: ((rtc as any).transport || 'relay') as 'livekit' | 'relay',
    requestMedia,
  };
}

export interface SeatMediaSlotProps {
  stream?: MediaStream | null;
  camOn?: boolean;
  fallbackAvatarUri: string;
  fallbackAlt?: string;
  shape: 'circle' | 'roundedSquare';
  borderRadius: number;
  muted?: boolean;
  style?: ViewStyle;
}

/**
 * Universal video/avatar portrait slot that clips live camera feeds
 * strictly inside ornate circle (Waiting Room) or rounded-square (Game Table) frames.
 * Plays live audio while falling back cleanly to avatar image when camera is off/missing.
 */
function SeatMediaSlotInner({
  stream,
  camOn = true,
  fallbackAvatarUri,
  fallbackAlt = '',
  shape,
  borderRadius,
  muted = false,
  style,
}: SeatMediaSlotProps) {
  // A circle must stay a perfect circle for every seat (self + remote peers),
  // a rounded square follows the seat frame window radius.
  const radius = shape === 'circle' ? 9999 : borderRadius;
  const isWeb = Platform.OS === 'web' && typeof document !== 'undefined';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasFrames, setHasFrames] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => {
    setAvatarFailed(false);
  }, [fallbackAvatarUri]);
  // Stable source object: the avatar <Image> must never be reset/reloaded when
  // the parent table re-renders (clock ticks, turn changes, …), otherwise the
  // portrait blinks out for a frame on Android. If the remote/uploaded avatar
  // fails to load we fall back to a bundled portrait instead of staying black.
  const avatarSource = useMemo(
    () => ({
      uri: !fallbackAvatarUri || avatarFailed ? getAbsoluteAssetUri('/assets/av-me.webp') : fallbackAvatarUri,
      cache: 'force-cache' as const,
    }),
    [fallbackAvatarUri, avatarFailed]
  );
  const hasLiveVideoTrack = Boolean(
    stream &&
      typeof (stream as any).getVideoTracks === 'function' &&
      (stream as any)
        .getVideoTracks()
        .some((t: any) => t && t.readyState === 'live' && t.enabled !== false)
  );

  useEffect(() => {
    if (!isWeb) return;
    const el = videoRef.current;
    if (!el || !stream) {
      setHasFrames(false);
      return;
    }

    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = muted;
    el.playsInline = true;
    el.autoplay = true;
    void el.play().catch(() => {});

    const evaluate = () => {
      const vidTracks = stream.getVideoTracks();
      const live = vidTracks.some((t) => t.readyState === 'live' && t.enabled && !t.muted);
      setHasFrames(Boolean(camOn && live && el.videoWidth > 0));
    };

    evaluate();
    const vidTracks = stream.getVideoTracks();
    for (const t of vidTracks) {
      t.addEventListener('mute', evaluate);
      t.addEventListener('unmute', evaluate);
      t.addEventListener('ended', evaluate);
    }
    el.addEventListener('loadeddata', evaluate);
    el.addEventListener('playing', evaluate);
    el.addEventListener('resize', evaluate);
    const interval = window.setInterval(evaluate, 700);

    return () => {
      window.clearInterval(interval);
      for (const t of vidTracks) {
        t.removeEventListener('mute', evaluate);
        t.removeEventListener('unmute', evaluate);
        t.removeEventListener('ended', evaluate);
      }
      el.removeEventListener('loadeddata', evaluate);
      el.removeEventListener('playing', evaluate);
      el.removeEventListener('resize', evaluate);
    };
  }, [isWeb, stream, camOn, muted]);

  const showVideo = Boolean(isWeb && stream && camOn && hasFrames);

  return (
    <View
      style={[
        styles.slotContainer,
        {
          borderRadius: radius,
        },
        style,
      ]}
    >
      <Image
        source={avatarSource}
        style={[styles.full, { borderRadius: radius }]}
        resizeMode="cover"
        onError={() => setAvatarFailed(true)}
      />
      {!isWeb && stream && camOn && hasLiveVideoTrack ? (
        <PlatformVideoView stream={stream} muted={muted} borderRadius={radius} />
      ) : null}
      {isWeb && stream
        ? createElement('video', {
            ref: videoRef,
            autoPlay: true,
            playsInline: true,
            muted,
            style: {
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              width: '100%',
              height: '100%',
              borderRadius: shape === 'circle' ? '50%' : `${radius}px`,
              objectFit: 'cover',
              objectPosition: '50% 50%',
              transform: muted ? 'scaleX(-1)' : undefined,
              opacity: showVideo ? 1 : 0,
              pointerEvents: 'none',
              transition: 'opacity 0.2s ease',
            },
          })
        : null}
    </View>
  );
}

/**
 * Memoised so the seat portrait ignores parent re-renders that don't change
 * its own props (turn clock ticks, bid state, …). Without this the avatar
 * <Image> is re-created every second and can drop to a blank frame on Android.
 */
export const SeatMediaSlot = React.memo(SeatMediaSlotInner);

const styles = StyleSheet.create({
  slotContainer: {
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    backgroundColor: '#0d2b22',
  },
  full: {
    width: '100%',
    height: '100%',
  },
});
