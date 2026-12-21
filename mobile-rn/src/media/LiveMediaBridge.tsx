import React, { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  attachEchoSafeAudioToStream,
  setStreamMicEnabled,
  stopStreamSafely,
  VOICE_AUDIO_CONSTRAINTS,
} from '../../../src/utils/audioProcessor';
import { useCompositedFaceStream } from '../../../src/utils/faceTracker';
import { useRtcRoom, type RtcRemotePeer } from '../../../src/utils/rtcRoom';
import type { VipSkinId } from '../types';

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
  const [rawStream, setRawStream] = useState<MediaStream | null>(() => {
    return isWeb ? getSharedRawStream(userId) : null;
  });

  const activeCamOn = Boolean(camOn && rawStream?.getVideoTracks().some((t) => t.readyState === 'live'));

  // Bake smoothed face-centering/zoom and AR eyewear filter directly into canvas stream
  const { compositedStream } = useCompositedFaceStream(
    isWeb ? rawStream : null,
    activeCamOn,
    activeSkin
  );
  const effectiveLocalStream = compositedStream || rawStream;

  // WebRTC mesh: send composited stream and camOn state to remote peers
  const rtc = useRtcRoom({
    roomId: isWeb ? roomId : null,
    enabled: Boolean(isWeb && rtcEnabled && roomId),
    displayName,
    localStream: effectiveLocalStream,
    camOn: activeCamOn,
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
    if (!isWeb || !navigator.mediaDevices?.getUserMedia) return null;
    const wantVideo = opts?.wantVideo ?? true;
    const wantAudio = opts?.wantAudio ?? true;
    if (!wantVideo && !wantAudio) return null;

    try {
      let fresh: MediaStream | null = null;
      if (wantVideo && wantAudio) {
        fresh = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
          audio: VOICE_AUDIO_CONSTRAINTS,
        });
      } else if (wantVideo) {
        fresh = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
          audio: false,
        });
      } else {
        fresh = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: VOICE_AUDIO_CONSTRAINTS,
        });
      }

      const processed =
        fresh.getAudioTracks().length > 0 ? attachEchoSafeAudioToStream(fresh) : fresh;

      const prev = rawStream || getSharedRawStream(userId);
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
    if (!isWeb) return;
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
export function SeatMediaSlot({
  stream,
  camOn = true,
  fallbackAvatarUri,
  fallbackAlt = '',
  shape: _shape,
  borderRadius,
  muted = false,
  style,
}: SeatMediaSlotProps) {
  const isWeb = Platform.OS === 'web' && typeof document !== 'undefined';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasFrames, setHasFrames] = useState(false);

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
          borderRadius,
        },
        style,
      ]}
    >
      <Image
        source={{ uri: fallbackAvatarUri, cache: 'force-cache' }}
        style={[styles.full, { borderRadius }]}
        resizeMode="cover"
      />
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
              borderRadius: `${borderRadius}px`,
              objectFit: 'cover',
              objectPosition: '50% 50%',
              opacity: showVideo ? 1 : 0,
              pointerEvents: 'none',
              transition: 'opacity 0.2s ease',
            },
          })
        : null}
    </View>
  );
}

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
