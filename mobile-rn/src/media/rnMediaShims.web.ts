/**
 * Web build of the media shims (used when the React Native app is compiled with
 * react-native-web via Vite). On the web platform the real browser media
 * pipeline (WebRTC mesh, echo-cancelled audio, MediaPipe face AR compositing)
 * is available, so we simply re-export it.
 */
import {
  attachEchoSafeAudioToStream,
  VOICE_AUDIO_CONSTRAINTS,
} from '../../../src/utils/audioProcessor';
export {
  attachEchoSafeAudioToStream,
  setStreamMicEnabled,
  stopStreamSafely,
  VOICE_AUDIO_CONSTRAINTS,
} from '../../../src/utils/audioProcessor';
export { useCompositedFaceStream } from '../../../src/utils/faceTracker';
export type { RtcRemotePeer } from '../../../src/utils/rtcRoom';

import { useRtcRoom as useWebRtcRoom } from '../../../src/utils/rtcRoom';
import { setAuthToken as setWebApiToken } from '../../../src/utils/apiClient';
import { getAuthToken as getRnAuthToken } from '../api/client';

/**
 * The web RTC signaling client reads its bearer token from the web apiClient's
 * in-memory slot, while this app stores the session token in the RN api client.
 * Sync it on every render so /api/rtc/* calls are authenticated (otherwise the
 * camera/voice room silently stays local-only).
 */
export function useRtcRoom(options: {
  roomId: string | null;
  enabled: boolean;
  displayName: string;
  localStream: MediaStream | null;
  camOn?: boolean;
  micOn?: boolean;
}): {
  remotes: Array<{
    peerId: string;
    userId: string;
    displayName: string;
    stream: MediaStream | null;
    camOn: boolean;
    micOn?: boolean;
  }>;
  audioLevels?: Record<string, number>;
  localAudioLevel?: number;
  transport?: 'livekit' | 'relay';
} {
  setWebApiToken(getRnAuthToken());
  const res = useWebRtcRoom(options);
  return { ...res, audioLevels: {}, localAudioLevel: 0, transport: 'relay' };
}

/** Browser camera/mic acquisition (low bandwidth 160x160@12fps + echo-safe audio). */
export async function acquireLocalMedia(opts: {
  wantVideo?: boolean;
  wantAudio?: boolean;
}): Promise<MediaStream | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null;
  const wantVideo = opts.wantVideo !== false;
  const wantAudio = opts.wantAudio !== false;
  if (!wantVideo && !wantAudio) return null;
  try {
    const fresh = await navigator.mediaDevices.getUserMedia({
      video: wantVideo
        ? {
            facingMode: 'user',
            width: { ideal: 160, max: 160 },
            height: { ideal: 160, max: 160 },
            frameRate: { ideal: 10, max: 10 },
          }
        : false,
      audio: wantAudio ? VOICE_AUDIO_CONSTRAINTS : false,
    });
    return fresh.getAudioTracks().length > 0 ? attachEchoSafeAudioToStream(fresh) : fresh;
  } catch {
    return null;
  }
}

/** Native-only RTCView surface; on web SeatMediaSlot renders a <video> instead. */
export function PlatformVideoView(_props: {
  stream: unknown;
  muted?: boolean;
  borderRadius: number;
}): null {
  return null;
}
