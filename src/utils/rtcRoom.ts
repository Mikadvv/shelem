import { useEffect, useRef, useState } from 'react';
import { getAuthToken } from './apiClient';

/**
 * Live camera/voice rooms over WebRTC (mesh, up to 4 players).
 *
 * Signaling goes through the game server:
 *   GET  /api/rtc/ice    -> STUN/TURN servers (coturn REST credentials)
 *   POST /api/rtc/join   -> join a room, returns the peers already inside
 *   POST /api/rtc/signal -> relay an SDP offer/answer or an ICE candidate
 *   GET  /api/rtc/poll   -> long-poll for signaling messages + the peer list
 *   POST /api/rtc/leave  -> leave the room
 *
 * Everyone who joins the same roomId hears and sees everyone else: each pair
 * of peers gets one RTCPeerConnection, the peer with the smaller peerId makes
 * the offer (deterministic, so the two sides never glare).
 */
export interface RtcRemotePeer {
  peerId: string;
  userId: string;
  displayName: string;
  stream: MediaStream | null;
  camOn: boolean;
}

export type RtcStatus = 'idle' | 'connecting' | 'live' | 'error';

interface PeerEntry {
  peerId: string;
  userId: string;
  displayName: string;
  pc: RTCPeerConnection;
  stream: MediaStream;
  pendingCandidates: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  camOn: boolean;
}

interface RtcApiOptions {
  roomId: string | null;
  enabled: boolean;
  displayName: string;
  localStream: MediaStream | null;
  camOn?: boolean;
}

function newPeerId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return `p_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    }
  } catch {
    // ignore
  }
  return `p_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

async function rtcFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'خطا در ارتباط با سرور');
  }
  return data as T;
}

const OPUS_LOW_BW_FMTP =
  'minptime=10;useinbandfec=1;usedtx=1;stereo=0;sprop-stereo=0;maxaveragebitrate=18000;maxplaybackrate=16000;cbr=0';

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

async function applyLowBandwidthSenderParams(pc: RTCPeerConnection): Promise<void> {
  try {
    const senders = pc.getSenders();
    for (const sender of senders) {
      const kind = sender.track?.kind;
      if (!kind) continue;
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
    // ignore unsupported sender parameter fields on older browsers
  }
}

export function useRtcRoom(opts: RtcApiOptions): {
  remotes: RtcRemotePeer[];
  status: RtcStatus;
  error: string | null;
} {
  const { roomId, enabled, displayName, localStream } = opts;
  const derivedCamOn =
    typeof opts.camOn === 'boolean'
      ? opts.camOn
      : Boolean(localStream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled));

  const [remotes, setRemotes] = useState<RtcRemotePeer[]>([]);
  const [status, setStatus] = useState<RtcStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const peerIdRef = useRef<string>(newPeerId());

  const localStreamRef = useRef<MediaStream | null>(localStream);
  localStreamRef.current = localStream;
  const camOnRef = useRef<boolean>(derivedCamOn);
  camOnRef.current = derivedCamOn;

  const activeEntriesRef = useRef<Map<string, PeerEntry> | null>(null);
  const emitRef = useRef<((to: string, data: unknown) => Promise<void>) | null>(null);
  const makeOfferRef = useRef<((entry: PeerEntry) => Promise<void>) | null>(null);

  useEffect(() => {
    if (!enabled || !roomId) {
      setStatus('idle');
      setRemotes([]);
      setError(null);
      activeEntriesRef.current = null;
      emitRef.current = null;
      makeOfferRef.current = null;
      return;
    }

    let cancelled = false;
    const peerId = peerIdRef.current;
    const entries = new Map<string, PeerEntry>();
    activeEntriesRef.current = entries;
    let iceServers: RTCIceServer[] = [];
    // Set later (after syncPeers exists) — lets a dead peer connection trigger a rebuild.
    let rejoinNow: () => void = () => {};

    const emit = async (to: string, data: unknown) => {
      try {
        await rtcFetch('/api/rtc/signal', {
          method: 'POST',
          body: JSON.stringify({ roomId, from: peerId, to, data }),
        });
      } catch {
        // ignore transient signaling error
      }
    };
    emitRef.current = emit;

    const publish = () => {
      if (cancelled) return;
      setRemotes(
        Array.from(entries.values()).map((e) => ({
          peerId: e.peerId,
          userId: e.userId,
          displayName: e.displayName,
          stream: e.stream,
          camOn: e.camOn,
        }))
      );
    };

    const syncLocalTracksOntoPc = (pc: RTCPeerConnection, stream: MediaStream | null): boolean => {
      let needsRenegotiate = false;
      const senders = pc.getSenders();
      const targetVideo = stream?.getVideoTracks().find((t) => t.readyState === 'live') || null;
      const targetAudio = stream?.getAudioTracks().find((t) => t.readyState === 'live') || null;

      const videoSender = senders.find((s) => s.track?.kind === 'video');
      const audioSender = senders.find((s) => s.track?.kind === 'audio');

      if (videoSender) {
        if (videoSender.track !== targetVideo) {
          void videoSender.replaceTrack(targetVideo).catch(() => {});
        }
      } else if (targetVideo && stream) {
        try {
          pc.addTrack(targetVideo, stream);
          needsRenegotiate = true;
        } catch {
          // ignore
        }
      }

      if (audioSender) {
        if (audioSender.track !== targetAudio) {
          void audioSender.replaceTrack(targetAudio).catch(() => {});
        }
      } else if (targetAudio && stream) {
        try {
          pc.addTrack(targetAudio, stream);
          needsRenegotiate = true;
        } catch {
          // ignore
        }
      }

      return needsRenegotiate;
    };

    const makeOffer = async (entry: PeerEntry) => {
      try {
        const hasVideoTransceiver = entry.pc
          .getTransceivers()
          .some((t) => t.receiver?.track?.kind === 'video');
        const hasAudioTransceiver = entry.pc
          .getTransceivers()
          .some((t) => t.receiver?.track?.kind === 'audio');
        if (!hasVideoTransceiver && entry.pc.addTransceiver) {
          try {
            entry.pc.addTransceiver('video', { direction: 'recvonly' });
          } catch {
            // ignore
          }
        }
        if (!hasAudioTransceiver && entry.pc.addTransceiver) {
          try {
            entry.pc.addTransceiver('audio', { direction: 'recvonly' });
          } catch {
            // ignore
          }
        }
        const offer = await entry.pc.createOffer();
        const tunedSdp = tuneSdpForLowBandwidthOpus(offer.sdp);
        await entry.pc.setLocalDescription({ type: 'offer', sdp: tunedSdp || offer.sdp });
        await applyLowBandwidthSenderParams(entry.pc);
        await emit(entry.peerId, {
          type: 'offer',
          sdp: entry.pc.localDescription?.sdp || tunedSdp || offer.sdp,
          camOn: camOnRef.current,
        });
      } catch {
        // ignore
      }
    };
    makeOfferRef.current = makeOffer;

    const ensurePeer = (info: { peerId: string; userId?: string; displayName?: string }): PeerEntry => {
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
        // A peer entry can first be created from an offer (no userId); republish once the
        // identity arrives so the seat lookup by userId picks up its video stream.
        if (changed) publish();
        return existing;
      }
      const pc = new RTCPeerConnection({ iceServers });
      const entry: PeerEntry = {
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

      const curStream = localStreamRef.current;
      if (curStream) {
        for (const track of curStream.getTracks()) {
          if (track.readyState !== 'live') continue;
          try {
            pc.addTrack(track, curStream);
          } catch {
            // ignore
          }
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void emit(info.peerId, { type: 'candidate', candidate: ev.candidate.toJSON() });
        }
      };

      pc.ontrack = (ev) => {
        const tracks = ev.streams[0]?.getTracks?.() || [ev.track];
        const existingIds = new Set(entry.stream.getTracks().map((t) => t.id));
        for (const t of tracks) {
          if (!existingIds.has(t.id)) {
            entry.stream.addTrack(t);
            existingIds.add(t.id);
          }
        }
        publish();
      };

      pc.onconnectionstatechange = () => {
        if (cancelled) return;
        if (pc.connectionState === 'connected') {
          setStatus('live');
          void applyLowBandwidthSenderParams(pc);
          void emit(info.peerId, { type: 'media-state', camOn: camOnRef.current });
        } else if (pc.connectionState === 'failed') {
          // ICE died (e.g. the laptop was hibernated / network switched) — rebuild the mesh.
          rejoinNow();
        } else if (pc.connectionState === 'disconnected') {
          // 'disconnected' is often transient (Wi-Fi blip); if it does not recover shortly,
          // rebuild the mesh too, otherwise the camera/voice stays dead until a reload.
          setTimeout(() => {
            if (cancelled || entries.get(info.peerId)?.pc !== pc) return;
            if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
              rejoinNow();
            }
          }, 3500);
        }
      };

      publish();
      return entry;
    };

    const drainCandidates = async (entry: PeerEntry) => {
      const list = entry.pendingCandidates.splice(0);
      for (const c of list) {
        try {
          await entry.pc.addIceCandidate(c);
        } catch {
          // ignore
        }
      }
    };

    const handleMessage = async (msg: { from: string; data: any }) => {
      const data = msg?.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'peer-joined') {
        const info = data.peer as { peerId?: string; userId?: string; displayName?: string } | undefined;
        if (!info?.peerId || info.peerId === peerId) return;
        const entry = ensurePeer({
          peerId: info.peerId,
          userId: info.userId,
          displayName: info.displayName,
        });
        if (peerId < info.peerId) {
          await makeOffer(entry);
        }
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
        if (typeof data.camOn === 'boolean') {
          entry.camOn = data.camOn;
        }
        try {
          if (entry.pc.signalingState !== 'stable') {
            if (peerId < msg.from) {
              return;
            }
            await entry.pc.setLocalDescription({ type: 'rollback' });
          }
          syncLocalTracksOntoPc(entry.pc, localStreamRef.current);
          await entry.pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
          entry.remoteDescSet = true;
          await drainCandidates(entry);
          const answer = await entry.pc.createAnswer();
          const tunedSdp = tuneSdpForLowBandwidthOpus(answer.sdp);
          await entry.pc.setLocalDescription({ type: 'answer', sdp: tunedSdp || answer.sdp });
          await applyLowBandwidthSenderParams(entry.pc);
          await emit(entry.peerId, {
            type: 'answer',
            sdp: entry.pc.localDescription?.sdp || tunedSdp || answer.sdp,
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
        if (typeof data.camOn === 'boolean') {
          entry.camOn = data.camOn;
        }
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

    const syncPeers = async (list: Array<{ peerId: string; userId?: string; displayName?: string }>) => {
      const alive = new Set((list || []).map((p) => p.peerId));
      for (const id of Array.from(entries.keys())) {
        if (!alive.has(id)) removePeer(id);
      }
      for (const p of list || []) {
        if (!p.peerId || p.peerId === peerId) continue;
        const existed = entries.has(p.peerId);
        const entry = ensurePeer(p);
        if (!existed && peerId < p.peerId) {
          await makeOffer(entry);
        }
      }
    };

    let lastPollOkAt = Date.now();
    let rejoining = false;
    let rejoinTimer: ReturnType<typeof setTimeout> | null = null;
    let lastRejoinAt = 0;

    const rejoinRoom = async (): Promise<void> => {
      if (cancelled || rejoining) return;
      rejoining = true;
      try {
        // The server pruned this peer while the tab was asleep/offline, and the old
        // RTCPeerConnections are dead: drop them, re-register and rebuild the mesh.
        for (const e of entries.values()) {
          try {
            e.pc.close();
          } catch {
            // ignore
          }
        }
        entries.clear();
        publish();
        try {
          const ice = await rtcFetch<{ iceServers?: RTCIceServer[] }>('/api/rtc/ice', { method: 'GET' });
          iceServers = ice.iceServers || iceServers;
        } catch {
          // keep previous ICE servers
        }
        const joined = await rtcFetch<{
          peers?: Array<{ peerId: string; userId?: string; displayName?: string }>;
        }>('/api/rtc/join', {
          method: 'POST',
          body: JSON.stringify({ roomId, peerId, displayName }),
        });
        if (cancelled) return;
        lastPollOkAt = Date.now();
        setError(null);
        await syncPeers(joined.peers || []);
      } catch {
        // next poll/wake attempt retries
      } finally {
        rejoining = false;
      }
    };
    rejoinNow = () => {
      if (cancelled || rejoining) return;
      if (rejoinTimer) return;
      if (Date.now() - lastRejoinAt < 5000) return;
      rejoinTimer = setTimeout(() => {
        rejoinTimer = null;
        lastRejoinAt = Date.now();
        void rejoinRoom();
      }, 800);
    };

    // Wake-up recovery: after sleep/hibernate the tab resumes with stale polling and dead
    // WebRTC connections. If the last successful poll is old, re-join immediately.
    const onWakeCheck = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - lastPollOkAt > 20_000) {
        rejoinNow();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onWakeCheck);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onWakeCheck);
      window.addEventListener('focus', onWakeCheck);
    }

    const pollLoop = async () => {
      while (!cancelled) {
        try {
          const res = await rtcFetch<{
            messages?: Array<{ from: string; data: any }>;
            peers?: Array<{ peerId: string; userId?: string; displayName?: string }>;
            gone?: boolean;
          }>(
            `/api/rtc/poll?roomId=${encodeURIComponent(roomId)}&peerId=${encodeURIComponent(peerId)}`,
            { method: 'GET' }
          );
          if (cancelled) break;
          if (res.gone) {
            // Server pruned this peer (tab slept / offline too long) — re-join instead of
            // leaving the room dead.
            await rejoinRoom();
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          lastPollOkAt = Date.now();
          setError(null);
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
        const ice = await rtcFetch<{ iceServers?: RTCIceServer[] }>('/api/rtc/ice', { method: 'GET' });
        iceServers = ice.iceServers || [];
        const joined = await rtcFetch<{
          peers?: Array<{ peerId: string; userId?: string; displayName?: string }>;
        }>('/api/rtc/join', {
          method: 'POST',
          body: JSON.stringify({ roomId, peerId, displayName }),
        });
        if (cancelled) return;
        await syncPeers(joined.peers || []);
        void pollLoop();
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'اتصال زنده برقرار نشد.');
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (rejoinTimer) clearTimeout(rejoinTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onWakeCheck);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onWakeCheck);
        window.removeEventListener('focus', onWakeCheck);
      }
      activeEntriesRef.current = null;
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

  // Smoothly swap local audio/video tracks onto active peer connections without dropping the room
  useEffect(() => {
    const entries = activeEntriesRef.current;
    const emit = emitRef.current;
    const makeOffer = makeOfferRef.current;
    if (!entries || entries.size === 0) return;

    const targetVideo = localStream?.getVideoTracks().find((t) => t.readyState === 'live') || null;
    const targetAudio = localStream?.getAudioTracks().find((t) => t.readyState === 'live') || null;

    for (const entry of entries.values()) {
      const pc = entry.pc;
      const senders = pc.getSenders();
      const videoSender = senders.find((s) => s.track?.kind === 'video');
      const audioSender = senders.find((s) => s.track?.kind === 'audio');
      let needsOffer = false;

      if (videoSender) {
        if (videoSender.track !== targetVideo) {
          void videoSender.replaceTrack(targetVideo).catch(() => {});
        }
      } else if (targetVideo && localStream) {
        try {
          pc.addTrack(targetVideo, localStream);
          needsOffer = true;
        } catch {
          // ignore
        }
      }

      if (audioSender) {
        if (audioSender.track !== targetAudio) {
          void audioSender.replaceTrack(targetAudio).catch(() => {});
        }
      } else if (targetAudio && localStream) {
        try {
          pc.addTrack(targetAudio, localStream);
          needsOffer = true;
        } catch {
          // ignore
        }
      }

      if (needsOffer && makeOffer) {
        void makeOffer(entry);
      } else {
        void applyLowBandwidthSenderParams(pc);
        if (emit) void emit(entry.peerId, { type: 'media-state', camOn: derivedCamOn });
      }
    }
  }, [localStream, derivedCamOn]);

  return { remotes, status, error };
}
