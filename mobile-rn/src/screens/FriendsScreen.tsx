import { t } from "../i18n";
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { addFriend, fetchDirectMessages, fetchPublicProfile, matchPhoneContacts, removeFriend, sendDirectMessage, waitForDirectMessages } from '../api/client';
import { ShelemNative } from '../native/ShelemNative';
import { getAbsoluteAssetUri } from '../data/tables';
import { COLORS, toFa } from '../theme';
import type { DirectMessage, FriendItem, PublicProfile, UserAccount } from '../types';
interface FriendsScreenProps {
  user: UserAccount;
  friends: FriendItem[];
  onRefreshFriends: () => Promise<void>;
  onRequestAuth?: () => void;
  onInviteHandle?: (handle: string) => void;
}
export function FriendsScreen({
  user,
  friends,
  onRefreshFriends,
  onRequestAuth,
  onInviteHandle
}: FriendsScreenProps) {
  const [activeTab, setActiveTab] = useState<'friends' | 'contacts'>('friends');
  const [selectedFriend, setSelectedFriend] = useState<FriendItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [profileModal, setProfileModal] = useState<PublicProfile | null>(null);
  const [contacts, setContacts] = useState<Array<{
    id: string;
    name: string;
    phone: string;
    isRegistered: boolean;
    userHandle?: string;
    userLevel?: number;
  }>>([]);
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const msgListRef = useRef<{ scrollToEnd?: (opts?: { animated?: boolean }) => void } | null>(null);
  const scrollFriendChatToEnd = (animated = true) => {
    msgListRef.current?.scrollToEnd?.({ animated });
  };

  useEffect(() => {
    if (!selectedFriend || loadingChat || messages.length === 0) return;
    const timer = setTimeout(() => scrollFriendChatToEnd(true), 45);
    return () => clearTimeout(timer);
  }, [selectedFriend?.id, loadingChat, messages.length]);

  // Load real direct messages when opening a thread
  useEffect(() => {
    if (!selectedFriend || user.isGuest) return;
    let cancelled = false;
    setLoadingChat(true);
    fetchDirectMessages(selectedFriend.handle).then(res => {
      if (!cancelled) {
        setMessages(res.messages || []);
        // Messages are now read: refresh unread counters/notifications.
        void onRefreshFriends();
      }
    }).catch(err => {
      if (!cancelled) setToast(err instanceof Error ? err.message : t("k1rhxy8t"));
    }).finally(() => {
      if (!cancelled) setLoadingChat(false);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedFriend, user.isGuest]);

  // Keep the open thread fresh: opening it marks incoming messages read on the
  // server (which also clears their notification), and polling picks up the
  // peer's read receipts so our ✓ turns into ✓✓.
  useEffect(() => {
    if (!selectedFriend || user.isGuest) return;
    let cancelled = false;
    const id = setInterval(() => {
      fetchDirectMessages(selectedFriend.handle).then(res => {
        if (cancelled) return;
        setMessages(prev => {
          const pending = prev.filter(m => m.id.startsWith('tmp_'));
          return [...(res.messages || []), ...pending];
        });
      }).catch(() => {});
    }, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [selectedFriend, user.isGuest]);

  // Real-time long-poll for incoming messages (idempotent merge by id, zero fake replies)
  useEffect(() => {
    if (user.isGuest) return;
    let cancelled = false;
    let lastTs = Date.now() - 1000;
    let controller: AbortController | null = null;
    const loop = async () => {
      while (!cancelled) {
        try {
          controller = new AbortController();
          const res = await waitForDirectMessages(lastTs, controller.signal);
          if (cancelled) break;
          if (Array.isArray(res.messages) && res.messages.length > 0) {
            for (const m of res.messages) {
              if (m.createdAt > lastTs) lastTs = m.createdAt;
            }
            if (selectedFriend) {
              const matching = res.messages.filter(m => m.fromUserId === selectedFriend.id || m.toUserId === selectedFriend.id);
              if (matching.length > 0) {
                setMessages(prev => {
                  const seen = new Set(prev.map(x => x.id));
                  const next = [...prev];
                  for (const m of matching) {
                    if (!seen.has(m.id)) {
                      next.push({
                        ...m,
                        fromMe: m.fromUserId === user.userId
                      });
                    }
                  }
                  return next;
                });
              }
            }
            void onRefreshFriends();
          }
        } catch {
          if (cancelled) break;
          await new Promise(r => setTimeout(r, 2000));
        }
      }
    };
    void loop();
    return () => {
      cancelled = true;
      controller?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.isGuest, user.userId, selectedFriend?.id]);
  const syncContacts = async () => {
    if (syncingContacts) return;
    setContactsError(null);
    setSyncingContacts(true);
    try {
      const device = await ShelemNative.getContacts();
      if (device.length === 0) {
        setContactsError(t("kirejps"));
        return;
      }
      const res = await matchPhoneContacts(device.map((c, idx) => ({
        id: `c${idx}`,
        name: c.name,
        phone: c.phone
      })));
      setContacts(res.contacts || []);
    } catch (err) {
      setContactsError(err instanceof Error ? err.message : t("k162nt5x"));
    } finally {
      setSyncingContacts(false);
    }
  };
  const handleAdd = async () => {
    const clean = newHandle.trim();
    if (!clean) return;
    setAdding(true);
    setToast(null);
    try {
      await addFriend(clean);
      setNewHandle('');
      setToast(t("k936e14"));
      await onRefreshFriends();
    } catch (err) {
      setToast(err instanceof Error ? err.message : t("k3xpxy"));
    } finally {
      setAdding(false);
    }
  };
  const handleRemove = async (handle: string) => {
    try {
      await removeFriend(handle);
      setToast(t("k1vn3omt"));
      setProfileModal(null);
      await onRefreshFriends();
    } catch (err) {
      setToast(err instanceof Error ? err.message : t("k1afxuch"));
    }
  };
  const handleSend = async () => {
    if (!selectedFriend || !draft.trim() || sending) return;
    const text = draft.trim();
    const tmpId = `tmp_${Date.now()}`;
    setDraft('');
    setSending(true);
    setMessages(prev => [...prev, {
      id: tmpId,
      fromUserId: user.userId,
      toUserId: selectedFriend.id,
      fromMe: true,
      text,
      createdAt: Date.now(),
      time: t("k1gkpdzx")
    }]);
    try {
      const res = await sendDirectMessage(selectedFriend.handle, text);
      setMessages(prev => [...prev.filter(m => m.id !== tmpId && m.id !== res.message.id), {
        ...res.message,
        fromMe: true
      }]);
      void onRefreshFriends();
    } catch (err) {
      setMessages(prev => prev.filter(m => m.id !== tmpId));
      setDraft(text);
      setToast(err instanceof Error ? err.message : t("k131vi63"));
    } finally {
      setSending(false);
    }
  };
  if (user.isGuest) {
    return <View style={styles.guestWrap}>
        <View style={styles.guestCard}>
          <Text style={{
          fontSize: 32
        }}>👥</Text>
          <Text style={styles.guestTitle}>{t("kmo5qvf")}</Text>
          <Text style={styles.guestDesc}>{t("k14di2j6")}</Text>
          <TouchableOpacity onPress={onRequestAuth} style={styles.goldBtn}>
            <Text style={styles.goldBtnText}>{t("k1x4zkhl")}</Text>
          </TouchableOpacity>
        </View>
      </View>;
  }
  if (selectedFriend) {
    return <View style={styles.root}>
        <View style={styles.chatHeader}>
          <TouchableOpacity style={styles.backBtn} onPress={() => setSelectedFriend(null)}>
            <Text style={styles.backText}>{t("k1nnandf")}</Text>
          </TouchableOpacity>
          <View style={{
          flex: 1,
          alignItems: 'flex-end'
        }}>
            <Text style={styles.friendName}>
              {selectedFriend.name} {selectedFriend.isVip ? '👑' : ''}
            </Text>
            <Text style={styles.friendHandle}>
              {selectedFriend.handle}{t("k5utrjn")}{toFa(selectedFriend.level)}
            </Text>
          </View>
          <Image source={{
          uri: getAbsoluteAssetUri(selectedFriend.avatarUrl),
          cache: 'force-cache'
        }} style={styles.headerAv} />
        </View>

        {loadingChat ? <View style={styles.center}>
            <ActivityIndicator color={COLORS.gold} />
          </View> : <FlatList data={messages} keyExtractor={item => item.id} contentContainerStyle={styles.msgList} {...({ ref: msgListRef, onContentSizeChange: () => scrollFriendChatToEnd(true), onLayout: () => scrollFriendChatToEnd(false) } as Record<string, unknown>)} ListEmptyComponent={<Text style={styles.emptyDesc}>{t("k5wcvj5")}</Text>} renderItem={({
        item
      }) => <View style={[styles.msgBubble, item.fromMe ? styles.msgMine : styles.msgOther]}>
                <Text style={styles.msgText}>{item.text}</Text>
                <View style={styles.msgMetaRow}>
                  <Text style={styles.msgTime}>{item.time}</Text>
                  {item.fromMe ? <Text style={[styles.msgTick, item.read ? styles.msgTickRead : null]}>{item.read ? '✓✓' : '✓'}</Text> : null}
                </View>
              </View>} />}

        <View testID="kb-lift" style={styles.chatBar}>
          <TouchableOpacity style={[styles.sendBtn, sending && {
          opacity: 0.6
        }]} disabled={sending} onPress={() => void handleSend()}>
            <Text style={styles.sendText}>{t("ky2wdjv")}</Text>
          </TouchableOpacity>
          <TextInput value={draft} onChangeText={setDraft} placeholder={t("k11bziz6")} placeholderTextColor={COLORS.textMuted} style={styles.chatInput} maxLength={500} />
        </View>
      </View>;
  }
  const q = searchQuery.trim().toLowerCase();
  const filteredFriends = friends.filter(f => q ? f.name.toLowerCase().includes(q) || f.handle.toLowerCase().includes(q) : true);
  return <View style={styles.root}>
      {/* 2 Top Tabs matching web FriendsScreen */}
      <View style={styles.topTabsWrap}>
        <View style={styles.topTabs}>
          <TouchableOpacity onPress={() => setActiveTab('contacts')} style={[styles.topTab, activeTab === 'contacts' && styles.topTabOn]}>
            <Text style={[styles.topTabText, activeTab === 'contacts' && {
            color: '#7ef3cf'
          }]}>{t("k103jao7")}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setActiveTab('friends')} style={[styles.topTab, activeTab === 'friends' && styles.topTabOnGold]}>
            <Text style={[styles.topTabText, activeTab === 'friends' && {
            color: '#f5d87d'
          }]}>{t("k1moshim")}{toFa(friends.length)})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeTab === 'friends' ? <>
          {/* Add friend by @handle + search */}
          <View style={styles.addBox}>
            <TouchableOpacity style={[styles.sendBtn, adding && {
          opacity: 0.6
        }]} disabled={adding} onPress={() => void handleAdd()}>
              <Text style={styles.sendText}>{adding ? '...' : t("k1niaba4")}</Text>
            </TouchableOpacity>
            <TextInput value={newHandle} onChangeText={setNewHandle} placeholder="@friend_handle" placeholderTextColor={COLORS.textMuted} autoCapitalize="none" style={[styles.chatInput, {
          textAlign: 'left'
        }]} />
          </View>

          <View style={styles.searchWrap}>
            <TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder={t("kmjlqg4")} placeholderTextColor={COLORS.textMuted} style={styles.searchInput} />
          </View>

          {toast ? <Text style={styles.toast}>{toast}</Text> : null}

          <FlatList data={filteredFriends} keyExtractor={item => item.id} contentContainerStyle={{
        padding: 12,
        gap: 10,
        paddingBottom: 24
      }} ListEmptyComponent={<Text style={styles.emptyDesc}>{t("kjfg45e")}</Text>} renderItem={({
        item
      }) => <View style={styles.friendCard}>
                <View style={styles.friendTopRow}>
                  <View style={styles.friendStatusCol}>
                    {item.unread > 0 ? <View style={styles.unreadBadge}>
                        <Text style={styles.unreadText}>{toFa(item.unread)}</Text>
                      </View> : null}
                    <View style={styles.statusPill}>
                      <Text style={[styles.statusLabel, item.status === 'online' && {
                color: '#34d399'
              }, item.status === 'in_game' && {
                color: '#f5d87d'
              }]}>
                        {item.status === 'in_game' ? t("kwridm2") : item.status === 'online' ? t("k1kdokoa") : t("k1ka5hd1")}
                      </Text>
                      <View style={[styles.statusDot, item.status === 'online' && {
                backgroundColor: '#34d399'
              }, item.status === 'in_game' && {
                backgroundColor: '#f5d87d'
              }]} />
                    </View>
                  </View>

                  <View style={styles.friendCenter}>
                    <Text style={styles.friendName}>
                      {item.name} {item.isVip ? '👑' : ''}
                    </Text>
                    <Text style={styles.friendHandle}>
                      {item.handle}{t("k5utrjn")}{toFa(item.level)}
                    </Text>
                    <Text style={styles.friendLast} numberOfLines={1}>
                      {item.lastMessage || t("knrge0y")}
                    </Text>
                  </View>

                  <TouchableOpacity onPress={async () => {
            try {
              const res = await fetchPublicProfile(item.handle);
              setProfileModal(res.profile);
            } catch {
              // ignore
            }
          }}>
                    <Image source={{
              uri: getAbsoluteAssetUri(item.avatarUrl),
              cache: 'force-cache'
            }} style={styles.avatar} />
                  </TouchableOpacity>
                </View>

                <View style={styles.friendActions}>
                  <TouchableOpacity onPress={() => onInviteHandle?.(item.handle)} style={styles.actionInvite}>
                    <Text style={styles.actionInviteText}>{t("k9hf9n5")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setSelectedFriend(item)} style={styles.actionMsg}>
                    <Text style={styles.actionMsgText}>{t("kziyamz")}</Text>
                  </TouchableOpacity>
                </View>
              </View>} />
        </> : <View style={styles.contactsWrap}>
          <Text style={styles.contactsTitle}>{t("k103jao7")}</Text>
          <Text style={styles.guestDesc}>{t("kywjvo")}</Text>
          <TouchableOpacity style={styles.contactsSyncBtn} onPress={() => void syncContacts()} disabled={syncingContacts}>
            <Text style={styles.contactsSyncTxt}>
              {syncingContacts ? t("k58czny") : t("keattma")}
            </Text>
          </TouchableOpacity>
          {contactsError ? <Text style={styles.contactsErr}>{contactsError}</Text> : null}
          <FlatList data={contacts} keyExtractor={item => item.id} style={{
        flex: 1
      }} contentContainerStyle={{
        paddingBottom: 16
      }} ListEmptyComponent={<Text style={styles.guestDesc}>
                {contactsError ? '' : t("k17w6qm6")}
              </Text>} renderItem={({
        item
      }) => <View style={styles.contactRow}>
                <View style={{
          flex: 1
        }}>
                  <Text style={styles.contactName}>{item.name || item.phone}</Text>
                  <Text style={styles.contactSub}>
                    {item.isRegistered ? t("k12389k", {
              a0: item.userHandle || ''
            }) : t("k21m40x")}
                  </Text>
                </View>
                {item.isRegistered && item.userHandle ? <TouchableOpacity style={styles.actionInvite} onPress={async () => {
          try {
            await addFriend(item.userHandle!);
            setToast(t("k936e14"));
            await onRefreshFriends();
          } catch (err) {
            setToast(err instanceof Error ? err.message : t("k1g9tb6i"));
          }
        }}>
                    <Text style={styles.actionInviteText}>{t("k1yo1hcg")}</Text>
                  </TouchableOpacity> : null}
              </View>} />
        </View>}

      <Modal visible={Boolean(profileModal)} transparent animationType="fade" onRequestClose={() => setProfileModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{profileModal?.displayName}</Text>
            <Text style={styles.friendHandle}>{profileModal?.handle}</Text>
            <Text style={styles.modalStat}>{t("kzh90pi")}{toFa(profileModal?.level ?? 0)}</Text>
            <Text style={styles.modalStat}>{t("k11y9sx2")}{toFa(profileModal?.gamesPlayed ?? 0)}{t("k1f6tj32")}{toFa(profileModal?.wins ?? 0)}
            </Text>
            <Text style={styles.modalStat}>{t("k19p7h86")}{toFa(profileModal?.shelemCount ?? 0)}</Text>
            <View style={{
            flexDirection: 'row',
            gap: 8,
            marginTop: 8
          }}>
              {profileModal ? <TouchableOpacity style={styles.removeBtn} onPress={() => void handleRemove(profileModal.handle)}>
                  <Text style={styles.removeText}>{t("kx023rr")}</Text>
                </TouchableOpacity> : null}
              <TouchableOpacity style={styles.closeBtn} onPress={() => setProfileModal(null)}>
                <Text style={styles.closeText}>{t("kzh0hg0")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: 'transparent'
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  guestWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 18
  },
  guestCard: {
    borderRadius: 20,
    backgroundColor: 'rgba(6, 28, 22, 0.95)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 216, 125, 0.5)',
    padding: 24,
    alignItems: 'center',
    gap: 10
  },
  guestTitle: {
    color: '#f5d87d',
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center'
  },
  guestDesc: {
    color: '#d9c79b',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 19
  },
  emptyDesc: {
    color: '#d6cbb3',
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: 18
  },
  goldBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderWidth: 1.5,
    borderColor: '#fff0d2',
    marginTop: 6
  },
  goldBtnText: {
    color: '#2b1803',
    fontSize: 13,
    fontWeight: '900'
  },
  topTabsWrap: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 4
  },
  topTabs: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(4, 24, 18, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)'
  },
  topTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center'
  },
  topTabOn: {
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.6)'
  },
  topTabOnGold: {
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.6)'
  },
  topTabText: {
    color: 'rgba(217, 199, 155, 0.8)',
    fontSize: 12,
    fontWeight: '900'
  },
  addBox: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  searchWrap: {
    paddingHorizontal: 12,
    paddingBottom: 6
  },
  searchInput: {
    backgroundColor: 'rgba(4, 24, 18, 0.9)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.28)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    color: COLORS.textPrimary,
    fontSize: 12,
    textAlign: 'right'
  },
  toast: {
    color: '#f5d87d',
    textAlign: 'center',
    fontSize: 11.5,
    paddingVertical: 4
  },
  friendCard: {
    backgroundColor: 'rgba(6, 28, 22, 0.94)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.42)',
    padding: 12,
    gap: 9
  },
  friendTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  friendStatusCol: {
    alignItems: 'flex-start',
    gap: 5
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#6b7280'
  },
  unreadBadge: {
    backgroundColor: COLORS.emeraldBright,
    borderRadius: 99,
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 1,
    alignItems: 'center'
  },
  unreadText: {
    color: '#03201b',
    fontSize: 10,
    fontWeight: '900'
  },
  statusLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '700'
  },
  friendCenter: {
    flex: 1,
    alignItems: 'flex-end'
  },
  friendName: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '900'
  },
  friendHandle: {
    color: COLORS.textSecondary,
    fontSize: 10.5
  },
  friendLast: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginTop: 2
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    backgroundColor: COLORS.bgCard
  },
  headerAv: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: COLORS.gold
  },
  friendActions: {
    flexDirection: 'row',
    gap: 8
  },
  actionMsg: {
    flex: 1,
    backgroundColor: '#145340',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2dd4bf',
    paddingVertical: 7,
    alignItems: 'center'
  },
  actionMsgText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '800'
  },
  actionInvite: {
    flex: 1,
    backgroundColor: 'rgba(226, 184, 92, 0.16)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.55)',
    paddingVertical: 7,
    alignItems: 'center'
  },
  actionInviteText: {
    color: '#f5d87d',
    fontSize: 11.5,
    fontWeight: '800'
  },
  contactsEmpty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    gap: 10
  },
  contactsWrap: {
    flex: 1,
    padding: 16,
    gap: 10
  },
  contactsTitle: {
    color: COLORS.gold,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'right'
  },
  contactsSyncBtn: {
    backgroundColor: COLORS.emerald,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderGold
  },
  contactsSyncTxt: {
    color: '#fff',
    fontWeight: '900',
    fontSize: 13
  },
  contactsErr: {
    color: '#fca5a5',
    fontSize: 12,
    textAlign: 'right'
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bgSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 10,
    marginTop: 8
  },
  contactName: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'right'
  },
  contactSub: {
    color: COLORS.textMuted,
    fontSize: 11,
    textAlign: 'right'
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgSurface,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderGold,
    gap: 10
  },
  backBtn: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  backText: {
    color: COLORS.gold,
    fontSize: 12,
    fontWeight: '800'
  },
  msgList: {
    padding: 12,
    gap: 8
  },
  msgBubble: {
    maxWidth: '82%',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  msgMine: {
    alignSelf: 'flex-end',
    backgroundColor: COLORS.emerald
  },
  msgOther: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.bgBlue
  },
  msgText: {
    color: '#fff',
    fontSize: 13
  },
  msgTime: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 10,
    textAlign: 'left'
  },
  msgMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 2
  },
  // WhatsApp-style delivery ticks: single ✓ = sent, double ✓✓ (blue) = read.
  msgTick: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 10,
    fontWeight: '800'
  },
  msgTickRead: {
    color: '#7dd3fc'
  },
  chatBar: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    backgroundColor: COLORS.bgSurface,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderGold
  },
  chatInput: {
    flex: 1,
    backgroundColor: COLORS.bgInput,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: COLORS.textPrimary,
    textAlign: 'right'
  },
  sendBtn: {
    backgroundColor: COLORS.emerald,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center'
  },
  sendText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 12
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    padding: 24
  },
  modalCard: {
    backgroundColor: COLORS.bgSurface,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: COLORS.goldMid,
    padding: 20,
    alignItems: 'center',
    gap: 8
  },
  modalTitle: {
    color: COLORS.gold,
    fontSize: 18,
    fontWeight: '900'
  },
  modalStat: {
    color: COLORS.textPrimary,
    fontSize: 13
  },
  removeBtn: {
    backgroundColor: 'rgba(127, 29, 29, 0.7)',
    borderWidth: 1,
    borderColor: '#f87171',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 9
  },
  removeText: {
    color: '#fecaca',
    fontWeight: '800'
  },
  closeBtn: {
    backgroundColor: COLORS.goldMid,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 9
  },
  closeText: {
    color: '#1e1404',
    fontWeight: '900'
  }
});
