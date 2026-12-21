import React, { useState } from 'react';
import {
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { getAbsoluteAssetUri, uiAsset } from '../data/tables';
import { toFa } from '../theme';
import type { AppRoute, FriendItem, NotificationItem, UserAccount } from '../types';

interface MenuDrawerModalProps {
  visible: boolean;
  user: UserAccount;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenWallet: () => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
  onSignOut: () => void;
  onRequestAuth: () => void;
}

export function MenuDrawerModal({
  visible,
  user,
  onClose,
  onNavigate,
  onOpenWallet,
  onOpenSettings,
  onOpenRules,
  onSignOut,
  onRequestAuth,
}: MenuDrawerModalProps) {
  const [subView, setSubView] = useState<'main' | 'support' | 'about' | 'privacy'>('main');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSent, setSupportSent] = useState(false);

  const closeAll = () => {
    setSubView('main');
    setSupportSent(false);
    onClose();
  };

  const go = (action: () => void) => {
    closeAll();
    action();
  };

  const title =
    subView === 'support'
      ? 'پشتیبانی و تیکت'
      : subView === 'about'
      ? 'درباره شاه شلم'
      : subView === 'privacy'
      ? 'حریم خصوصی و امنیت'
      : 'منوی اصلی باشگاه';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={closeAll}>
      <TouchableOpacity activeOpacity={1} style={styles.drawerBackdrop} onPress={closeAll}>
        <TouchableOpacity activeOpacity={1} style={styles.drawerSheet} onPress={() => {}}>
          {/* Header */}
          <View style={styles.drawerHeader}>
            <TouchableOpacity style={styles.smallCloseBtn} onPress={closeAll}>
              <Text style={styles.smallCloseText}>✕</Text>
            </TouchableOpacity>
            <View style={styles.drawerTitleRow}>
              <Text style={styles.drawerTitle}>{title}</Text>
              {subView !== 'main' && (
                <TouchableOpacity
                  style={styles.smallBackBtn}
                  onPress={() => {
                    setSubView('main');
                    setSupportSent(false);
                  }}
                >
                  <Text style={styles.smallCloseText}>›</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.drawerBody}>
            {subView === 'main' && (
              <>
                {/* Profile Snapshot */}
                <TouchableOpacity
                  activeOpacity={0.86}
                  style={styles.profileCard}
                  onPress={() => go(() => (user.isGuest ? onRequestAuth() : onNavigate('PROFILE')))}
                >
                  <Text style={styles.chev}>‹</Text>
                  <View style={styles.profileInfo}>
                    <View style={styles.nameLine}>
                      {user.isVip && (
                        <Image
                          source={{ uri: uiAsset('/ui-h/h-vip.png'), cache: 'force-cache' }}
                          style={styles.vipTiny}
                          resizeMode="contain"
                        />
                      )}
                      <Text style={styles.profileName} numberOfLines={1}>
                        {user.displayName}
                      </Text>
                    </View>
                    <Text style={styles.profileSub} numberOfLines={1}>
                      {user.isGuest ? 'حساب مهمان · برای ذخیره پیشرفت وارد شوید' : `${user.handle} · سطح ${toFa(user.level)}`}
                    </Text>
                  </View>
                  <Image
                    source={{ uri: getAbsoluteAssetUri(user.avatarUrl), cache: 'force-cache' }}
                    style={styles.drawerAvatar}
                    resizeMode="cover"
                  />
                </TouchableOpacity>

                {/* Help, Rules, Support */}
                <Text style={styles.groupLabel}>راهنما و پشتیبانی</Text>
                <View style={styles.groupCard}>
                  <DrawerRow glyph="📖" label="قوانین شاه شلم" sub="حکم، جوکرها، دوبل منفی و آنتی‌چیت" onPress={() => go(onOpenRules)} />
                  <DrawerRow glyph="🎧" label="پشتیبانی آنلاین" sub="گزارش خطا، میز یا تراکنش" onPress={() => setSubView('support')} />
                  <DrawerRow glyph="🛡️" label="حریم خصوصی" sub="تنظیمات نمایش زنده و دعوت‌ها" onPress={() => setSubView('privacy')} />
                  <DrawerRow glyph="ℹ️" label="درباره شاه شلم" sub="نسخه ۱.۰.۰ · باشگاه ۴ نفره آنلاین" onPress={() => setSubView('about')} last />
                </View>

                {/* Quick Access */}
                <Text style={styles.groupLabel}>دسترسی سریع</Text>
                <View style={styles.groupCard}>
                  <DrawerRow glyph="👤" label="پروفایل من" onPress={() => go(() => (user.isGuest ? onRequestAuth() : onNavigate('PROFILE')))} />
                  <DrawerRow glyph="💰" label="کیف پول باشگاه" sub="شتاب، تتر TRC-20، تبدیل و انتقال P2P" onPress={() => go(onOpenWallet)} />
                  <DrawerRow glyph="🎁" label="صندوق جوایز" onPress={() => go(() => onNavigate('REWARDS'))} />
                  <DrawerRow glyph="🏆" label="لیگ‌های قهرمانان" onPress={() => go(() => onNavigate('LEAGUES'))} />
                  <DrawerRow glyph="🛍️" label="مارکت و اشتراک VIP" onPress={() => go(() => onNavigate('MARKET'))} />
                  <DrawerRow glyph="👥" label="دوستان و چت واقعی" onPress={() => go(() => onNavigate('FRIENDS'))} />
                  <DrawerRow glyph="⚙️" label="تنظیمات" sub="طرح کارت، مخمل میز، صدا و حریم خصوصی" onPress={() => go(onOpenSettings)} last />
                </View>
              </>
            )}

            {subView === 'support' && (
              <View style={styles.subCard}>
                <Text style={styles.subBody}>
                  اگر با خطای فنی، مشکل در میز، تراکنش یا گزارش تخلف مواجه شدید، پیام خود را ثبت کنید تا بررسی شود.
                </Text>
                {supportSent ? (
                  <View style={styles.sentBox}>
                    <Text style={styles.sentTitle}>✓ درخواست شما ثبت شد</Text>
                    <Text style={styles.sentDesc}>
                      پیام پشتیبانی ذخیره شد. پاسخ تیم پشتیبانی در بخش اعلان‌ها نمایش داده می‌شود.
                    </Text>
                  </View>
                ) : (
                  <>
                    <Text style={styles.fieldLabel}>موضوع</Text>
                    <TextInput
                      value={supportSubject}
                      onChangeText={setSupportSubject}
                      placeholder="مثال: راهنمایی درباره میز یا حساب"
                      placeholderTextColor="#7c968d"
                      style={styles.fieldInput}
                      textAlign="right"
                    />
                    <Text style={styles.fieldLabel}>شرح پیام</Text>
                    <TextInput
                      value={supportMessage}
                      onChangeText={setSupportMessage}
                      placeholder="توضیحات خود را بنویسید..."
                      placeholderTextColor="#7c968d"
                      style={[styles.fieldInput, { height: 96, textAlignVertical: 'top' }]}
                      textAlign="right"
                    />
                    <TouchableOpacity
                      style={styles.goldCta}
                      onPress={() => {
                        if (!supportSubject.trim() || !supportMessage.trim()) return;
                        setSupportSent(true);
                        setSupportSubject('');
                        setSupportMessage('');
                      }}
                    >
                      <Text style={styles.goldCtaText}>ارسال پیام پشتیبانی</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}

            {subView === 'privacy' && (
              <View style={styles.subCard}>
                <Text style={styles.subTitle}>اصول حریم خصوصی و بازی عادلانه</Text>
                <Text style={styles.subBody}>
                  اطلاعات هویتی (شماره تماس، ایمیل و نام کامل) تنها با اجازه شما نمایش داده می‌شود و در تنظیمات قابل مخفی‌سازی است.
                </Text>
                <Text style={styles.subBody}>
                  نمایش زنده بازی به دوستان کاملاً اختیاری است و از بخش تنظیمات قابل کنترل است.
                </Text>
                <Text style={styles.subBody}>
                  در میزهای ضدتقلب، تمام دست‌ها قابل بررسی و بازپخش هستند و امتیازدهی و سطح فقط سمت سرور محاسبه می‌شود.
                </Text>
                <TouchableOpacity style={styles.emeraldCta} onPress={() => go(onOpenSettings)}>
                  <Text style={styles.emeraldCtaText}>رفتن به تنظیمات حریم خصوصی</Text>
                </TouchableOpacity>
              </View>
            )}

            {subView === 'about' && (
              <View style={styles.subCard}>
                <Text style={styles.subTitle}>شاه شلم لایو</Text>
                <Text style={styles.subBody}>نسخه اپلیکیشن: {toFa('1.0.0')}</Text>
                <Text style={styles.subBody}>
                  باشگاه شلم ۴ نفره آنلاین با میزهای رسمی و خصوصی، رده‌بندی هفتگی، ماهانه و فصلی، بازپخش کامل دست‌ها و سیستم ضدتقلب.
                </Text>
                <Text style={styles.subHint}>
                  امتیاز لیگ و سطح تنها از میزهای رسمی محاسبه می‌شود و میزهای ساخته‌شده توسط کاربران امتیاز تجربه اضافه نمی‌کنند.
                </Text>
              </View>
            )}
          </ScrollView>

          {/* Footer Auth Action */}
          <View style={styles.drawerFooter}>
            {user.isGuest ? (
              <TouchableOpacity style={styles.goldCta} onPress={() => go(onRequestAuth)}>
                <Text style={styles.goldCtaText}>ورود یا ثبت‌نام در باشگاه</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.logoutCta} onPress={() => go(onSignOut)}>
                <Text style={styles.logoutCtaText}>خروج از حساب کاربری</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.versionText}>شاه شلم لایو · نسخه {toFa('1.0.0')}</Text>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

function DrawerRow({
  glyph,
  label,
  sub,
  onPress,
  last,
}: {
  glyph: string;
  label: string;
  sub?: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={[styles.rowBtn, !last && styles.rowDivider]}
    >
      <Text style={styles.chev}>‹</Text>
      <View style={styles.rowTextWrap}>
        <Text style={styles.rowLabel} numberOfLines={1}>
          {label}
        </Text>
        {sub ? (
          <Text style={styles.rowSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <View style={styles.rowIconBox}>
        <Text style={styles.rowGlyph}>{glyph}</Text>
      </View>
    </TouchableOpacity>
  );
}

interface NotificationsModalProps {
  visible: boolean;
  notifications: NotificationItem[];
  unreadFriends: FriendItem[];
  onClose: () => void;
  onMarkAllRead: () => Promise<void>;
  onAcceptTableInvite: (item: NotificationItem) => Promise<void>;
  onDeclineTableInvite: (item: NotificationItem) => Promise<void>;
  onOpenFriendChat: (friend: FriendItem) => void;
}

type NotifTab = 'all' | 'app' | 'messages';

export function NotificationsModal({
  visible,
  notifications,
  unreadFriends,
  onClose,
  onMarkAllRead,
  onAcceptTableInvite,
  onDeclineTableInvite,
  onOpenFriendChat,
}: NotificationsModalProps) {
  const [tab, setTab] = useState<NotifTab>('all');

  const unreadAppCount = notifications.filter((n) => !n.read).length;
  const unreadMsgTotal = unreadFriends.reduce((sum, f) => sum + (f.unread || 0), 0);
  const totalBadge = unreadAppCount + unreadMsgTotal;

  const showApp = tab === 'all' || tab === 'app';
  const showMessages = tab === 'all' || tab === 'messages';
  const visibleCount = (showApp ? notifications.length : 0) + (showMessages ? unreadFriends.length : 0);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity activeOpacity={1} style={styles.notifBackdrop} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} style={styles.notifSheet} onPress={() => {}}>
          {/* Header */}
          <View style={styles.notifHeader}>
            <View style={styles.notifHeaderLeft}>
              <TouchableOpacity style={styles.smallCloseBtn} onPress={onClose}>
                <Text style={styles.smallCloseText}>✕</Text>
              </TouchableOpacity>
              {unreadAppCount > 0 && (
                <TouchableOpacity style={styles.markAllBtn} onPress={() => void onMarkAllRead()}>
                  <Text style={styles.markAllText}>خواندن همه</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.notifTitleWrap}>
              {totalBadge > 0 && (
                <View style={styles.countPill}>
                  <Text style={styles.countPillText}>{toFa(totalBadge)}</Text>
                </View>
              )}
              <Text style={styles.drawerTitle}>اعلان‌ها و دعوت‌ها</Text>
            </View>
          </View>

          {/* Tabs */}
          <View style={styles.notifTabs}>
            {([
              ['messages', `پیام‌ها${unreadMsgTotal > 0 ? ` (${toFa(unreadMsgTotal)})` : ''}`],
              ['app', `رویدادها${unreadAppCount > 0 ? ` (${toFa(unreadAppCount)})` : ''}`],
              ['all', 'همه'],
            ] as const).map(([id, label]) => (
              <TouchableOpacity
                key={id}
                style={[styles.notifTab, tab === id && styles.notifTabActive]}
                onPress={() => setTab(id)}
              >
                <Text style={[styles.notifTabText, tab === id && styles.notifTabTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ScrollView contentContainerStyle={styles.notifList}>
            {visibleCount === 0 && (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyGlyph}>🔔</Text>
                <Text style={styles.emptyTitle}>اعلانی وجود ندارد</Text>
                <Text style={styles.emptySub}>دعوت‌نامه‌های میز و پیام‌های جدید اینجا نمایش داده می‌شوند.</Text>
              </View>
            )}

            {showMessages &&
              unreadFriends.map((friend) => (
                <TouchableOpacity
                  key={`msg_${friend.id}`}
                  activeOpacity={0.85}
                  style={styles.notifCard}
                  onPress={() => {
                    onClose();
                    onOpenFriendChat(friend);
                  }}
                >
                  <View style={styles.unreadCircle}>
                    <Text style={styles.countPillText}>{toFa(friend.unread)}</Text>
                  </View>
                  <View style={{ flex: 1, alignItems: 'flex-end' }}>
                    <Text style={styles.notifCardTitle}>پیام جدید از {friend.name}</Text>
                    <Text style={styles.notifCardBody} numberOfLines={1}>
                      {friend.lastMessage}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}

            {showApp &&
              notifications.map((item) => (
                <View
                  key={item.id}
                  style={[styles.notifCardCol, !item.read && styles.notifCardUnread]}
                >
                  <View style={styles.notifCardTop}>
                    <Text style={styles.notifTypeTag}>
                      {item.type === 'TABLE_INVITE' ? 'دعوت میز' : 'اعلان'}
                    </Text>
                    <Text style={styles.notifCardTitle} numberOfLines={1}>
                      {item.fromName || item.roomTitle || 'شاه شلم لایو'}
                    </Text>
                  </View>
                  <Text style={styles.notifCardBody}>{item.message}</Text>
                  {item.type === 'TABLE_INVITE' && !item.read && item.roomId && (
                    <View style={styles.inviteActions}>
                      <TouchableOpacity
                        style={styles.declineBtn}
                        onPress={() => void onDeclineTableInvite(item)}
                      >
                        <Text style={styles.declineText}>رد دعوت</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.acceptBtn}
                        onPress={() => {
                          onClose();
                          void onAcceptTableInvite(item);
                        }}
                      >
                        <Text style={styles.acceptText}>قبول و ورود به میز</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              ))}
          </ScrollView>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  drawerSheet: {
    width: '86%',
    maxWidth: 360,
    height: '100%',
    backgroundColor: '#051916',
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(212,175,55,0.45)',
    justifyContent: 'space-between',
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(212,175,55,0.28)',
    backgroundColor: '#082822',
  },
  drawerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  drawerTitle: { color: '#f5d87d', fontSize: 16, fontWeight: '900' },
  smallCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#0d352d',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBackBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#0d352d',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallCloseText: { color: '#f5d87d', fontSize: 14, fontWeight: '900' },
  drawerBody: { padding: 14, gap: 10 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0a2f26',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.42)',
    padding: 12,
    gap: 10,
  },
  drawerAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: '#f5d87d',
  },
  profileInfo: { flex: 1, alignItems: 'flex-end' },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  vipTiny: { width: 32, height: 15 },
  profileName: { color: '#fff4d6', fontSize: 14.5, fontWeight: '900' },
  profileSub: { color: '#d9c79b', fontSize: 10.5, fontWeight: '700', marginTop: 2 },
  groupLabel: { color: '#d4af37', fontSize: 11, fontWeight: '800', textAlign: 'right', marginTop: 4 },
  groupCard: {
    backgroundColor: '#08261f',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    overflow: 'hidden',
  },
  rowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 10,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  rowIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowGlyph: { fontSize: 15 },
  rowTextWrap: { flex: 1, alignItems: 'flex-end' },
  rowLabel: { color: '#f5eedc', fontSize: 12.5, fontWeight: '800' },
  rowSub: { color: '#b7c9c2', fontSize: 10, marginTop: 1 },
  chev: { color: '#d4af37', fontSize: 20, fontWeight: '700' },
  subCard: {
    backgroundColor: '#08261f',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.3)',
    padding: 14,
    gap: 10,
  },
  subTitle: { color: '#f5d87d', fontSize: 15, fontWeight: '900', textAlign: 'right' },
  subBody: { color: '#e1d7bc', fontSize: 12, lineHeight: 19, textAlign: 'right' },
  subHint: { color: '#a3b8af', fontSize: 11, lineHeight: 17, textAlign: 'right' },
  fieldLabel: { color: '#d9c79b', fontSize: 11, fontWeight: '700', textAlign: 'right' },
  fieldInput: {
    backgroundColor: '#041812',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.38)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#fff6e5',
    fontSize: 12,
  },
  sentBox: {
    backgroundColor: 'rgba(16,185,129,0.14)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.45)',
    padding: 14,
    gap: 6,
    alignItems: 'center',
  },
  sentTitle: { color: '#6ee7b7', fontSize: 14, fontWeight: '900' },
  sentDesc: { color: '#d1fae5', fontSize: 11.5, textAlign: 'center' },
  drawerFooter: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(212,175,55,0.22)',
    backgroundColor: '#03110f',
    gap: 8,
  },
  goldCta: {
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2',
  },
  goldCtaText: { color: '#2b1803', fontSize: 12.5, fontWeight: '900' },
  emeraldCta: {
    backgroundColor: '#167963',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2dd4bf',
  },
  emeraldCtaText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  logoutCta: {
    backgroundColor: 'rgba(127,29,29,0.42)',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.45)',
  },
  logoutCtaText: { color: '#fecaca', fontSize: 12.5, fontWeight: '800' },
  versionText: { color: 'rgba(217,199,155,0.55)', fontSize: 10, textAlign: 'center' },
  notifBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 58,
  },
  notifSheet: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '78%',
    backgroundColor: '#061f1b',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.45)',
    overflow: 'hidden',
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212,175,55,0.28)',
    backgroundColor: '#092b24',
  },
  notifHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notifTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  markAllBtn: {
    backgroundColor: '#0d352d',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.35)',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  markAllText: { color: '#f5d87d', fontSize: 10.5, fontWeight: '800' },
  countPill: {
    backgroundColor: '#2dd4bf',
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  countPillText: { color: '#03130f', fontSize: 10, fontWeight: '900' },
  notifTabs: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  notifTab: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
  },
  notifTabActive: {
    backgroundColor: 'rgba(212,175,55,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(245,216,125,0.55)',
  },
  notifTabText: { color: '#d9c79b', fontSize: 11, fontWeight: '700' },
  notifTabTextActive: { color: '#f5d87d', fontWeight: '900' },
  notifList: { padding: 12, gap: 8 },
  emptyBox: { paddingVertical: 28, alignItems: 'center', gap: 6 },
  emptyGlyph: { fontSize: 30 },
  emptyTitle: { color: '#f5eedc', fontSize: 13, fontWeight: '900' },
  emptySub: { color: '#a3b8af', fontSize: 11, textAlign: 'center' },
  notifCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#08241d',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.32)',
    padding: 11,
  },
  notifCardCol: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    padding: 11,
    gap: 6,
  },
  notifCardUnread: {
    backgroundColor: '#0f362d',
    borderColor: 'rgba(245,216,125,0.48)',
  },
  notifCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  notifTypeTag: { color: '#2dd4bf', fontSize: 10, fontWeight: '800' },
  notifCardTitle: { color: '#fff4d6', fontSize: 12.5, fontWeight: '900' },
  notifCardBody: { color: '#d9c79b', fontSize: 11.5, textAlign: 'right', lineHeight: 17 },
  unreadCircle: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#2dd4bf',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  inviteActions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  declineBtn: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 9,
    paddingVertical: 7,
    alignItems: 'center',
  },
  declineText: { color: '#d9c79b', fontSize: 11, fontWeight: '800' },
  acceptBtn: {
    flex: 2,
    backgroundColor: '#167963',
    borderRadius: 9,
    paddingVertical: 7,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2dd4bf',
  },
  acceptText: { color: '#fff', fontSize: 11, fontWeight: '900' },
});
