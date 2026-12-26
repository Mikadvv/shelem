import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, MessageSquare, Plus, ShieldCheck, Users, UserPlus, UserX, Video, VideoOff, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { CameraQuality, FriendItem, TableTier, UserProfile } from '../types/shelem';
import {
  FriendPresenceItem,
  ServerRoom,
  enterRoomOnServer,
  fetchFriendsPresenceOnServer,
  fetchRoomOnServer,
  inviteToRoomOnServer,
  kickFromRoomOnServer,
  leaveRoomOnServer,
  lookupUsersOnServer,
  moveRoomSeatOnServer,
  sendRoomChatOnServer,
  setRoomReadyOnServer,
} from '../utils/apiClient';
import { formatCoins, formatUsdt, playUiTone } from '../utils/formatters';
import {
  attachEchoSafeAudioToStream,
  setStreamMicEnabled,
  stopAudioTracksSafely,
  stopStreamSafely,
  VOICE_AUDIO_CONSTRAINTS,
} from '../utils/audioProcessor';
import { useFaceFramedVideo, useCompositedFaceStream } from '../utils/faceTracker';
import { useRtcRoom, type RtcRemotePeer } from '../utils/rtcRoom';
import { SeatRemoteVideo } from './SeatRemoteVideo';
import { PublicPlayerProfile, UserProfileModal } from './UserProfileModal';

interface MatchmakingScreenProps {
  tier: TableTier;
  user: UserProfile;
  soundEnabled: boolean;
  cameraQuality?: CameraQuality;
  onCancel: () => void;
  onReadyToPlay: (cameraStream: MediaStream | null, simulatedCam: boolean, roomId: string | null) => void;
  onSendFriendRequest?: (player: PublicPlayerProfile) => void;
  onSendDirectMessage?: (player: PublicPlayerProfile) => void;
  onInviteToGame?: (player: PublicPlayerProfile) => void;
  /** The signed-in user's friends (offer them the free seats). */
  friends?: FriendItem[];
  /** When entered from an accepted invitation: join this exact room. */
  inviteRoomId?: string | null;
}

interface SeatDef {
  id: number;
  name: string;
  searchLabel: string;
  level: number;
  avatar: string;
  seatCls: string;
  flyX: string;
  flyY: string;
}

interface LogEntry {
  id: string;
  kind: 'join' | 'ready' | 'kick' | 'chat';
  sender?: string;
  text: string;
  time: string;
}

const OPPONENT_SEATS: SeatDef[] = [
  {
    id: 1,
    name: 'حریف ۱',
    searchLabel: 'در حال جستجوی رقیب...',
    level: 0,
    avatar: '/assets/av-1.jpg',
    seatCls: 'm-seat m-seat-right',
    flyX: '84.5%',
    flyY: '41.4%',
  },
  {
    id: 2,
    name: 'یار شما',
    searchLabel: 'در حال جستجوی هم‌تیمی...',
    level: 0,
    avatar: '/assets/av-2.jpg',
    seatCls: 'm-seat m-seat-top',
    flyX: '50%',
    flyY: '20.5%',
  },
  {
    id: 3,
    name: 'حریف ۲',
    searchLabel: 'در حال جستجوی رقیب...',
    level: 0,
    avatar: '/assets/av-3.jpg',
    seatCls: 'm-seat m-seat-left',
    flyX: '15.5%',
    flyY: '41.4%',
  },
];

const QUICK_WAITING_PHRASES = [
  'سلام به همه! 👋',
  'بزن بریم شلم!',
  'لطفاً تیک وسط میز رو بزنید ✅',
  'موفق باشید 👑',
];

const READY_TIMEOUT_SECONDS = 60;
const MEDIA_TIMEOUT_SECONDS = 25;

function nowTimeLabel() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function MatchmakingScreen({
  tier,
  user,
  soundEnabled,
  cameraQuality = '480p',
  onCancel,
  onReadyToPlay,
  onSendFriendRequest,
  onSendDirectMessage,
  onInviteToGame,
  friends = [],
  inviteRoomId = null,
}: MatchmakingScreenProps) {
  const { s, num, dir, lang } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const arCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [rawStream, setRawStream] = useState<MediaStream | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const enteredGameRef = useRef(false);

  const [camStatus, setCamStatus] = useState<'pending' | 'granted' | 'denied' | 'simulated'>(
    tier.requiresCameraMic ? 'pending' : 'simulated'
  );
  const [micOn, setMicOn] = useState(Boolean(tier.requiresCameraMic));
  const [camOn, setCamOn] = useState(Boolean(tier.requiresCameraMic));
  const activeCamOn = camStatus === 'granted' && camOn;

  const { compositedStream } = useCompositedFaceStream(
    rawStream,
    activeCamOn,
    user.activeSkin || 'none'
  );
  const effectiveLocalStream = compositedStream || rawStream || streamRef.current;

  const { transform: faceTransform, objectPosition: faceObjectPosition } = useFaceFramedVideo(
    videoRef,
    activeCamOn && !compositedStream,
    arCanvasRef,
    user.activeSkin
  );
  const [mediaCountdown, setMediaCountdown] = useState(MEDIA_TIMEOUT_SECONDS);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [inspectedPlayer, setInspectedPlayer] = useState<PublicPlayerProfile | null>(null);

  // Seats: 0=Me (Bottom), 1=Right, 2=Top (Partner), 3=Left
  const [joinedSeats, setJoinedSeats] = useState<boolean[]>([true, false, false, false]);
  const [readySeats, setReadySeats] = useState<boolean[]>([false, false, false, false]);
  const [readyCountdown, setReadyCountdown] = useState(READY_TIMEOUT_SECONDS);
  const [allFourReady, setAllFourReady] = useState(false);
  const [coinsFlying, setCoinsFlying] = useState(false);

  const [chatInput, setChatInput] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState(
    () => tier.inviteCode || `SHLM-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [room, setRoom] = useState<ServerRoom | null>(null);
  const [inviteSeat, setInviteSeat] = useState<number | null>(null);
  const [seatMenu, setSeatMenu] = useState<{ seat: number; name: string } | null>(null);
  const [seatMenuStep, setSeatMenuStep] = useState<'actions' | 'move'>('actions');
  const [seatActionBusy, setSeatActionBusy] = useState(false);
  const seatPressTimerRef = useRef<number | null>(null);
  const seatPressFiredRef = useRef(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<
    Array<{
      userId: string;
      handle: string;
      displayName: string;
      level: number;
      isVip: boolean;
      status?: 'online' | 'recent' | 'offline';
    }>
  >([]);
  const [friendPresence, setFriendPresence] = useState<FriendPresenceItem[]>([]);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [matchedContacts, setMatchedContacts] = useState<
    Array<{ name: string; handle: string; phone?: string }>
  >([]);
  const roomIdRef = useRef<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>(() => [
    {
      id: 'init_me',
      kind: 'join',
      text: `«${user.displayName}» وارد اتاق انتظار شد.`,
      time: nowTimeLabel(),
    },
  ]);

  const appendLog = (entry: Omit<LogEntry, 'id' | 'time'>) => {
    setLogs((prev) => [
      ...prev.slice(-30),
      {
        ...entry,
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        time: nowTimeLabel(),
      },
    ]);
    if (!chatOpen) {
      setUnreadChatCount((c) => c + 1);
      const notifyText = entry.sender ? `${entry.sender}: ${entry.text}` : entry.text;
      showToast(notifyText);
    }
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2600);
  };

  const myServerSeatIdx = (() => {
    if (!room) return 0;
    const idx = room.seats.findIndex((s) => s.userId === user.id);
    return idx >= 0 ? idx : 0;
  })();

  // Rotate seats so display slot 0 is ALWAYS "me" (bottom), 1=right, 2=partner, 3=left
  const getDisplaySeat = (displaySlot: number) => room?.seats?.[(myServerSeatIdx + displaySlot) % 4];

  // Live camera + voice mesh in the waiting room (same roomId as the match!)
  const [localMediaReady, setLocalMediaReady] = useState(false);
  const rtc = useRtcRoom({
    roomId: room?.id || null,
    enabled: Boolean(room?.id && localMediaReady && effectiveLocalStream && camStatus !== 'denied'),
    displayName: user.displayName,
    localStream: effectiveLocalStream,
    camOn: activeCamOn,
  });
  const remotePeerByUserId = new Map<string, RtcRemotePeer>();
  for (const peer of rtc.remotes) {
    if (peer.userId) {
      remotePeerByUserId.set(peer.userId, peer);
    }
  }

  const joinedCount = joinedSeats.filter(Boolean).length;
  const readyCount = readySeats.filter(Boolean).length;
  const isFourJoined = joinedCount === 4;

  const attachStreamToVideo = (stream: MediaStream | null) => {
    const el = videoRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = true;
    el.playsInline = true;
    void el.play().catch(() => {});
  };

  const requestCamera = async (opts?: { wantVideo?: boolean; wantAudio?: boolean }) => {
    const wantVideo = opts?.wantVideo ?? true;
    const wantAudio = opts?.wantAudio ?? true;
    if (!wantVideo && !wantAudio) return;

    if (wantVideo) setCamStatus('pending');
    const idealDim = cameraQuality === '720p' ? 720 : 480;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('UNSUPPORTED');
      }

      let freshStream: MediaStream | null = null;
      const attempts: MediaStreamConstraints[] = [];
      if (wantVideo && wantAudio) {
        attempts.push(
          {
            video: { facingMode: 'user', width: { ideal: idealDim }, height: { ideal: idealDim } },
            audio: VOICE_AUDIO_CONSTRAINTS,
          },
          { video: true, audio: VOICE_AUDIO_CONSTRAINTS },
          { video: true, audio: true },
          { video: true, audio: false }
        );
      } else if (wantVideo) {
        attempts.push(
          {
            video: { facingMode: 'user', width: { ideal: idealDim }, height: { ideal: idealDim } },
            audio: false,
          },
          { video: true, audio: false }
        );
      } else {
        attempts.push({ video: false, audio: VOICE_AUDIO_CONSTRAINTS }, { video: false, audio: true });
      }

      let lastErr: unknown = null;
      for (const constraints of attempts) {
        try {
          freshStream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastErr = err;
          const name = (err as { name?: string })?.name;
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
            throw err;
          }
        }
      }

      if (!freshStream) {
        throw lastErr || new Error('NO_DEVICE');
      }

      const processedFresh =
        freshStream.getAudioTracks().length > 0
          ? attachEchoSafeAudioToStream(freshStream)
          : freshStream;

      const prevStream = streamRef.current;
      const keepVideo =
        processedFresh.getVideoTracks().length > 0
          ? processedFresh.getVideoTracks()
          : prevStream?.getVideoTracks().filter((t) => t.readyState === 'live') || [];
      const keepAudio =
        processedFresh.getAudioTracks().length > 0
          ? processedFresh.getAudioTracks()
          : prevStream?.getAudioTracks().filter((t) => t.readyState === 'live') || [];

      if (prevStream) {
        if (processedFresh.getVideoTracks().length > 0) {
          prevStream.getVideoTracks().forEach((t) => t.stop());
        }
        if (processedFresh.getAudioTracks().length > 0) {
          stopAudioTracksSafely(prevStream.getAudioTracks());
        }
      }

      const mergedStream = new MediaStream([...keepVideo, ...keepAudio]);
      streamRef.current = mergedStream;
      setRawStream(mergedStream);
      setLocalMediaReady(
        mergedStream.getVideoTracks().some((t) => t.readyState === 'live') ||
          mergedStream.getAudioTracks().some((t) => t.readyState === 'live')
      );

      const hasLiveVideo = mergedStream.getVideoTracks().some((t) => t.readyState === 'live');
      const hasLiveAudio = mergedStream.getAudioTracks().some((t) => t.readyState === 'live');

      if (hasLiveVideo) {
        setCamStatus('granted');
        setCamOn(true);
      } else if (wantVideo) {
        setCamStatus('denied');
        setCamOn(false);
      } else if (!tier.requiresCameraMic) {
        setCamStatus('simulated');
      }

      if (wantAudio) {
        setMicOn(hasLiveAudio);
        if (!hasLiveAudio && hasLiveVideo) {
          showToast('دوربین روشن شد ولی میکروفون روی دستگاه یافت نشد.');
        }
      }

      setMediaCountdown(MEDIA_TIMEOUT_SECONDS);
      attachStreamToVideo(mergedStream);
    } catch (err) {
      const errName = (err as { name?: string; message?: string })?.name || (err as Error)?.message;
      if (wantVideo) {
        setCamStatus('denied');
        setCamOn(false);
      }
      if (wantAudio) {
        setMicOn(false);
      }
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
        showToast('دسترسی دوربین توسط مرورگر رد شد؛ لطفاً مجوز دوربین را تایید کنید.');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError' || errName === 'NO_DEVICE') {
        showToast('دوربین یا وب‌کم روی این دستگاه شناسایی نشد.');
      } else if (errName === 'UNSUPPORTED') {
        showToast('مرورگر در این وضعیت از دسترسی مستقیم دوربین پشتیبانی نمی‌کند.');
      } else {
        showToast('امکان فعال‌سازی دوربین در حال حاضر وجود ندارد.');
      }
    }
  };

  useEffect(() => {
    if (tier.requiresCameraMic) {
      void requestCamera({ wantVideo: true, wantAudio: true });
    }
    return () => {
      if (!enteredGameRef.current) {
        if (streamRef.current) {
          stopStreamSafely(streamRef.current);
          streamRef.current = null;
        }
        setRawStream(null);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier.requiresCameraMic]);

  useEffect(() => {
    if (activeCamOn && effectiveLocalStream) {
      attachStreamToVideo(effectiveLocalStream);
    }
  }, [activeCamOn, effectiveLocalStream]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Mandatory media countdown & auto-exit if camera/mic stays off on required tables
  const mediaViolated =
    tier.requiresCameraMic &&
    camStatus !== 'simulated' &&
    (!camOn || !micOn || camStatus === 'denied');

  useEffect(() => {
    if (!mediaViolated || allFourReady) {
      setMediaCountdown(MEDIA_TIMEOUT_SECONDS);
      return;
    }
    const timer = window.setInterval(() => {
      setMediaCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mediaViolated, allFourReady]);

  useEffect(() => {
    if (!mediaViolated || allFourReady || mediaCountdown > 0) return;
    showToast('به دلیل روشن نکردن دوربین و میکروفون در مهلت مقرر، از میز خارج شدید.');
    const t = window.setTimeout(() => {
      handleCancel();
    }, 900);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaCountdown, mediaViolated, allFourReady]);

  // ---- Real waiting room: join on the server and poll its live state -------
  // No bots: the other seats fill only when real users sit down, join with the
  // invite code, or accept a seat invitation sent from this screen.
  useEffect(() => {
    let cancelled = false;
    let pollTimer: number | undefined;
    try {
      const raw = localStorage.getItem('shelem_matched_contacts');
      if (raw) {
        const parsed = JSON.parse(raw) as Array<{ name?: string; userHandle?: string; phone?: string }>;
        if (Array.isArray(parsed)) {
          setMatchedContacts(
            parsed
              .filter((c) => c.userHandle)
              .map((c) => ({ name: c.name || 'مخاطب', handle: c.userHandle || '', phone: c.phone }))
          );
        }
      }
    } catch {
      // ignore
    }

    const applyRoom = (r: ServerRoom) => {
      if (cancelled) return;
      setRoom(r);
      roomIdRef.current = r.id;
      setInviteCode(r.inviteCode);
      const myIdx = Math.max(0, r.seats.findIndex((s) => s.userId === user.id));
      const rotated = [0, 1, 2, 3].map((rel) => r.seats[(myIdx + rel) % 4]);
      const joined = rotated.map((s) => Boolean(s?.userId));
      const ready = rotated.map((s) => Boolean(s?.userId) && Boolean(s?.ready));
      setJoinedSeats((prev) => {
        rotated.forEach((s, idx) => {
          if (s?.userId && !prev[idx] && s.userId !== user.id) {
            appendLog({ kind: 'join', text: `«${s.name || 'بازیکن'}» وارد اتاق انتظار شد.` });
          }
        });
        return joined;
      });
      setReadySeats(ready);
      if (Array.isArray(r.messages) && r.messages.length > 0) {
        setLogs(
          r.messages.map((m) => ({
            id: m.id,
            kind: m.kind,
            sender: m.sender,
            text: m.text,
            time: m.time,
          }))
        );
      }
    };

    const boot = async () => {
      try {
        const res = await enterRoomOnServer({
          roomId: inviteRoomId || undefined,
          tierId: inviteRoomId ? undefined : tier.id,
          title: tier.title,
          entryCoins: tier.currency === 'COINS' ? tier.entryFee : tier.equivalentCoins || 0,
          entryUsdt: tier.currency === 'USDT' ? tier.entryFee : tier.equivalentUsdt || 0,
          currency: tier.currency,
          isPractice: tier.id.startsWith('practice'),
          isPrivate: tier.isPublic === false,
          inviteCode: inviteRoomId ? undefined : tier.inviteCode,
        });
        if (cancelled) return;
        applyRoom(res.room);
        pollTimer = window.setInterval(async () => {
          const id = roomIdRef.current;
          if (!id) return;
          try {
            const r = await fetchRoomOnServer(id);
            if (cancelled) return;
            const stillSeated = r.room.seats.some((s) => s.userId === user.id);
            if (!stillSeated && r.room.status !== 'playing') {
              // Server removed me from this room (ready-timeout kick / host removal) — close the screen.
              cancelled = true;
              if (pollTimer) window.clearInterval(pollTimer);
              showToast('از این اتاق خارج شدید.');
              onCancel();
              return;
            }
            applyRoom(r.room);
          } catch (err) {
            const status = (err as { status?: number } | null)?.status;
            if (status === 404 || status === 403) {
              // Room was closed/deleted on the server — leave instead of showing a ghost room.
              cancelled = true;
              if (pollTimer) window.clearInterval(pollTimer);
              roomIdRef.current = null;
              showToast(status === 404 ? 'این اتاق بسته شد.' : 'دسترسی به این اتاق برای شما مجاز نیست.');
              onCancel();
            }
            // other errors are transient network hiccups — keep the last snapshot
          }
        }, 1500);
      } catch (err) {
        if (!cancelled) {
          showToast(err instanceof Error ? err.message : 'اتصال به اتاق انتظار برقرار نشد.');
        }
      }
    };
    void boot();

    return () => {
      cancelled = true;
      if (pollTimer) window.clearInterval(pollTimer);
      const id = roomIdRef.current;
      // Only leave the room on cancel/unmount — NEVER when transitioning into the live game!
      if (id && !enteredGameRef.current) {
        void leaveRoomOnServer(id).catch(() => {});
        roomIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ready-check countdown: the server arms room.readyDeadline (60s) once all 4 seats are
  // filled; whoever still hasn't pressed ready is removed from the room at zero.
  useEffect(() => {
    if (!isFourJoined || allFourReady) return;
    const tick = () => {
      const remain = room?.readyDeadline
        ? Math.max(0, Math.ceil((room.readyDeadline - Date.now()) / 1000))
        : READY_TIMEOUT_SECONDS;
      setReadyCountdown((prev) => (prev === remain ? prev : remain));
    };
    tick();
    const interval = window.setInterval(tick, 500);
    return () => window.clearInterval(interval);
  }, [isFourJoined, allFourReady, room?.readyDeadline]);

  // Keep latest callbacks/camera state in refs so the launch timer is never cancelled by re-renders
  const onReadyToPlayRef = useRef(onReadyToPlay);
  const camOnRef = useRef(camOn);
  const camStatusRef = useRef(camStatus);
  useEffect(() => {
    onReadyToPlayRef.current = onReadyToPlay;
    camOnRef.current = camOn;
    camStatusRef.current = camStatus;
  }, [onReadyToPlay, camOn, camStatus]);

  // Step 1: Detect all 4 ready -> fly coins to pot and mark allFourReady
  useEffect(() => {
    if (allFourReady) return;
    if (joinedCount === 4 && readySeats.every(Boolean)) {
      setAllFourReady(true);
      setCoinsFlying(true);
      playUiTone('win', soundEnabled);
      appendLog({
        kind: 'ready',
        text: 'هر ۴ نفر تیک زدند! جمع‌آوری پات و ورود به میز بازی...',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinedCount, readySeats, allFourReady, soundEnabled]);

  // Step 2: Once allFourReady flips true, reliably launch the game after pot collection animation
  useEffect(() => {
    if (!allFourReady || enteredGameRef.current) return;
    const launchTimer = setTimeout(() => {
      if (enteredGameRef.current) return;
      enteredGameRef.current = true;
      onReadyToPlayRef.current(
        effectiveLocalStream || streamRef.current,
        !camOnRef.current || camStatusRef.current !== 'granted',
        roomIdRef.current
      );
    }, 1700);
    return () => clearTimeout(launchTimer);
  }, [allFourReady, effectiveLocalStream]);

  const handleCancel = () => {
    const id = roomIdRef.current;
    if (id) {
      void leaveRoomOnServer(id).catch(() => {});
      roomIdRef.current = null;
    }
    if (streamRef.current) {
      stopStreamSafely(streamRef.current);
      streamRef.current = null;
    }
    setRawStream(null);
    onCancel();
  };

  const handleHostKick = async (serverSeatIdx: number, name: string) => {
    if (allFourReady || seatActionBusy) return;
    const id = roomIdRef.current;
    if (!id) return;
    setSeatActionBusy(true);
    try {
      const res = await kickFromRoomOnServer(id, serverSeatIdx);
      setRoom(res.room);
      const myIdx = Math.max(0, res.room.seats.findIndex((s) => s.userId === user.id));
      const rotated = [0, 1, 2, 3].map((rel) => res.room.seats[(myIdx + rel) % 4]);
      setJoinedSeats(rotated.map((s) => Boolean(s?.userId)));
      setReadySeats(rotated.map((s) => Boolean(s?.userId) && Boolean(s?.ready)));
      setSeatMenu(null);
      setSeatMenuStep('actions');
      showToast(`«${name}» از میز برداشته شد.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در برداشتن بازیکن.');
    } finally {
      setSeatActionBusy(false);
    }
  };

  const handleMoveSeat = async (fromSeat: number, toSeat: number) => {
    if (allFourReady || seatActionBusy || fromSeat === toSeat) return;
    const id = roomIdRef.current;
    if (!id) return;
    setSeatActionBusy(true);
    try {
      const res = await moveRoomSeatOnServer(id, fromSeat, toSeat);
      setRoom(res.room);
      const myIdx = Math.max(0, res.room.seats.findIndex((s) => s.userId === user.id));
      const rotated = [0, 1, 2, 3].map((rel) => res.room.seats[(myIdx + rel) % 4]);
      setJoinedSeats(rotated.map((s) => Boolean(s?.userId)));
      setReadySeats(rotated.map((s) => Boolean(s?.userId) && Boolean(s?.ready)));
      setSeatMenu(null);
      setSeatMenuStep('actions');
      showToast('جای بازیکن عوض شد.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'جابجایی بازیکن ناموفق بود.');
    } finally {
      setSeatActionBusy(false);
    }
  };

  const clearSeatPressTimer = () => {
    if (seatPressTimerRef.current !== null) {
      window.clearTimeout(seatPressTimerRef.current);
      seatPressTimerRef.current = null;
    }
  };

  const startSeatPressTimer = (seat: number, name: string) => {
    clearSeatPressTimer();
    seatPressFiredRef.current = false;
    seatPressTimerRef.current = window.setTimeout(() => {
      seatPressTimerRef.current = null;
      seatPressFiredRef.current = true;
      setSeatMenu({ seat, name });
      setSeatMenuStep('actions');
    }, 420);
  };

  const handleToggleUserReady = async () => {
    if (allFourReady) return;
    const id = roomIdRef.current;
    if (!id) return;
    const willBeReady = !readySeats[0];
    playUiTone(willBeReady ? 'win' : 'click', soundEnabled);
    try {
      const res = await setRoomReadyOnServer(id, willBeReady);
      setRoom(res.room);
      const myIdx = Math.max(0, res.room.seats.findIndex((s) => s.userId === user.id));
      const rotated = [0, 1, 2, 3].map((rel) => res.room.seats[(myIdx + rel) % 4]);
      setJoinedSeats(rotated.map((s) => Boolean(s?.userId)));
      setReadySeats(rotated.map((s) => Boolean(s?.userId) && Boolean(s?.ready)));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ثبت آمادگی ناموفق بود.');
    }
  };

  const isPrivateRoom = Boolean(room?.isPrivate ?? (tier.isPublic === false));
  const isRoomHost = room ? room.hostUserId === user.id : Boolean(tier.isHost ?? true);
  // Custom/private tables are host-managed; official tables never expose kick / seat-move controls.
  const isCustomRoom = Boolean(
    room?.isCustom ||
      room?.isPrivate ||
      room?.tierId?.startsWith('tbl_') ||
      tier.isPublic === false
  );
  const canManageSeats = isRoomHost && isCustomRoom;
  const myPublicInvitesUsed = useMemo(() => {
    if (!room) return 0;
    const pendingCount = room.seats.filter(
      (seat) => !seat.userId && seat.invitedUserId && seat.invitedBy === user.id
    ).length;
    const seatedCount = room.seats.filter(
      (seat) => seat.userId && room.seatInviters?.[seat.userId] === user.id
    ).length;
    return pendingCount + seatedCount;
  }, [room, user.id]);

  const suggestedFriends = useMemo(() => {
    const seatedUserIds = new Set((room?.seats || []).map((seat) => seat.userId).filter(Boolean));
    const seatedHandles = new Set(
      (room?.seats || []).map((seat) => seat.handle?.toLowerCase()).filter(Boolean)
    );
    const merged = new Map<
      string,
      {
        key: string;
        userId?: string;
        name: string;
        handle: string;
        presence: 'in_game' | 'online' | 'recent' | 'offline';
        level?: number;
      }
    >();

    for (const f of friends) {
      const cleanHandle = (f.handle.startsWith('@') ? f.handle : `@${f.handle}`).toLowerCase();
      if (seatedHandles.has(cleanHandle)) continue;
      const localPresence: 'in_game' | 'online' | 'recent' | 'offline' =
        f.status === 'in_game' ? 'in_game' : f.status === 'online' ? 'online' : 'offline';
      merged.set(cleanHandle, {
        key: f.id || cleanHandle,
        name: f.name,
        handle: f.handle.startsWith('@') ? f.handle : `@${f.handle}`,
        presence: localPresence,
        level: f.level,
      });
    }

    for (const srv of friendPresence) {
      const cleanHandle = srv.handle.toLowerCase();
      if (seatedUserIds.has(srv.userId) || seatedHandles.has(cleanHandle)) {
        merged.delete(cleanHandle);
        continue;
      }
      merged.set(cleanHandle, {
        key: srv.userId,
        userId: srv.userId,
        name: srv.displayName,
        handle: srv.handle,
        presence: srv.status,
        level: srv.level,
      });
    }

    const order: Record<'in_game' | 'online' | 'recent' | 'offline', number> = {
      in_game: 0,
      online: 1,
      recent: 2,
      offline: 3,
    };
    return Array.from(merged.values()).sort((a, b) => order[a.presence] - order[b.presence]);
  }, [friends, friendPresence, room]);

  const openInviteModal = (seatIdx: number) => {
    if (isPrivateRoom && !isRoomHost) {
      showToast(s.matchmaking.privateHostOnlyNote);
      return;
    }
    const targetSeat = room?.seats[seatIdx];
    const replacingOwnInvite = Boolean(targetSeat?.invitedUserId && targetSeat?.invitedBy === user.id);
    if (!isPrivateRoom && myPublicInvitesUsed >= 1 && !replacingOwnInvite) {
      showToast(s.matchmaking.publicInviteLimitReached);
      return;
    }
    playUiTone('click', soundEnabled);
    setInviteSeat(seatIdx);
    setLookupQuery('');
    setLookupResults([]);
    void fetchFriendsPresenceOnServer(friends.map((f) => f.handle))
      .then((res) => setFriendPresence(res.friends || []))
      .catch(() => {});
  };

  const sendSeatInvite = async (
    payload: { handle?: string; userId?: string; phone?: string },
    label: string
  ) => {
    const id = roomIdRef.current;
    if (!id || inviteSeat == null) return;
    setInviteBusy(true);
    try {
      const res = await inviteToRoomOnServer(id, { seat: inviteSeat, ...payload });
      if ((res as { room?: ServerRoom }).room) {
        setRoom((res as { room?: ServerRoom }).room!);
      }
      showToast(
        res.notified
          ? `دعوت برای «${label}» ارسال شد.`
          : `دعوت برای «${label}» ثبت شد (طبق حریم خصوصی، اعلانی ارسال نشد).`
      );
      setInviteSeat(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ارسال دعوت ناموفق بود.');
    } finally {
      setInviteBusy(false);
    }
  };

  const runUserLookup = async () => {
    const q = lookupQuery.trim();
    if (q.length < 2) return;
    try {
      const res = await lookupUsersOnServer(q);
      setLookupResults(res.users || []);
    } catch {
      setLookupResults([]);
    }
  };

  const toggleMic = () => {
    playUiTone('click', soundEnabled);
    const liveAudio = streamRef.current?.getAudioTracks().filter((tr) => tr.readyState === 'live') || [];
    if (liveAudio.length > 0) {
      const next = !micOn;
      setStreamMicEnabled(streamRef.current, next);
      setMicOn(next);
    } else {
      void requestCamera({ wantVideo: camOn, wantAudio: true });
    }
  };

  const toggleCam = () => {
    playUiTone('click', soundEnabled);
    const liveVideo = streamRef.current?.getVideoTracks().filter((tr) => tr.readyState === 'live') || [];
    if (liveVideo.length > 0) {
      const next = !camOn;
      liveVideo.forEach((tr) => {
        tr.enabled = next;
      });
      setCamOn(next);
      if (next && streamRef.current) {
        window.setTimeout(() => attachStreamToVideo(streamRef.current), 20);
      }
    } else {
      void requestCamera({ wantVideo: true, wantAudio: micOn });
    }
  };

  const submitChatMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    playUiTone('click', soundEnabled);
    setChatInput('');
    setEmoteOpen(false);
    const id = roomIdRef.current;
    if (id) {
      void sendRoomChatOnServer(id, trimmed)
        .then((res) => {
          setRoom(res.room);
          if (Array.isArray(res.room.messages)) {
            setLogs(
              res.room.messages.map((m) => ({
                id: m.id,
                kind: m.kind,
                sender: m.sender,
                text: m.text,
                time: m.time,
              }))
            );
          }
        })
        .catch(() => {
          showToast('ارسال پیام ناموفق بود.');
        });
    } else {
      appendLog({ kind: 'chat', sender: user.displayName, text: trimmed });
    }
  };

  const totalPot = tier.entryFee * 4;
  const totalPotLabel =
    tier.entryFee <= 0
      ? 'رایگان'
      : tier.currency === 'USDT'
      ? `${formatUsdt(totalPot)} توکر`
      : `${formatCoins(totalPot)}`;

  const circleRadius = 45;
  const circleCircumference = 2 * Math.PI * circleRadius;
  const timerRatio = Math.max(0, Math.min(1, readyCountdown / READY_TIMEOUT_SECONDS));
  const strokeDashoffset = circleCircumference * (1 - timerRatio);

  const headerStatusTitle = allFourReady
    ? lang === 'en'
      ? 'All ready! Starting match...'
      : 'همه آماده! جمع‌آوری پات...'
    : isFourJoined
    ? lang === 'en'
      ? 'All 4 seated · Tap Ready'
      : 'تکمیل ۴ نفر · تایید وسط میز'
    : s.matchmaking.waitingForOthers;

  return (
    <div className="mm" dir="ltr">
      {/* Completed Full-Width Layered Header (m2-header.png) */}
      <header className="m-tophdr">
        <div className="m-hdr-tier" dir={dir}>
          <img className="m-hdr-cup" src="/assets/ui-m/m-badge.png" alt="" />
          <div className="m-hdr-tier-tx">
            <b>{tier.title.split('-')[0].trim()}</b>
            <span>{tier.subtitle.split('·')[0].trim()}</span>
          </div>
        </div>

        <div className="m-hdr-status" dir={dir}>
          <div className={`m-spin-dots ${allFourReady ? 'done' : ''}`} aria-hidden="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <span key={i} style={{ '--i': i } as React.CSSProperties} />
            ))}
          </div>
          <span className="m-hdr-title">{headerStatusTitle}</span>
        </div>

        <div className="m-hdr-sub" dir={dir}>
          {s.tables.entryFee}:{' '}
          {tier.currency === 'USDT' ? `${num(tier.entryFee.toFixed(2))} توکر` : `${num(tier.entryFee)} ${s.common.coin}`}{' '}
          · {s.tables.targetScore} {num(tier.targetScore || 500)}
          {tier.antiCheat ? ` · ${s.tables.antiCheat} ✓` : ''} · {num(readyCount)}/{num(4)} {s.common.ready} ·{' '}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(inviteCode).catch(() => {});
              playUiTone('click', soundEnabled);
              showToast(`${s.common.copied}: ${inviteCode}`);
            }}
            className="underline font-mono text-[#f5d87d] cursor-pointer"
          >
            {inviteCode}
          </button>
        </div>

        <button
          type="button"
          onClick={handleCancel}
          className="hl m-back"
          aria-label={s.matchmaking.leaveBtn}
        />
      </header>

      <div className="m-ground-stage">
        {tier.requiresCameraMic && (
          <div className="m-cam-pill" dir="rtl">
            {camStatus === 'granted' ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>دوربین و میکروفون زنده متصل است</span>
              </>
            ) : camStatus === 'denied' ? (
              <>
                <VideoOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>دسترسی دوربین بسته است</span>
                <button
                  type="button"
                  onClick={() => void requestCamera({ wantVideo: true, wantAudio: true })}
                  className="px-2 py-0.5 rounded-md bg-[#f5d87d] text-[#1a1004] font-extrabold cursor-pointer"
                >
                  تلاش
                </button>
                <button
                  type="button"
                  onClick={() => setCamStatus('simulated')}
                  className="px-2 py-0.5 rounded-md border border-[#2dd4bf]/60 text-[#2dd4bf] font-bold cursor-pointer"
                >
                  آواتار
                </button>
              </>
            ) : camStatus === 'pending' ? (
              <>
                <Video className="w-3.5 h-3.5 text-[#2dd4bf] shrink-0" />
                <span>در حال دریافت مجوز دوربین و صوت...</span>
              </>
            ) : (
              <span>حالت آواتار آماده است</span>
            )}
          </div>
        )}

        <img className="m-compass" src="/assets/ui-m/m2-compass.png" alt="" aria-hidden="true" />

        {coinsFlying && (
          <div className="m-fly-layer" aria-hidden="true">
            {[
              { sx: '50%', sy: '60.8%' },
              ...OPPONENT_SEATS.map((o) => ({ sx: o.flyX, sy: o.flyY })),
            ].map((pos, seatIdx) =>
              [0, 1, 2].map((coinIdx) => (
                <span
                  key={`${seatIdx}_${coinIdx}`}
                  className="m-fly-coin"
                  style={
                    {
                      '--sx': pos.sx,
                      '--sy': pos.sy,
                      animationDelay: `${coinIdx * 95}ms`,
                    } as React.CSSProperties
                  }
                />
              ))
            )}
          </div>
        )}

        <button
          type="button"
          disabled={allFourReady}
          onClick={handleToggleUserReady}
          className={`m-center-btn ${
            allFourReady
              ? 'is-pot'
              : isFourJoined && readySeats[0]
              ? 'is-lit'
              : isFourJoined
              ? 'is-invite'
              : 'is-wait'
          }`}
          dir="rtl"
          aria-label={allFourReady ? `پات کل ${totalPotLabel}` : 'تایید آمادگی ورود به بازی'}
        >
          {isFourJoined && !allFourReady && (
            <svg className="m-center-ring" viewBox="0 0 100 100" aria-hidden="true">
              <circle className="m-ring-track" cx="50" cy="50" r={circleRadius} />
              <circle
                className={`m-ring-prog ${readyCountdown <= 6 ? 'urgent' : ''}`}
                cx="50"
                cy="50"
                r={circleRadius}
                strokeDasharray={circleCircumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
          )}

          <div className="m-center-inner">
            {allFourReady ? (
              <>
                <span className="m-pot-lbl">پات کل</span>
                <b className="m-pot-val tabular-nums" dir="ltr">
                  {totalPotLabel}
                </b>
              </>
            ) : readySeats[0] ? (
              <>
                <Check className="m-center-chk" />
                <span className="m-center-sec tabular-nums">
                  {num(readyCount)}/{num(4)} · {num(readyCountdown)}s
                </span>
              </>
            ) : !isFourJoined ? (
              <>
                <span className="m-wait-cnt">{num(joinedCount)}/{num(4)}</span>
                <span className="m-wait-sub">{s.matchmaking.readyBtn}</span>
              </>
            ) : (
              <>
                <Check className="m-center-chk" />
                <span className="m-center-go">{s.matchmaking.readyBtn}</span>
                <span className="m-center-sec tabular-nums">{num(readyCountdown)}s</span>
              </>
            )}
          </div>
        </button>

        {OPPONENT_SEATS.map((opp) => {
          const seatInfo = getDisplaySeat(opp.id);
          const serverSeatIdx = seatInfo?.seat ?? (myServerSeatIdx + opp.id) % 4;
          const joined = Boolean(seatInfo?.userId);
          const isReady = Boolean(seatInfo?.ready);
          const displayName = joined ? seatInfo?.name || opp.name : '';
          const displayLevel = joined ? seatInfo?.level ?? opp.level : opp.level;
          const displayAvatar = seatInfo?.avatarUrl || opp.avatar;
          const remotePeer = seatInfo?.userId ? remotePeerByUserId.get(seatInfo.userId) : undefined;
          const invitedName =
            !joined && seatInfo?.invitedUserId ? seatInfo.invitedName || s.common.players : '';
          const canManageThisSeat =
            canManageSeats && Boolean(seatInfo?.userId) && seatInfo?.userId !== user.id;
          return (
            <div
              key={opp.id}
              onClick={() => {
                if (seatPressFiredRef.current) {
                  seatPressFiredRef.current = false;
                  return;
                }
                if (joined) {
                  playUiTone('click', soundEnabled);
                  setInspectedPlayer({
                    id: seatInfo?.userId || `opp_${opp.id}`,
                    displayName,
                    handle: seatInfo?.handle || `@${displayName.replace(/\s+/g, '_')}`,
                    avatarUrl: displayAvatar,
                    level: displayLevel,
                    isVip: Boolean(seatInfo?.isVip),
                    phoneVerified: true,
                    gamesPlayed: 0,
                    wins: 0,
                    shelemCount: 0,
                    leagueRank: 0,
                    bio: '',
                  });
                }
              }}
              onPointerDown={() => {
                if (canManageThisSeat) startSeatPressTimer(serverSeatIdx, displayName);
              }}
              onPointerUp={clearSeatPressTimer}
              onPointerLeave={clearSeatPressTimer}
              onPointerCancel={clearSeatPressTimer}
              onContextMenu={(e) => {
                if (canManageThisSeat) e.preventDefault();
              }}
              className={`${opp.seatCls} ${joined ? 'is-joined cursor-pointer' : ''} ${isReady ? 'is-ready' : ''}`}
            >
              {joined ? (
                <>
                  <div className="m-seat-box">
                    <div className="m-seat-av-hole">
                      <SeatRemoteVideo
                        stream={remotePeer?.stream}
                        camOn={remotePeer?.camOn}
                        fallbackAvatarUrl={displayAvatar}
                        fallbackAlt={displayName}
                      />
                    </div>
                    <div className="m-seat-lv">
                      <span>{num(displayLevel)}</span>
                    </div>
                    <div className="m-seat-nm" dir={dir}>
                      <span>{displayName}</span>
                    </div>
                  </div>
                  {isReady ? (
                    <img className="m-seat-ready-pill" src="/assets/ui-m/m2-ready-pill.png" alt={s.common.ready} />
                  ) : (
                    <span className="m-seat-wait-pill" dir={dir}>
                      {s.common.notReady}
                    </span>
                  )}
                </>
              ) : (
                <>
                  {(() => {
                    const seatReservedByOther =
                      Boolean(seatInfo?.invitedUserId) && seatInfo?.invitedBy !== user.id;
                    const canInviteThisSeat = isPrivateRoom
                      ? isRoomHost
                      : !seatReservedByOther &&
                        (myPublicInvitesUsed < 1 || seatInfo?.invitedBy === user.id);

                    return (
                      <>
                        <div className="m-seat-search">
                          {canInviteThisSeat ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openInviteModal(serverSeatIdx);
                              }}
                              className="m-seat-plus-btn"
                              aria-label={s.matchmaking.inviteBtn}
                              title={s.matchmaking.inviteModalTitle}
                            >
                              <Plus className="m-seat-plus-icon" strokeWidth={2.75} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                showToast(
                                  isPrivateRoom
                                    ? s.matchmaking.privateHostOnlyNote
                                    : s.matchmaking.publicInviteLimitReached
                                );
                              }}
                              className="m-seat-wait-badge cursor-pointer bg-transparent border-0"
                              aria-label={s.matchmaking.waitingSeat}
                            >
                              <Users className="w-6 h-6 opacity-55" />
                            </button>
                          )}
                        </div>
                        <div className="m-seat-plate" dir={dir}>
                          <span>
                            {invitedName
                              ? `${s.matchmaking.invited}: ${invitedName}`
                              : s.matchmaking.waitingSeat}
                          </span>
                        </div>
                      </>
                    );
                  })()}
                </>
              )}
            </div>
          );
        })}

        {mediaViolated && (
          <div className="m-media-alert" dir={dir}>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              {s.tables.mediaRequired} ({num(mediaCountdown)}s)
            </span>
          </div>
        )}

        <div
          onClick={() => {
            playUiTone('click', soundEnabled);
            setInspectedPlayer({
              id: user.id,
              displayName: user.displayName,
              handle: user.handle,
              avatarUrl: user.avatarUrl || '/assets/av-me.jpg',
              level: user.level,
              isVip: user.isVip,
              phoneVerified: user.phoneVerified,
              gamesPlayed: user.gamesPlayed,
              wins: user.wins,
              shelemCount: user.shelemCount,
              leagueRank: user.leagueRank,
              bio: user.bio,
            });
          }}
          className={`m-seat m-seat-me is-joined cursor-pointer ${readySeats[0] ? 'is-ready' : ''}`}
        >
          <div className="m-me-box">
            <div className="m-me-hole">
              {activeCamOn && effectiveLocalStream ? (
                <div className="m-me-vidwrap">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={compositedStream ? 'composited' : ''}
                    style={
                      compositedStream
                        ? { transform: 'scaleX(-1)', objectPosition: '50% 50%' }
                        : { transform: faceTransform, objectPosition: faceObjectPosition }
                    }
                    onLoadedMetadata={(e) => {
                      void e.currentTarget.play().catch(() => {});
                    }}
                  />
                  {!compositedStream && (
                    <canvas
                      ref={arCanvasRef}
                      className="ar-overlay-canvas"
                      style={{ transform: faceTransform }}
                    />
                  )}
                </div>
              ) : (
                <img
                  src={user.avatarUrl || '/assets/av-me.jpg'}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                />
              )}
            </div>
            <div className="m-me-lv">
              <span>{num(user.level)}</span>
            </div>
            {user.isVip && <img className="m-me-vip" src="/assets/ui-m/m2-lv-vip.png" alt="VIP" />}
            <div className="m-me-plate" dir={dir}>
              <span>{user.displayName}</span>
            </div>
          </div>

          {readySeats[0] ? (
            <img className="m-seat-ready-pill me" src="/assets/ui-m/m2-ready-pill.png" alt={s.common.ready} />
          ) : (
            <span className="m-seat-wait-pill me" dir={dir}>
              {isFourJoined ? s.matchmaking.readyBtn : s.matchmaking.waitingForOthers}
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          setChatOpen((p) => {
            if (!p) setUnreadChatCount(0);
            return !p;
          });
        }}
        className="m-chat-toggle"
        dir={dir}
        aria-label={chatOpen ? s.common.close : s.friends.tabFriends}
      >
        <MessageSquare className="w-3.5 h-3.5" />
        <span>{chatOpen ? s.common.close : lang === 'en' ? 'Chat & Events' : 'گفتگو و رویدادها'}</span>
        {!chatOpen && unreadChatCount > 0 && (
          <span className="m-chat-badge">{num(unreadChatCount)}</span>
        )}
      </button>

      {chatOpen && (
        <div className="m-logbox" dir={dir}>
          <div className="m-logscroll">
            {logs.map((entry) => (
              <div key={entry.id} className={`m-logitem ${entry.kind}`}>
                {entry.kind === 'chat' ? (
                  <p>
                    <b className="m-log-sender">{entry.sender}:</b> {entry.text}
                  </p>
                ) : (
                  <p className="m-log-sys">• {entry.text}</p>
                )}
                <span className="m-log-time tabular-nums">{entry.time}</span>
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        </div>
      )}

      {emoteOpen && (
        <div className="m-emote-pop" dir="rtl">
          {QUICK_WAITING_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => submitChatMessage(phrase)}
              className="m-emote-btn"
            >
              {phrase}
            </button>
          ))}
        </div>
      )}

      <form
        className="chattray"
        onSubmit={(e) => {
          e.preventDefault();
          submitChatMessage(chatInput);
        }}
      >
        <input
          type="text"
          dir={dir}
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder={s.matchmaking.chatPlaceholder}
          className="ct-input"
        />
        <button
          id="dshChatMic"
          type="button"
          onClick={toggleMic}
          className={`ct-btn ${micOn ? '' : 'off'}`}
          aria-label={s.matchmaking.micOn}
        />
        <button
          id="dshChatCam"
          type="button"
          onClick={toggleCam}
          className={`ct-btn ${camOn ? '' : 'off'}`}
          aria-label={s.matchmaking.cameraOn}
        />
        <button
          id="dshChatEmoji"
          type="button"
          onClick={() => setEmoteOpen((p) => !p)}
          className="ct-btn"
          aria-label={s.game.quickEmotes}
        />
        <button
          id="dshChatGift"
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(inviteCode).catch(() => {});
            playUiTone('click', soundEnabled);
            showToast(`${s.common.copied}: ${inviteCode}`);
            appendLog({ kind: 'join', text: `${s.common.copied}: ${inviteCode}` });
          }}
          className="ct-btn"
          aria-label={s.common.copy}
        />
      </form>

      {toastMsg && (
        <div className="hnotice show" dir={dir}>
          {toastMsg}
        </div>
      )}

      {inviteSeat !== null && (
        <div
          className="fixed inset-0 z-[140] bg-black/75 flex items-center justify-center p-4"
          dir={dir}
          onClick={() => setInviteSeat(null)}
        >
          <div
            className="w-full max-w-[380px] max-h-[80dvh] rounded-2xl border border-[#d4af37]/45 bg-[linear-gradient(180deg,#092b24_0%,#051916_100%)] p-4 space-y-3 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-black text-[#f5d87d] flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" />
                <span>{s.matchmaking.inviteModalTitle} ({num(inviteSeat + 1)})</span>
              </div>
              <button
                type="button"
                onClick={() => setInviteSeat(null)}
                className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Search by @handle or phone */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                dir="ltr"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runUserLookup();
                  }
                }}
                placeholder={s.matchmaking.searchPlaceholder}
                className="flex-1 min-w-0 rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#f5d87d]"
              />
              <button
                type="button"
                disabled={inviteBusy}
                onClick={() => void runUserLookup()}
                className="royal-btn-emerald px-3 py-2 rounded-xl text-xs font-bold text-white cursor-pointer shrink-0"
              >
                {s.common.search}
              </button>
            </div>
            <div className="rounded-xl bg-[#041812] border border-[#d4af37]/25 px-3 py-1.5 text-[10px] text-[#f5d87d]/90">
              {isPrivateRoom ? s.matchmaking.privateHostOnlyNote : s.matchmaking.publicOneInviteNote}
            </div>

            {lookupResults.length > 0 && (
              <div className="space-y-1.5">
                {lookupResults.map((u) => (
                  <div
                    key={u.userId}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#051f19] border border-[#2dd4bf]/30 p-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-[#fdf4e2] truncate flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            u.status === 'online'
                              ? 'bg-emerald-400'
                              : u.status === 'recent'
                              ? 'bg-amber-400'
                              : 'bg-slate-500'
                          }`}
                        />
                        <span className="truncate">{u.displayName}</span>
                      </div>
                      <div className="text-[10px] text-[#a9c2dc] font-mono truncate">
                        {u.handle} · {s.common.level} {num(u.level)}
                        {u.status === 'online'
                          ? ` · ${s.common.online}`
                          : u.status === 'recent'
                          ? ` · ${s.matchmaking.recentlyOnline}`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={inviteBusy}
                      onClick={() => void sendSeatInvite({ userId: u.userId }, u.displayName)}
                      className="royal-btn-gold px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold text-[#211404] cursor-pointer shrink-0"
                    >
                      {s.matchmaking.inviteBtn}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Suggested Online & Recently Active Friends */}
            {suggestedFriends.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-bold text-[#7ef3cf]">{s.matchmaking.onlineFriends}</div>
                  <span className="text-[10px] text-[#a9c2dc]">{num(suggestedFriends.length)}</span>
                </div>
                {suggestedFriends.slice(0, 6).map((f) => (
                  <div
                    key={f.key}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#051f19] border border-[#d4af37]/25 p-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-[#fdf4e2] truncate flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            f.presence === 'in_game'
                              ? 'bg-amber-300 shadow-[0_0_6px_rgba(253,224,71,0.8)]'
                              : f.presence === 'online'
                              ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                              : f.presence === 'recent'
                              ? 'bg-amber-400'
                              : 'bg-slate-500'
                          }`}
                        />
                        <span className="truncate">{f.name}</span>
                      </div>
                      <div className="text-[10px] text-[#a9c2dc] font-mono truncate">
                        {f.handle}
                        {f.presence === 'in_game'
                          ? ' · در حال بازی'
                          : f.presence === 'online'
                          ? ` · ${s.common.online}`
                          : f.presence === 'recent'
                          ? ` · ${s.matchmaking.recentlyOnline}`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={inviteBusy}
                      onClick={() =>
                        void sendSeatInvite(f.userId ? { userId: f.userId } : { handle: f.handle }, f.name)
                      }
                      className="royal-btn-gold px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold text-[#211404] cursor-pointer shrink-0"
                    >
                      {s.matchmaking.inviteBtn}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Registered phone contacts */}
            {matchedContacts.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-[#d9c79b]">{s.matchmaking.tabContacts}</div>
                {matchedContacts.slice(0, 6).map((c) => (
                  <div
                    key={c.handle}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#051f19] border border-[#2dd4bf]/25 p-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-[#fdf4e2] truncate">{c.name}</div>
                      <div className="text-[10px] text-[#a9c2dc] font-mono truncate">{c.handle}</div>
                    </div>
                    <button
                      type="button"
                      disabled={inviteBusy}
                      onClick={() => void sendSeatInvite({ handle: c.handle }, c.name)}
                      className="royal-btn-gold px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold text-[#211404] cursor-pointer shrink-0"
                    >
                      {s.matchmaking.inviteBtn}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[10px] text-[#a9c2dc]/80 leading-relaxed">
              دعوت‌ها به‌صورت اعلان برای کاربر ارسال می‌شوند؛ اگر کاربر اجازهٔ دعوت‌شدن را محدود کرده باشد،
              درخواست رد می‌شود.
            </p>
          </div>
        </div>
      )}

      {seatMenu !== null && (
        <div
          className="fixed inset-0 z-[150] bg-black/75 flex items-center justify-center p-4"
          dir={dir}
          onClick={() => {
            setSeatMenu(null);
            setSeatMenuStep('actions');
          }}
        >
          <div
            className="w-full max-w-[320px] rounded-2xl border border-[#d4af37]/45 bg-[linear-gradient(180deg,#092b24_0%,#051916_100%)] p-4 space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-black text-[#f5d87d] flex items-center justify-between gap-2">
              <span className="truncate">{seatMenu.name}</span>
              <button
                type="button"
                onClick={() => {
                  setSeatMenu(null);
                  setSeatMenuStep('actions');
                }}
                className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {seatMenuStep === 'actions' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={seatActionBusy}
                  onClick={() => void handleHostKick(seatMenu.seat, seatMenu.name)}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-rose-800/80 border border-rose-400/40 px-3 py-2.5 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                >
                  <UserX className="w-4 h-4" />
                  <span>حذف از میز</span>
                </button>
                <button
                  type="button"
                  disabled={seatActionBusy}
                  onClick={() => setSeatMenuStep('move')}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#06231c] border border-[#d4af37]/35 px-3 py-2.5 text-xs font-extrabold text-[#f5d87d] cursor-pointer disabled:opacity-50"
                >
                  <span>⇄ جابجایی بازیکن</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-[#d9c79b]">انتخاب صندلی مقصد:</div>
                {room?.seats
                  .filter((s) => s.seat !== seatMenu.seat)
                  .map((s) => {
                    const occName = s.userId ? s.name || `#${s.seat + 1}` : 'خالی';
                    return (
                      <button
                        key={s.seat}
                        type="button"
                        disabled={seatActionBusy}
                        onClick={() => void handleMoveSeat(seatMenu.seat, s.seat)}
                        className="w-full rounded-xl bg-[#06231c] border border-[#2dd4bf]/30 px-3 py-2.5 text-xs font-extrabold text-[#fdf4e2] cursor-pointer disabled:opacity-50"
                      >
                        {`صندلی ${num(s.seat + 1)} • ${occName}`}
                      </button>
                    );
                  })}
              </div>
            )}

            <button
              type="button"
              disabled={seatActionBusy}
              onClick={() => {
                if (seatMenuStep === 'move') setSeatMenuStep('actions');
                else {
                  setSeatMenu(null);
                  setSeatMenuStep('actions');
                }
              }}
              className="w-full rounded-xl bg-transparent border border-[#d4af37]/25 px-3 py-2 text-[11px] font-bold text-[#a9c2dc] cursor-pointer disabled:opacity-50"
            >
              بازگشت
            </button>
          </div>
        </div>
      )}

      {inspectedPlayer && (
        <UserProfileModal
          player={inspectedPlayer}
          currentUser={user}
          soundEnabled={soundEnabled}
          onClose={() => setInspectedPlayer(null)}
          onSendFriendRequest={(p) => {
            onSendFriendRequest?.(p);
            showToast(`درخواست دوستی به ${p.displayName} ارسال و ثبت شد.`);
          }}
          onSendDirectMessage={(p) => {
            onSendDirectMessage?.(p);
            showToast(`پیام به ${p.displayName} در بخش دوستان باز شد.`);
          }}
          onInviteToGame={(p) => {
            onInviteToGame?.(p);
            showToast(`دعوت‌نامه حضور در میز برای ${p.displayName} ارسال شد.`);
          }}
        />
      )}
    </div>
  );
}
