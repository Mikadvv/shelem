import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { MediaStream, RTCPeerConnection, RTCView, mediaDevices } from 'react-native-webrtc';
import { APP_CONFIG } from '../config/env';
import { getAuthToken } from '../api/client';
import { t } from '../i18n';

declare const require: (id: string) => any;

/** PermissionsAndroid is not available on every platform; load it lazily. */
function getPermissionsAndroid(): any {
  if (Platform.OS !== 'android') return null;
  try {
    return (require('react-native') as { PermissionsAndroid?: any }).PermissionsAndroid || null;
  } catch {
    return null;
  }
}

export interface RtcRemotePeer {
  peerId: string;
  userId: string;
  displayName: string;
  stream: any;
  camOn: boolean;
}

export const VOICE_AUDIO_CONSTRAINTS: any = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export function attachEchoSafeAudioToStream(stream: any): any {
  return stream;
}

export function setStreamMicEnabled(stream: any, on: boolean): void {
  try {
    stream?.getAudioTracks?.().forEach((tr: any) => {
      tr.enabled = on;
    });
  } catch {
    // ignore
  }
}

export function stopStreamSafely(stream: any): void {
  try {
    stream?.getTracks?.().forEach((tr: any) => {
      try {
        tr.stop();
      } catch {
        // ignore
      }
    });
  } catch {
    // ignore
  }
}

export function useCompositedFaceStream(
  _rawStream: any,
  _camEnabled: boolean,
  _activeSkin?: string
): { compositedStream: any; faceDetected: boolean } {
  // AR face filters are browser-only (MediaPipe); native uses the raw camera stream.
  return { compositedStream: null, faceDetected: false };
}

/** Requests camera/mic permissions and opens the device camera + microphone. */
export async function acquireLocalMedia(opts: {
  wantVideo?: boolean;
  wantAudio?: boolean;
}): Promise<any | null> {
  try {
    const PA = getPermissionsAndroid();
    if (PA) {
      const perms: string[] = [];
      if (opts.wantVideo !== false) perms.push(PA.PERMISSIONS.CAMERA);
      if (opts.wantAudio !== false) perms.push(PA.PERMISSIONS.RECORD_AUDIO);
      if (perms.length > 0) {
        const results = await PA.requestMultiple(perms);
        for (const p of perms) {
          if (results[p] !== PA.RESULTS.GRANTED) return null;
        }
      }
    }
    const wantVideo = opts.wantVideo !== false;
    const wantAudio = opts.wantAudio !== false;
    const stream: any = await mediaDevices.getUserMedia({
      audio: wantAudio
        ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        : false,
      video: wantVideo
        ? { facingMode: 'user', width: 480, height: 480, frameRate: 24 }
        : false,
    } as any);
    return stream;
  } catch {
    return null;
  }
}

/**
 * Native WebRTC mesh (same signaling protocol as the web client: /api/rtc/*).
 * Every player in the room sees/hears every other player.
 */
export function useRtcRoom(opts: {
  roomId: string | null;
  enabled: boolean;
  displayName: string;
  localStream: any;
  camOn?: boolean;
}): { remotes: RtcRemotePeer[]; status: 'idle' | 'connecting' | 'live' | 'error'; error: string | null } {
  const { roomId, enabled, displayName, localStream } = opts;
  const derivedCamOn =
    typeof opts.camOn === 'boolean'
      ? opts.camOn
      : Boolean(localStream?.getVideoTracks?.().some((tr: any) => tr.readyState === 'live' && tr.enabled));

  const [remotes, setRemotes] = useState<RtcRemotePeer[]>([]);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const peerIdRef = useRef('p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
  const localRef = useRef<any>(localStream);
  localRef.current = localStream;
  const camOnRef = useRef<boolean>(derivedCamOn);
  camOnRef.current = derivedCamOn;
  const entriesRef = useRef<Map<string, any> | null>(null);
  const emitRef = useRef<((to: string, data: any) => Promise<void>) | null>(null);
  const makeOfferRef = useRef<((entry: any) => Promise<void>) | null>(null);

  useEffect(() => {
    if (!enabled || !roomId) {
      setStatus('idle');
      setRemotes([]);
      setError(null);
      entriesRef.current = null;
      emitRef.current = null;
      makeOfferRef.current = null;
      return;
    }

    let cancelled = false;
    const peerId = peerIdRef.current;
    const entries = new Map<string, any>();
    entriesRef.current = entries;
    let iceServers: any[] = [];

    const rtcFetch = async (path: string, init: any = {}) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const token = getAuthToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${APP_CONFIG.API_BASE_URL}${path}`, { ...init, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : t('kegz9z9'));
      }
      return data;
    };

    const emit = async (to: string, data: any) => {
      try {
        await rtcFetch('/api/rtc/signal', {
          method: 'POST',
          body: JSON.stringify({ roomId, from: peerId, to, data }),
        });
      } catch {
        // transient signaling error
      }
    };
    emitRef.current = emit;

    const publish = () => {
      if (cancelled) return;
      setRemotes(
        Array.from(entries.values()).map((e: any) => ({
          peerId: e.peerId,
          userId: e.userId,
          displayName: e.displayName,
          stream: e.stream,
          camOn: e.camOn,
        }))
      );
    };

    const addLocalTracks = (pc: any) => {
      const s = localRef.current;
      if (!s) return;
      for (const track of s.getTracks()) {
        if (track.readyState !== 'live') continue;
        try {
          pc.addTrack(track, s);
        } catch {
          // ignore
        }
      }
    };

    const makeOffer = async (entry: any) => {
      try {
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        await emit(entry.peerId, {
          type: 'offer',
          sdp: entry.pc.localDescription?.sdp || offer.sdp,
          camOn: camOnRef.current,
        });
      } catch {
        // ignore
      }
    };
    makeOfferRef.current = makeOffer;

    const ensurePeer = (info: any) => {
      const existing = entries.get(info.peerId);
      if (existing) {
        if (info.displayName) existing.displayName = info.displayName;
        if (info.userId && !existing.userId) existing.userId = info.userId;
        return existing;
      }
      const pc = new RTCPeerConnection({ iceServers } as any);
      const entry: any = {
        peerId: info.peerId,
        userId: info.userId || '',
        displayName: info.displayName || '',
        pc,
        stream: new MediaStream(),
        pendingCandidates: [],
        remoteDescSet: false,
        camOn: true,
      };
      entries.set(info.peerId, entry);
      addLocalTracks(pc);
      pc.onicecandidate = (ev: any) => {
        const c = ev?.candidate;
        if (c) {
          void emit(info.peerId, {
            type: 'candidate',
            candidate: { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex },
          });
        }
      };
      pc.ontrack = (ev: any) => {
        try {
          const streams = ev?.streams || [];
          if (streams.length > 0) {
            for (const tr of streams[0].getTracks()) {
              if (!entry.stream.getTracks().some((x: any) => x.id === tr.id)) entry.stream.addTrack(tr);
            }
          } else if (ev?.track) {
            entry.stream.addTrack(ev.track);
          }
        } catch {
          // ignore
        }
        publish();
      };
      pc.onconnectionstatechange = () => {
        if (!cancelled && pc.connectionState === 'connected') {
          setStatus('live');
          void emit(info.peerId, { type: 'media-state', camOn: camOnRef.current });
        }
      };
      publish();
      return entry;
    };

    const drainCandidates = async (entry: any) => {
      const list = entry.pendingCandidates.splice(0);
      for (const c of list) {
        try {
          await entry.pc.addIceCandidate(c);
        } catch {
          // ignore
        }
      }
    };

    const handleMessage = async (msg: any) => {
      const data = msg?.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'peer-joined') {
        const info = data.peer;
        if (!info?.peerId || info.peerId === peerId) return;
        const entry = ensurePeer({ peerId: info.peerId, userId: info.userId, displayName: info.displayName });
        if (peerId < info.peerId) await makeOffer(entry);
        void emit(entry.peerId, { type: 'media-state', camOn: camOnRef.current });
        return;
      }
      if (data.type === 'peer-left') {
        const e = entries.get(String(data.peerId));
        if (e) {
          try {
            e.pc.close();
          } catch {
            // ignore
          }
          entries.delete(String(data.peerId));
          publish();
        }
        return;
      }
      if (data.type === 'media-state') {
        const entry = entries.get(msg.from);
        if (entry && typeof data.camOn === 'boolean') {
          entry.camOn = data.camOn;
          publish();
        }
        return;
      }
      if (data.type === 'offer') {
        const entry = ensurePeer({ peerId: msg.from });
        if (typeof data.camOn === 'boolean') entry.camOn = data.camOn;
        try {
          if (entry.pc.signalingState !== 'stable') {
            if (peerId < msg.from) return;
            await entry.pc.setLocalDescription({ type: 'rollback' });
          }
          await entry.pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
          entry.remoteDescSet = true;
          await drainCandidates(entry);
          const answer = await entry.pc.createAnswer();
          await entry.pc.setLocalDescription(answer);
          await emit(entry.peerId, {
            type: 'answer',
            sdp: entry.pc.localDescription?.sdp || answer.sdp,
            camOn: camOnRef.current,
          });
          publish();
        } catch {
          // ignore
        }
        return;
      }
      if (data.type === 'answer') {
        const entry = entries.get(msg.from);
        if (!entry) return;
        if (typeof data.camOn === 'boolean') entry.camOn = data.camOn;
        try {
          await entry.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
          entry.remoteDescSet = true;
          await drainCandidates(entry);
          publish();
        } catch {
          // ignore
        }
        return;
      }
      if (data.type === 'candidate') {
        const entry = entries.get(msg.from);
        if (!entry) return;
        if (entry.remoteDescSet) {
          try {
            await entry.pc.addIceCandidate(data.candidate);
          } catch {
            // ignore
          }
        } else {
          entry.pendingCandidates.push(data.candidate);
        }
      }
    };

    const removePeer = (id: string) => {
      const e = entries.get(id);
      if (!e) return;
      try {
        e.pc.close();
      } catch {
        // ignore
      }
      entries.delete(id);
      publish();
    };

    const syncPeers = async (list: any[]) => {
      const alive = new Set((list || []).map((p: any) => p.peerId));
      for (const id of Array.from(entries.keys())) {
        if (!alive.has(id)) removePeer(id);
      }
      for (const p of list || []) {
        if (!p.peerId || p.peerId === peerId) continue;
        const existed = entries.has(p.peerId);
        const entry = ensurePeer(p);
        if (!existed && peerId < p.peerId) await makeOffer(entry);
      }
    };

    const pollLoop = async () => {
      while (!cancelled) {
        try {
          const res: any = await rtcFetch(
            `/api/rtc/poll?roomId=${encodeURIComponent(roomId)}&peerId=${encodeURIComponent(peerId)}`,
            { method: 'GET' }
          );
          if (cancelled) break;
          if (res.gone) {
            setError(t('kt5fm09'));
            break;
          }
          await syncPeers(res.peers || []);
          for (const m of res.messages || []) {
            await handleMessage(m);
          }
        } catch {
          if (cancelled) break;
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    };

    (async () => {
      try {
        setStatus('connecting');
        setError(null);
        const ice: any = await rtcFetch('/api/rtc/ice', { method: 'GET' });
        iceServers = ice.iceServers || [];
        const joined: any = await rtcFetch('/api/rtc/join', {
          method: 'POST',
          body: JSON.stringify({ roomId, peerId, displayName }),
        });
        if (cancelled) return;
        await syncPeers(joined.peers || []);
        void pollLoop();
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t('kjjp28v'));
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
      entriesRef.current = null;
      emitRef.current = null;
      makeOfferRef.current = null;
      for (const e of entries.values()) {
        try {
          e.pc.close();
        } catch {
          // ignore
        }
      }
      entries.clear();
      setRemotes([]);
      void rtcFetch('/api/rtc/leave', {
        method: 'POST',
        body: JSON.stringify({ roomId, peerId }),
      }).catch(() => undefined);
    };
  }, [roomId, enabled, displayName]);

  // Replace local tracks on active connections when the local stream changes.
  useEffect(() => {
    const entries = entriesRef.current;
    const emit = emitRef.current;
    const makeOffer = makeOfferRef.current;
    if (!entries || entries.size === 0) return;
    const targetVideo = localStream?.getVideoTracks?.().find((tr: any) => tr.readyState === 'live') || null;
    const targetAudio = localStream?.getAudioTracks?.().find((tr: any) => tr.readyState === 'live') || null;
    for (const entry of entries.values()) {
      const pc = entry.pc;
      const senders = pc.getSenders();
      const videoSender = senders.find((s: any) => s.track?.kind === 'video');
      const audioSender = senders.find((s: any) => s.track?.kind === 'audio');
      let needsOffer = false;
      if (videoSender) {
        if (videoSender.track !== targetVideo) void videoSender.replaceTrack(targetVideo).catch(() => {});
      } else if (targetVideo && localStream) {
        try {
          pc.addTrack(targetVideo, localStream);
          needsOffer = true;
        } catch {
          // ignore
        }
      }
      if (audioSender) {
        if (audioSender.track !== targetAudio) void audioSender.replaceTrack(targetAudio).catch(() => {});
      } else if (targetAudio && localStream) {
        try {
          pc.addTrack(targetAudio, localStream);
          needsOffer = true;
        } catch {
          // ignore
        }
      }
      if (needsOffer && makeOffer) void makeOffer(entry);
      else if (emit) void emit(entry.peerId, { type: 'media-state', camOn: derivedCamOn });
    }
  }, [localStream, derivedCamOn]);

  return { remotes, status, error };
}

/** Native video surface (RTCView) clipped to the seat frame radius. */
export function PlatformVideoView({
  stream,
  muted,
  borderRadius,
}: {
  stream: any;
  muted?: boolean;
  borderRadius: number;
}) {
  const videoStream = useMemo(() => {
    if (!stream) return null;
    if (!muted) return stream;
    try {
      const tracks = stream.getVideoTracks ? stream.getVideoTracks() : [];
      if (tracks.length > 0) return new MediaStream(tracks);
    } catch {
      // ignore
    }
    return stream;
  }, [stream, muted]);
  if (!videoStream) return null;
  const url = typeof videoStream.toURL === 'function' ? videoStream.toURL() : undefined;
  if (!url) return null;
  return (
    <RTCView
      streamURL={url}
      style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius }}
      objectFit="cover"
      mirror={Boolean(muted)}
      zOrder={0}
    />
  );
}
