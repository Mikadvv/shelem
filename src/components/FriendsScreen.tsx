import React, { useEffect, useState } from 'react';
import { ChevronRight, Eye, Gamepad2, Phone, Plus, Search, Send, Share2, Sparkles, UserCheck, UserPlus, Users } from 'lucide-react';
import { CardBackId } from './ShelemAssets';
import { FriendItem, TableThemeId, UserProfile } from '../types/shelem';
import {
  INITIAL_DEVICE_CONTACTS,
  PhoneContact,
  generateInviteLink,
  normalizePhone,
  pickAndSyncDeviceContacts,
  hasNativeContactsBridge,
  nativeContactsGranted,
  requestNativeContactsPermission,
} from '../utils/contactsService';
import {
  fetchDirectMessagesOnServer,
  fetchFriendLiveGame,
  fetchUserPublicProfileOnServer,
  LiveSpectateSnapshot,
  matchPhoneContactsOnServer,
  sendDirectMessageOnServer,
  ServerDirectMessageView,
  waitForDirectMessagesOnServer,
} from '../utils/apiClient';
import { playUiTone, toFa } from '../utils/formatters';
import { LiveSpectatorTable } from './GameTableScreen';
import { AvatarPortrait } from './ShelemAssets';
import { PublicPlayerProfile, UserProfileModal } from './UserProfileModal';

interface FriendsScreenProps {
  user: UserProfile;
  friends: FriendItem[];
  cardBack?: CardBackId;
  tableTheme?: TableThemeId;
  soundEnabled: boolean;
  initialChatFriendId?: string | null;
  onClearInitialChat?: () => void;
  onEnsureSession?: () => Promise<void>;
  onSendMessage: (friendId: string, text: string) => void;
  onAddFriend: (
    handle: string,
    displayName?: string
  ) => Promise<{ ok: boolean; error?: string; friendId?: string }> | void;
  onInviteToTable: (friendName: string) => void;
  onRequestAuth: () => void;
}

const STATUS_LABELS: Record<FriendItem['status'], { text: string; color: string }> = {
  online: { text: 'آنلاین', color: 'text-emerald-400' },
  in_game: { text: 'در حال بازی', color: 'text-[#f5d87d]' },
  offline: { text: 'آفلاین', color: 'text-[#d9c79b]/55' },
};

export function FriendsScreen({
  user,
  friends,
  cardBack,
  tableTheme,
  soundEnabled,
  initialChatFriendId,
  onClearInitialChat,
  onEnsureSession,
  onSendMessage,
  onAddFriend,
  onInviteToTable,
  onRequestAuth,
}: FriendsScreenProps) {
  const [activeTab, setActiveTab] = useState<'friends' | 'contacts'>('friends');
  const [selectedId, setSelectedId] = useState<string | null>(initialChatFriendId || null);
  const [inspectedPlayer, setInspectedPlayer] = useState<PublicPlayerProfile | null>(null);
  const [spectateTargetHandle, setSpectateTargetHandle] = useState<string | null>(null);
  const [spectateLoading, setSpectateLoading] = useState(false);
  const [spectateError, setSpectateError] = useState<string | null>(null);
  const [spectateSnapshot, setSpectateSnapshot] = useState<LiveSpectateSnapshot | null>(null);
  const [contacts, setContacts] = useState<PhoneContact[]>(INITIAL_DEVICE_CONTACTS);
  const [syncing, setSyncing] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newFriendHandle, setNewFriendHandle] = useState('');
  const [draftMsg, setDraftMsg] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [addingFriend, setAddingFriend] = useState(false);
  const [chatHistory, setChatHistory] = useState<
    Record<string, { id: string; fromMe: boolean; text: string; time: string; createdAt?: number }[]>
  >({});

  useEffect(() => {
    if (initialChatFriendId) {
      setSelectedId(initialChatFriendId);
      setActiveTab('friends');
      onClearInitialChat?.();
    }
  }, [initialChatFriendId, onClearInitialChat]);

  // Android shell: auto-read the phone contacts (with READ_CONTACTS), match them
  // against the server and show the registered ones as suggested friends.
  useEffect(() => {
    if (user.isGuest) return;
    if (!hasNativeContactsBridge()) return;
    let cancelled = false;
    let tries = 0;
    const syncNow = async () => {
      const res = await pickAndSyncDeviceContacts(contacts);
      if (!cancelled && res.contacts.length > 0) setContacts(res.contacts);
    };
    if (nativeContactsGranted()) {
      void syncNow();
    } else {
      requestNativeContactsPermission();
      const timer = window.setInterval(() => {
        tries += 1;
        if (cancelled || tries > 60) {
          window.clearInterval(timer);
          return;
        }
        if (nativeContactsGranted()) {
          window.clearInterval(timer);
          void syncNow();
        }
      }, 500);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.isGuest]);

  // Silent background refresh for fullscreen live spectator mode (no refresh bar/button needed)
  useEffect(() => {
    if (!spectateTargetHandle) return;
    const timer = window.setInterval(() => {
      void fetchFriendLiveGame(spectateTargetHandle)
        .then((res) => {
          setSpectateSnapshot(res.snapshot);
          setSpectateError(null);
        })
        .catch(() => {
          // keep last valid snapshot quietly on transient errors
        });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [spectateTargetHandle]);

  const selectedFriend = friends.find((f) => f.id === selectedId) || null;

  // Load real server direct message history when opening a conversation
  useEffect(() => {
    if (user.isGuest || !selectedFriend) return;
    let cancelled = false;
    setChatLoading(true);
    setChatError(null);
    const loadHistory = async () => {
      try {
        await onEnsureSession?.();
        const res = await fetchDirectMessagesOnServer(selectedFriend.handle);
        if (cancelled) return;
        setChatHistory((prev) => ({
          ...prev,
          [selectedFriend.id]: (res.messages || []).map((m) => ({
            id: m.id,
            fromMe: Boolean(m.fromMe ?? m.fromUserId === user.id),
            text: m.text,
            time: m.time,
            createdAt: m.createdAt,
          })),
        }));
      } catch (err) {
        if (!cancelled) {
          setChatError(
            err instanceof Error ? err.message : 'دریافت پیام‌ها از سرور ناموفق بود.'
          );
        }
      } finally {
        if (!cancelled) setChatLoading(false);
      }
    };
    void loadHistory();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.isGuest, selectedFriend?.id, selectedFriend?.handle]);

  // Real-time incoming message long-poll (idempotent merge by message id, auto-reconnect)
  useEffect(() => {
    if (user.isGuest) return;
    let cancelled = false;
    let lastTs = Date.now() - 1000;
    let controller: AbortController | null = null;

    const mergeIncoming = (incoming: ServerDirectMessageView[]) => {
      if (!incoming.length) return;
      for (const m of incoming) {
        if (m.createdAt > lastTs) lastTs = m.createdAt;
      }
      setChatHistory((prev) => {
        const next = { ...prev };
        for (const m of incoming) {
          const threadKey = m.fromUserId === user.id ? m.toUserId : m.fromUserId;
          const existing = next[threadKey] || [];
          if (existing.some((item) => item.id === m.id)) continue;
          next[threadKey] = [
            ...existing,
            {
              id: m.id,
              fromMe: m.fromUserId === user.id,
              text: m.text,
              time: m.time,
              createdAt: m.createdAt,
            },
          ];
        }
        return next;
      });
    };

    const loop = async () => {
      while (!cancelled) {
        try {
          await onEnsureSession?.();
          controller = new AbortController();
          const res = await waitForDirectMessagesOnServer(lastTs, controller.signal);
          if (cancelled) break;
          if (Array.isArray(res.messages) && res.messages.length > 0) {
            mergeIncoming(res.messages);
          }
        } catch {
          if (cancelled) break;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    };
    void loop();

    return () => {
      cancelled = true;
      controller?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.isGuest, user.id]);

  if (user.isGuest) {
    return (
      <div className="royal-panel rounded-2xl p-6 text-center space-y-4 my-6">
        <h1 className="text-lg font-extrabold text-[#f5d87d]">دوستان و گفت‌وگوی خصوصی</h1>
        <p className="text-xs text-[#d9c79b] leading-relaxed">
          برای اضافه کردن دوستان، ارسال پیام و ساخت میزهای خصوصی با دوستان خود، وارد حساب کاربری شوید.
        </p>
        <button
          type="button"
          onClick={onRequestAuth}
          className="royal-btn-gold px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          ورود به حساب کاربری
        </button>
      </div>
    );
  }

  const filteredFriends = friends.filter(
    (f) =>
      f.name.includes(searchQuery.trim()) ||
      f.handle.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const messages = selectedFriend ? chatHistory[selectedFriend.id] || [] : [];

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFriend || !draftMsg.trim() || sendingMsg) return;
    const text = draftMsg.trim();
    const tempId = `tmp_${Date.now()}`;
    playUiTone('click', soundEnabled);
    setDraftMsg('');
    setChatError(null);
    setSendingMsg(true);

    setChatHistory((prev) => ({
      ...prev,
      [selectedFriend.id]: [
        ...(prev[selectedFriend.id] || []),
        { id: tempId, fromMe: true, text, time: 'در حال ارسال...' },
      ],
    }));

    try {
      await onEnsureSession?.();
      const res = await sendDirectMessageOnServer(selectedFriend.handle, text);
      const saved = res.message;
      setChatHistory((prev) => {
        const list = prev[selectedFriend.id] || [];
        const withoutTmp = list.filter((m) => m.id !== tempId && m.id !== saved.id);
        return {
          ...prev,
          [selectedFriend.id]: [
            ...withoutTmp,
            {
              id: saved.id,
              fromMe: true,
              text: saved.text,
              time: saved.time,
              createdAt: saved.createdAt,
            },
          ],
        };
      });
      onSendMessage(selectedFriend.id, saved.text);
    } catch (err) {
      // Rollback optimistic bubble if server rejected delivery
      setChatHistory((prev) => ({
        ...prev,
        [selectedFriend.id]: (prev[selectedFriend.id] || []).filter((m) => m.id !== tempId),
      }));
      setDraftMsg(text);
      setChatError(err instanceof Error ? err.message : 'ارسال پیام ناموفق بود.');
    } finally {
      setSendingMsg(false);
    }
  };

  if (selectedFriend) {
    return (
      <div className="royal-panel rounded-2xl flex flex-col min-h-[480px] overflow-hidden">
        <div className="px-3.5 py-3 border-b border-[#d4af37]/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#f5d87d] cursor-pointer shrink-0"
              aria-label="بازگشت به لیست دوستان"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[#f5eedc] truncate">{selectedFriend.name}</div>
              <div className="text-[10px] text-[#d9c79b]/70 font-mono truncate" dir="ltr">
                {selectedFriend.handle} · سطح {toFa(selectedFriend.level)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playUiTone('click', soundEnabled);
              onInviteToTable(selectedFriend.name);
            }}
            className="royal-btn-gold px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            دعوت به میز
          </button>
        </div>

        <div className="flex-1 p-3.5 space-y-2.5 overflow-y-auto bg-[#041812]/55">
          {chatError && (
            <div className="text-[11px] font-bold text-[#ff9f95] bg-[#3b1214]/75 border border-[#ff7c70]/40 rounded-xl px-3 py-2 text-center">
              {chatError}
            </div>
          )}
          {chatLoading && messages.length === 0 ? (
            <div className="text-center text-xs text-[#d9c79b]/60 py-10">
              در حال دریافت گفت‌وگو از سرور...
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center text-xs text-[#d9c79b]/60 py-10">
              اولین پیام خود را برای {selectedFriend.name} ارسال کنید.
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.fromMe ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                    m.fromMe
                      ? 'bg-[#145340] text-[#f5eedc] border border-[#d4af37]/35'
                      : 'bg-[#0b2333] text-[#f5eedc] border border-white/10'
                  }`}
                >
                  <div>{m.text}</div>
                  <div className="text-[9px] text-white/50 mt-0.5 text-left">{m.time}</div>
                </div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={(e) => void handleSend(e)} className="p-2.5 border-t border-[#d4af37]/25 flex gap-2">
          <input
            type="text"
            value={draftMsg}
            onChange={(e) => setDraftMsg(e.target.value)}
            placeholder="پیام خود را بنویسید..."
            maxLength={500}
            className="flex-1 rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#f5d87d]"
          />
          <button
            type="submit"
            disabled={sendingMsg || !draftMsg.trim()}
            className="royal-btn-emerald px-3.5 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {sendingMsg ? '...' : 'ارسال'}
          </button>
        </form>
      </div>
    );
  }

  const handleSyncContacts = async () => {
    setSyncing(true);
    playUiTone('click', soundEnabled);
    try {
      const { contacts: synced, usedNativePicker } = await pickAndSyncDeviceContacts(contacts);
      setContacts(synced);
      const regCount = synced.filter((c) => c.isRegistered).length;
      setToastMsg(
        usedNativePicker
          ? `مخاطبین گوشی انتخاب و روی سرور تطبیق داده شد: ${toFa(regCount)} عضو شلم یافت شد!`
          : `بررسی مخاطبین روی سرور انجام شد: ${toFa(regCount)} نفر در شلم عضو هستند.`
      );
      setTimeout(() => setToastMsg(null), 3200);
    } finally {
      setSyncing(false);
    }
  };

  const handleCheckManualPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = normalizePhone(manualPhone);
    if (cleanPhone.length < 7) {
      setToastMsg('شماره تماس معتبر وارد کنید.');
      setTimeout(() => setToastMsg(null), 2400);
      return;
    }
    setSyncing(true);
    try {
      const entry = {
        id: `manual_${Date.now()}`,
        name: manualName.trim() || 'مخاطب جدید',
        phone: cleanPhone,
      };
      const res = await matchPhoneContactsOnServer([entry]);
      const matched = res.contacts[0];
      setContacts((prev) => [matched, ...prev.filter((c) => normalizePhone(c.phone) !== cleanPhone)]);
      setManualName('');
      setManualPhone('');
      setToastMsg(
        matched.isRegistered
          ? `شماره ${cleanPhone} در شلم عضو است (${matched.userHandle})!`
          : `شماره ${cleanPhone} هنوز عضو نیست؛ می‌توانید لینک دعوت بفرستید.`
      );
      setTimeout(() => setToastMsg(null), 3000);
    } catch {
      setToastMsg('خطا در بررسی شماره روی سرور.');
      setTimeout(() => setToastMsg(null), 2400);
    } finally {
      setSyncing(false);
    }
  };

  const handleShareInvite = (contactName: string) => {
    const link = generateInviteLink(user.referralCode || user.id);
    const msg = `سلام ${contactName}! من در حال بازی شلم آنلاین در لایو شلم هستم. با این لینک وارد شو تا ۱۵۰ سکه هدیه دعوت فعال شود:\n${link}`;
    if (navigator.share) {
      navigator.share({ title: 'دعوت به بازی لایو شلم', text: msg, url: link }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(msg).catch(() => {});
      setToastMsg(`لینک و متن پیامک دعوت به ${contactName} کپی شد!`);
      setTimeout(() => setToastMsg(null), 2800);
    }
  };

  const handleWatchFriend = async (handle: string) => {
    playUiTone('click', soundEnabled);
    setSpectateTargetHandle(handle);
    setSpectateLoading(true);
    setSpectateError(null);
    setSpectateSnapshot(null);
    try {
      await onEnsureSession?.();
      const res = await fetchFriendLiveGame(handle);
      setSpectateSnapshot(res.snapshot);
    } catch (err) {
      setSpectateError(
        err instanceof Error
          ? err.message
          : 'امکان مشاهده میز زنده وجود ندارد؛ احتمالاً کاربر گزینه تماشا را بسته است.'
      );
    } finally {
      setSpectateLoading(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Top Segmented Tabs: Friends vs Contacts */}
      <div className="grid grid-cols-2 p-1 bg-[#041a15] border border-[#d4af37]/30 rounded-2xl gap-1 text-xs font-bold text-center">
        <button
          type="button"
          onClick={() => {
            playUiTone('click', soundEnabled);
            setActiveTab('friends');
          }}
          className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'friends'
              ? 'bg-gradient-to-r from-[#d4af37] to-[#b88c22] text-[#211404] font-black shadow-md'
              : 'text-[#d9c79b] hover:text-white'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>دوستان ({toFa(friends.length)})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            playUiTone('click', soundEnabled);
            setActiveTab('contacts');
          }}
          className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'contacts'
              ? 'bg-gradient-to-r from-[#2dd4bf] to-[#0f766e] text-white font-black shadow-md'
              : 'text-[#d9c79b] hover:text-white'
          }`}
        >
          <Phone className="w-3.5 h-3.5" />
          <span>مخاطبین گوشی</span>
        </button>
      </div>

      {activeTab === 'friends' ? (
        <>
          {/* Search & Add Friend */}
          <div className="royal-panel rounded-2xl p-3 space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#d9c79b]/60 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو نام یا آیدی..."
                className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-[#f5d87d]"
              />
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <input
                type="text"
                dir="ltr"
                value={newFriendHandle}
                onChange={(e) => setNewFriendHandle(e.target.value)}
                placeholder="@friend_handle"
                className="flex-1 min-w-0 w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#f5d87d]"
              />
              <button
                type="button"
                disabled={addingFriend}
                onClick={async () => {
                  const target = newFriendHandle.trim();
                  if (!target) return;
                  playUiTone('click', soundEnabled);
                  setAddingFriend(true);
                  try {
                    const result = await onAddFriend(target);
                    if (result && !result.ok) {
                      setToastMsg(result.error || 'کاربر با این شناسه در سرور پیدا نشد.');
                    } else {
                      setNewFriendHandle('');
                      setToastMsg(`«${target}» به لیست دوستان شما اضافه شد.`);
                    }
                    setTimeout(() => setToastMsg(null), 2800);
                  } finally {
                    setAddingFriend(false);
                  }
                }}
                className="royal-btn-emerald px-3 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {addingFriend ? '...' : 'افزودن'}
              </button>
            </div>
          </div>

          {/* Suggested friends: phone contacts that already have a Shelem account */}
          {contacts.filter(
            (c) =>
              c.isRegistered &&
              c.userHandle &&
              !friends.some((f) => f.handle.toLowerCase() === c.userHandle!.toLowerCase())
          ).length > 0 && (
            <div className="royal-emerald-panel rounded-2xl p-3 space-y-2">
              <div className="text-[11px] font-black text-[#7ef3cf] flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" />
                <span>از مخاطبین گوشی شما در شلم</span>
              </div>
              {contacts
                .filter(
                  (c) =>
                    c.isRegistered &&
                    c.userHandle &&
                    !friends.some((f) => f.handle.toLowerCase() === c.userHandle!.toLowerCase())
                )
                .slice(0, 6)
                .map((c) => (
                  <div
                    key={`sug_${c.id}`}
                    className="bg-[#051f19] border border-[#2dd4bf]/30 rounded-xl p-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-[#fdf4e2] truncate">
                        {c.name}{' '}
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded font-bold">
                          عضو شلم
                        </span>
                      </div>
                      <div className="text-[10px] text-[#a9c2dc] font-mono truncate">
                        {c.userHandle} · سطح {toFa(c.userLevel ?? 0)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const result = await onAddFriend(c.userHandle || c.name, c.name);
                        if (result && !result.ok) {
                          setToastMsg(result.error || 'افزودن دوست ناموفق بود.');
                        } else {
                          playUiTone('win', soundEnabled);
                          setToastMsg(`«${c.name}» به لیست دوستان شما اضافه شد.`);
                        }
                        setTimeout(() => setToastMsg(null), 2500);
                      }}
                      className="royal-btn-emerald px-2.5 py-1.5 rounded-xl text-[10px] font-bold text-white flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <UserCheck className="w-3 h-3" />
                      <span>افزودن</span>
                    </button>
                  </div>
                ))}
            </div>
          )}

          <div className="space-y-2">
            {filteredFriends.map((friend, idx) => {
              const st = STATUS_LABELS[friend.status];
              return (
                <div
                  key={friend.id}
                  className="w-full rounded-2xl p-3 text-right flex items-center gap-3 bg-[#06221b] border border-[#d4af37]/25 hover:border-[#f5d87d]/60 transition-colors"
                >
                  <div
                    onClick={() => {
                      const baseProfile: PublicPlayerProfile = {
                        id: friend.id,
                        displayName: friend.name,
                        handle: friend.handle,
                        avatarUrl: friend.avatarUrl || `/assets/av-${(idx % 3) + 1}.jpg`,
                        level: friend.level,
                        isVip: friend.isVip,
                        phoneVerified: Boolean(friend.phoneVerified),
                        gamesPlayed: friend.gamesPlayed ?? 0,
                        wins: friend.wins ?? 0,
                        shelemCount: friend.shelemCount ?? 0,
                        leagueRank: 0,
                        isFriend: true,
                      };
                      setInspectedPlayer(baseProfile);
                      void fetchUserPublicProfileOnServer(friend.handle)
                        .then((res) => {
                          if (res?.profile) {
                            setInspectedPlayer({
                              id: res.profile.id,
                              displayName: res.profile.displayName,
                              handle: res.profile.handle,
                              avatarUrl: res.profile.avatarUrl || baseProfile.avatarUrl,
                              level: res.profile.level,
                              isVip: res.profile.isVip,
                              phoneVerified: res.profile.phoneVerified,
                              gamesPlayed: res.profile.gamesPlayed,
                              wins: res.profile.wins,
                              shelemCount: res.profile.shelemCount,
                              leagueRank: 0,
                              isFriend: res.profile.isFriend,
                            });
                          }
                        })
                        .catch(() => {});
                    }}
                    className="cursor-pointer"
                    title="مشاهده پروفایل بازیکن"
                  >
                    <AvatarPortrait
                      src={friend.avatarUrl || `/assets/av-${(idx % 3) + 1}.jpg`}
                      name={friend.name}
                      isVip={friend.isVip}
                      size="sm"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedId(friend.id)}
                    className="flex-1 min-w-0 text-right cursor-pointer bg-transparent border-0 p-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#f5eedc] truncate">{friend.name}</span>
                      <span className={`text-[10px] font-semibold ${st.color}`}>{st.text}</span>
                    </div>
                    <div className="text-[11px] text-[#d9c79b]/75 truncate mt-0.5">
                      {friend.lastMessage || 'برای شروع گفت‌وگو کلیک کنید.'}
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {friend.status === 'in_game' && (
                      <button
                        type="button"
                        onClick={() => void handleWatchFriend(friend.handle)}
                        className="px-2 py-1 rounded-xl bg-[#0e3f32] border border-[#2dd4bf]/55 text-[10px] font-bold text-[#7ef3cf] flex items-center gap-1 cursor-pointer"
                        title="تماشای زنده بازی"
                      >
                        <Eye className="w-3 h-3" />
                        <span>تماشا</span>
                      </button>
                    )}

                    {friend.unread > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#2dd4bf]/20 text-[10px] font-bold text-[#2dd4bf] tabular-nums shrink-0">
                        {toFa(friend.unread)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        /* Phone Contacts Sync View */
        <div className="space-y-3">
          <div className="royal-emerald-panel rounded-2xl p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black text-[#f5d87d] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#2dd4bf]" />
                <span>سینک مخاطبین گوشی با سرور</span>
              </div>
              <p className="text-[11px] text-[#d9c79b] mt-0.5">
                انتخاب مخاطبین گوشی و تطبیق شماره‌ها در سرور برای یافتن دوستان
              </p>
            </div>
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncContacts}
              className="royal-btn-gold px-3 py-1.5 rounded-xl text-xs font-extrabold text-[#211404] cursor-pointer shrink-0"
            >
              {syncing ? 'در حال بررسی...' : 'سینک مخاطبین'}
            </button>
          </div>

          <form
            onSubmit={handleCheckManualPhone}
            className="royal-panel rounded-2xl p-2.5 flex items-center gap-2 min-w-0"
          >
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="نام"
              className="w-20 shrink-0 rounded-xl bg-[#041812] border border-[#d4af37]/30 px-2 py-1.5 text-xs text-white"
            />
            <input
              type="tel"
              dir="ltr"
              value={manualPhone}
              onChange={(e) => setManualPhone(e.target.value)}
              placeholder="0912..."
              className="flex-1 min-w-0 w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-2.5 py-1.5 text-xs text-white font-mono"
            />
            <button
              type="submit"
              disabled={syncing}
              className="royal-btn-emerald px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>استعلام</span>
            </button>
          </form>

          <div className="space-y-2">
            {contacts.map((contact) => (
              <div
                key={contact.id}
                className="bg-[#051f19] border border-[#d4af37]/25 rounded-2xl p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs ${
                      contact.isRegistered
                        ? 'bg-[#145340] text-[#7ef3cf] border border-[#2dd4bf]/60'
                        : 'bg-[#1e293b] text-slate-300 border border-slate-600'
                    }`}
                  >
                    {contact.isRegistered ? '✓' : contact.name.slice(0, 1)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#fdf4e2] flex items-center gap-1.5 truncate">
                      <span>{contact.name}</span>
                      {contact.isRegistered && (
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded font-bold">
                          عضو شلم
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#a9c2dc] font-mono dir-ltr truncate">
                      {contact.isRegistered && contact.userHandle
                        ? `${contact.userHandle} · سطح ${toFa(contact.userLevel ?? 0)}`
                        : contact.phone}
                    </div>
                  </div>
                </div>

                {contact.isRegistered ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const result = await onAddFriend(contact.userHandle || contact.name, contact.name);
                      if (result && !result.ok) {
                        setToastMsg(result.error || 'افزودن دوست ناموفق بود.');
                      } else {
                        playUiTone('win', soundEnabled);
                        setToastMsg(`«${contact.name}» به لیست دوستان شما اضافه شد.`);
                      }
                      setTimeout(() => setToastMsg(null), 2500);
                    }}
                    className="royal-btn-emerald px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>افزودن دوست</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleShareInvite(contact.name)}
                    className="royal-btn-gold px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-[#211404] flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>ارسال دعوت</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {inspectedPlayer && (
        <UserProfileModal
          player={inspectedPlayer}
          currentUser={user}
          soundEnabled={soundEnabled}
          isLiveInGame={friends.some(
            (f) => f.handle.toLowerCase() === inspectedPlayer.handle.toLowerCase() && f.status === 'in_game'
          )}
          onClose={() => setInspectedPlayer(null)}
          onWatchLive={(p) => {
            void handleWatchFriend(p.handle);
          }}
          onSendDirectMessage={(p) => {
            const found = friends.find((f) => f.handle === p.handle);
            if (found) {
              setSelectedId(found.id);
            }
          }}
          onInviteToGame={(p) => {
            onInviteToTable(p.displayName);
          }}
        />
      )}

      <LiveSpectatorTable
        open={Boolean(spectateTargetHandle)}
        loading={spectateLoading}
        error={spectateError}
        snapshot={spectateSnapshot}
        cardBack={cardBack}
        tableTheme={tableTheme}
        onRefresh={
          spectateTargetHandle ? () => void handleWatchFriend(spectateTargetHandle) : undefined
        }
        onClose={() => {
          setSpectateTargetHandle(null);
          setSpectateSnapshot(null);
          setSpectateError(null);
        }}
      />

      {toastMsg && (
        <div className="hnotice show" dir="rtl">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
