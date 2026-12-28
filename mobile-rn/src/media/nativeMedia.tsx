import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { MediaStream, RTCPeerConnection, RTCView, mediaDevices } from 'react-native-webrtc';
import { APP_CONFIG } from '../config/env';
import { getAuthToken } from '../api/client';
import { ShelemNative } from '../native/ShelemNative';
import { t } from '../i18n';

declare const require: (id: string) => any;

const LOW_BW_VIDEO_CONSTRAINTS = {
  facingMode: 'user',
  width: { ideal: 240, max: 360 },
  height: { ideal: 320, max: 480 },
  frameRate: { ideal: 15, max: 15 },
};

const OPUS_LOW_BW_FMTP =
  'minptime=10;useinbandfec=1;usedtx=1;stereo=0;sprop-stereo=0;maxaveragebitrate=18000;maxplaybackrate=16000;cbr=0';

/**
 * Tunes outgoing/incoming SDP for clear, minimal-traffic voice (Opus ~18kbps DTX mono)
 * and capped low-resolution video (~95 kbps max).
 */
function tuneSdpForLowBandwidthOpus(sdp: string | undefined): string {
  if (!sdp) return '';
  const lines = sdp.split('\r\n');
  let opusPt: string | null = null;
  for (const line of lines) {
    const m = /^a=rtpmap:(\d+)\s+opus\/48000/i.exec(line);
    if (m) {
      opusPt = m[1];
      break;
    }
  }
  const out: string[] = [];
  let inVideo = false;
  let videoBpsAdded = false;
  let opusFmtpSeen = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('m=video')) {
      inVideo = true;
      videoBpsAdded = false;
      out.push(line);
      continue;
    }
    if (line.startsWith('m=')) {
      inVideo = false;
    }
    if (inVideo && !videoBpsAdded && line.startsWith('c=')) {
      out.push(line);
      out.push('b=AS:95');
      videoBpsAdded = true;
      continue;
    }
    if (opusPt && line.startsWith(`a=fmtp:${opusPt} `)) {
      opusFmtpSeen = true;
      out.push(`a=fmtp:${opusPt} ${OPUS_LOW_BW_FMTP}`);
      continue;
    }
    out.push(line);
  }
  if (opusPt && !opusFmtpSeen) {
    const rtpmapIdx = out.findIndex((l) => l.startsWith(`a=rtpmap:${opusPt} `));
    if (rtpmapIdx >= 0) {
      out.splice(rtpmapIdx + 1, 0, `a=fmtp:${opusPt} ${OPUS_LOW_BW_FMTP}`);
    }
  }
  return out.join('\r\n');
}

async function applyLowBandwidthSenderParams(pc: any): Promise<void> {
  try {
    const senders = pc?.getSenders?.() || [];
    for (const sender of senders) {
      const kind = sender?.track?.kind;
      if (!kind || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') {
        continue;
      }
      const params = sender.getParameters() || {};
      if (!Array.isArray(params.encodings) || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      if (kind === 'video') {
        params.encodings[0].maxBitrate = 90000;
        params.encodings[0].maxFramerate = 10;
      } else if (kind === 'audio') {
        params.encodings[0].maxBitrate = 20000;
      }
      await sender.setParameters(params).catch(() => {});
    }
  } catch {
    // ignore unsupported sender parameter fields on older devices
  }
}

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
  micOn?: boolean;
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

const faceEffectAttachedTracks = new WeakSet<object>();

function ensureNativeFaceProcessorAttached(stream: any): void {
  try {
    const tracks = stream?.getVideoTracks?.() || [];
    for (const tr of tracks) {
      if (!tr || faceEffectAttachedTracks.has(tr)) continue;
      faceEffectAttachedTracks.add(tr);
      if (typeof tr._setVideoEffect === 'function') {
        tr._setVideoEffect('shelem_face');
      }
    }
  } catch {
    // ignore on unsupported devices
  }
}

export function useCompositedFaceStream(
  rawStream: any,
  camEnabled: boolean,
  activeSkin?: string
): { compositedStream: any; faceDetected: boolean } {
  const skin = activeSkin || 'none';
  const hasLiveVideo = Boolean(
    camEnabled && rawStream?.getVideoTracks?.().some((tr: any) => tr.readyState === 'live')
  );

  useEffect(() => {
    void ShelemNative.setActiveFaceSkin(hasLiveVideo ? skin : 'none');
    if (hasLiveVideo && rawStream) {
      ensureNativeFaceProcessorAttached(rawStream);
    }
  }, [rawStream, hasLiveVideo, skin]);

  return {
    compositedStream: hasLiveVideo ? rawStream : null,
    faceDetected: hasLiveVideo,
  };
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
      video: wantVideo ? LOW_BW_VIDEO_CONSTRAINTS : false,
    } as any);
    if (wantVideo && stream) {
      ensureNativeFaceProcessorAttached(stream);
    }
    if (wantAudio) {
      void ShelemNative.setSpeakerphoneOn(true);
    }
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
  micOn?: boolean;
}): {
  remotes: RtcRemotePeer[];
  audioLevels: Record<string, number>;
  localAudioLevel: number;
  transport: 'livekit' | 'relay';
  status: 'idle' | 'connecting' | 'live' | 'error';
  error: string | null;
} {
  const { roomId, enabled, displayName, localStream } = opts;
  const derivedCamOn =
    typeof opts.camOn === 'boolean'
      ? opts.camOn
      : Boolean(localStream?.getVideoTracks?.().some((tr: any) => tr.readyState === 'live' && tr.enabled));
  const derivedMicOn =
    typeof opts.micOn === 'boolean'
      ? opts.micOn
      : Boolean(localStream?.getAudioTracks?.().some((tr: any) => tr.readyState === 'live' && tr.enabled));

  const [remotes, setRemotes] = useState<RtcRemotePeer[]>([]);
  const [audioLevels, setAudioLevels] = useState<Record<string, number>>({});
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [transport, setTransport] = useState<'livekit' | 'relay'>('relay');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const peerIdRef = useRef('p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
  const localRef = useRef<any>(localStream);
  localRef.current = localStream;
  const camOnRef = useRef<boolean>(derivedCamOn);
  camOnRef.current = derivedCamOn;
  const micOnRef = useRef<boolean>(derivedMicOn);
  micOnRef.current = derivedMicOn;
  const entriesRef = useRef<Map<string, any> | null>(null);
  const emitRef = useRef<((to: string, data: any) => Promise<void>) | null>(null);
  const makeOfferRef = useRef<((entry: any) => Promise<void>) | null>(null);

  useEffect(() => {
    if (!enabled || !roomId) {
      setStatus('idle');
      setRemotes([]);
      setAudioLevels({});
      setLocalAudioLevel(0);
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
          micOn: e.micOn,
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
      void applyLowBandwidthSenderParams(pc);
    };

    const makeOffer = async (entry: any) => {
      try {
        const offer = await entry.pc.createOffer();
        const tunedSdp = tuneSdpForLowBandwidthOpus(offer?.sdp);
        await entry.pc.setLocalDescription({ type: 'offer', sdp: tunedSdp || offer.sdp });
        await applyLowBandwidthSenderParams(entry.pc);
        await emit(entry.peerId, {
          type: 'offer',
          sdp: entry.pc.localDescription?.sdp || tunedSdp || offer.sdp,
          camOn: camOnRef.current,
          micOn: micOnRef.current,
        });
      } catch {
        // ignore
      }
    };
    makeOfferRef.current = makeOffer;

    const ensurePeer = (info: any) => {
      const existing = entries.get(info.peerId);
      if (existing) {
        let changed = false;
        if (info.displayName && existing.displayName !== info.displayName) {
          existing.displayName = info.displayName;
          changed = true;
        }
        if (info.userId && !existing.userId) {
          existing.userId = info.userId;
          changed = true;
        }
        // An offer can arrive before the peer-joined message (so the entry was created
        // without a userId); republish once the identity is known, otherwise the seat
        // lookup by userId never picks up this peer's stream ("camera not connected").
        if (changed) publish();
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
        camOn: false,
        micOn: false,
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
      // Auto-recover a dead media path (mobile network switch, ICE failure): the smaller
      // peerId is always the offerer, so it restarts ICE itself, while the other side asks
      // it to renegotiate. Without this the failed connection stayed dead until a reload.
      let restartTimer: ReturnType<typeof setTimeout> | null = null;
      pc.onconnectionstatechange = () => {
        if (cancelled) return;
        const st = pc.connectionState;
        if (st === 'connected') {
          if (restartTimer) {
            clearTimeout(restartTimer);
            restartTimer = null;
          }
          setStatus('live');
          void ShelemNative.setSpeakerphoneOn(true);
          void applyLowBandwidthSenderParams(pc);
          void emit(info.peerId, { type: 'media-state', camOn: camOnRef.current, micOn: micOnRef.current });
          return;
        }
        if (st === 'failed' || st === 'disconnected') {
          if (restartTimer) return;
          restartTimer = setTimeout(() => {
            restartTimer = null;
            if (cancelled || entries.get(entry.peerId)?.pc !== pc) return;
            if (pc.connectionState === 'connected') return;
            if (peerId < entry.peerId) {
              try {
                (pc as any).restartIce?.();
              } catch {
                // ignore
              }
              void makeOffer(entry);
            } else {
              void emit(entry.peerId, { type: 'renegotiate' });
            }
          }, st === 'failed' ? 700 : 3000);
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
        void emit(entry.peerId, { type: 'media-state', camOn: camOnRef.current, micOn: micOnRef.current });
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
        if (entry) {
          let changed = false;
          if (typeof data.camOn === 'boolean' && entry.camOn !== data.camOn) {
            entry.camOn = data.camOn;
            changed = true;
          }
          if (typeof data.micOn === 'boolean' && entry.micOn !== data.micOn) {
            entry.micOn = data.micOn;
            changed = true;
          }
          if (changed) publish();
        }
        return;
      }
      if (data.type === 'renegotiate') {
        // The other side's ICE path died and it is not the offerer → restart our side.
        const entry = entries.get(msg.from);
        if (!entry) return;
        try {
          (entry.pc as any).restartIce?.();
        } catch {
          // ignore
        }
        await makeOffer(entry);
        return;
      }
      if (data.type === 'offer') {
        const entry = ensurePeer({ peerId: msg.from });
        if (typeof data.camOn === 'boolean') entry.camOn = data.camOn;
        if (typeof data.micOn === 'boolean') entry.micOn = data.micOn;
        try {
          if (entry.pc.signalingState !== 'stable') {
            if (peerId < msg.from) return;
            await entry.pc.setLocalDescription({ type: 'rollback' });
          }
          await entry.pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
          entry.remoteDescSet = true;
          await drainCandidates(entry);
          const answer = await entry.pc.createAnswer();
          const tunedSdp = tuneSdpForLowBandwidthOpus(answer?.sdp);
          await entry.pc.setLocalDescription({ type: 'answer', sdp: tunedSdp || answer.sdp });
          await applyLowBandwidthSenderParams(entry.pc);
          await emit(entry.peerId, {
            type: 'answer',
            sdp: entry.pc.localDescription?.sdp || tunedSdp || answer.sdp,
            camOn: camOnRef.current,
            micOn: micOnRef.current,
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
        if (typeof data.micOn === 'boolean') entry.micOn = data.micOn;
        try {
          await entry.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
          entry.remoteDescSet = true;
          await drainCandidates(entry);
          await applyLowBandwidthSenderParams(entry.pc);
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

    // Poll real WebRTC audioLevel stats for equalizer / pulsing frame rings
    const levelTimer = setInterval(async () => {
      if (cancelled || entries.size === 0) return;
      const nextLevels: Record<string, number> = {};
      let localMax = 0;
      for (const entry of entries.values()) {
        if (!entry.pc || typeof entry.pc.getStats !== 'function') continue;
        try {
          const stats = await entry.pc.getStats();
          if (!stats) continue;
          let remoteLvl = 0;
          const iter = typeof stats.forEach === 'function' ? stats : Object.values(stats);
          iter.forEach((report: any) => {
            if (!report) return;
            if (report.type === 'inbound-rtp' && report.kind === 'audio') {
              const lvl = typeof report.audioLevel === 'number' ? report.audioLevel : 0;
              if (lvl > remoteLvl) remoteLvl = lvl;
            } else if (report.type === 'media-source' && report.kind === 'audio') {
              const lvl = typeof report.audioLevel === 'number' ? report.audioLevel : 0;
              if (lvl > localMax) localMax = lvl;
            } else if (report.type === 'ssrc' && report.mediaType === 'audio') {
              const raw = Number(report.audioOutputLevel || report.audioInputLevel || 0);
              if (raw > 0) {
                const norm = Math.min(1, raw / 32768);
                if (report.id?.includes('recv')) remoteLvl = Math.max(remoteLvl, norm);
                else localMax = Math.max(localMax, norm);
              }
            }
          });
          if (entry.userId) nextLevels[entry.userId] = Math.min(1, remoteLvl * 2.2);
        } catch {
          // ignore transient stats read error
        }
      }
      if (!cancelled) {
        setAudioLevels(nextLevels);
        setLocalAudioLevel(micOnRef.current ? Math.min(1, localMax * 2.2) : 0);
      }
    }, 240);

    (async () => {
      try {
        setStatus('connecting');
        setError(null);
        void ShelemNative.setSpeakerphoneOn(true);
        // Probe LiveKit SFU availability on the server (uses tuned P2P/TURN fallback when unconfigured)
        try {
          const lk: any = await rtcFetch('/api/livekit/token', {
            method: 'POST',
            body: JSON.stringify({ roomId }),
          });
          if (lk?.enabled && lk?.url && lk?.token) {
            setTransport('livekit');
          } else {
            setTransport('relay');
          }
        } catch {
          setTransport('relay');
        }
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
      clearInterval(levelTimer);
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
      setAudioLevels({});
      setLocalAudioLevel(0);
      void ShelemNative.resetAudioMode();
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
      else {
        void applyLowBandwidthSenderParams(pc);
        if (emit) void emit(entry.peerId, { type: 'media-state', camOn: derivedCamOn, micOn: derivedMicOn });
      }
    }
  }, [localStream, derivedCamOn, derivedMicOn]);

  return { remotes, audioLevels, localAudioLevel, transport, status, error };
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
