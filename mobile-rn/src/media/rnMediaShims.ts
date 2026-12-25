/**
 * Native (React Native / Android) media implementation.
 * Real camera + microphone + WebRTC mesh via react-native-webrtc.
 * The web build resolves rnMediaShims.web.ts instead (browser APIs + AR filters).
 */
export {
  acquireLocalMedia,
  attachEchoSafeAudioToStream,
  PlatformVideoView,
  setStreamMicEnabled,
  stopStreamSafely,
  useCompositedFaceStream,
  useRtcRoom,
  VOICE_AUDIO_CONSTRAINTS,
  type RtcRemotePeer,
} from './nativeMedia';
