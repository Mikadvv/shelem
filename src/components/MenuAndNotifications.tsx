import React, { useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  ChevronLeft,
  Crown,
  Gift,
  Headphones,
  Info,
  LogIn,
  LogOut,
  MessageCircle,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Trophy,
  User,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import {
  AppNotificationItem,
  AppScreen,
  FriendItem,
  FriendRequestItem,
  UserProfile,
} from '../types/shelem';
import { playUiTone, toFa } from '../utils/formatters';

interface MenuModalProps {
  open: boolean;
  user: UserProfile;
  soundEnabled: boolean;
  onClose: () => void;
  onNavigate: (screen: AppScreen) => void;
  onOpenWallet: () => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
  onSignOut: () => void;
  onRequestAuth: () => void;
}

export function MenuModal({
  open,
  user,
  soundEnabled,
  onClose,
  onNavigate,
  onOpenWallet,
  onOpenSettings,
  onOpenRules,
  onSignOut,
  onRequestAuth,
}: MenuModalProps) {
  const { s, num, dir, lang } = useI18n();
  const [subView, setSubView] = useState<'main' | 'support' | 'about' | 'privacy'>('main');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSent, setSupportSent] = useState(false);

  if (!open) return null;

  const closeAll = () => {
    setSubView('main');
    setSupportSent(false);
    onClose();
  };

  const go = (action: () => void) => {
    playUiTone('click', soundEnabled);
    closeAll();
    action();
  };

  const handleSupportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportSubject.trim() || !supportMessage.trim()) return;
    playUiTone('win', soundEnabled);
    setSupportSent(true);
    setSupportSubject('');
    setSupportMessage('');
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-[2px] flex justify-end"
      onClick={closeAll}
      dir={dir}
    >
      <div
        className="w-full max-w-[360px] h-full bg-[linear-gradient(180deg,#082822_0%,#051916_58%,#03110f_100%)] border-r border-[#d4af37]/35 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[#d4af37]/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {subView !== 'main' && (
              <button
                type="button"
                onClick={() => {
                  setSubView('main');
                  setSupportSent(false);
                }}
                className="w-8 h-8 rounded-lg bg-[#0d352d] border border-[#d4af37]/30 flex items-center justify-center text-[#f5d87d] cursor-pointer"
                aria-label={s.common.back}
              >
                <ChevronLeft className="w-4 h-4 rotate-180" />
              </button>
            )}
            <h2 className="text-base font-black text-[#f5d87d] truncate">
              {subView === 'support'
                ? s.menu.supportTitle
                : subView === 'about'
                ? s.menu.aboutTitle
                : subView === 'privacy'
                ? s.menu.privacyTitle
                : s.menu.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={closeAll}
            className="w-8 h-8 rounded-lg bg-[#0d352d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
            aria-label={s.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {subView === 'main' && (
            <>
              {/* Profile Snapshot */}
              <button
                type="button"
                onClick={() => go(() => (user.isGuest ? onRequestAuth() : onNavigate('PROFILE')))}
                className={`w-full royal-panel rounded-2xl p-3 flex items-center justify-between gap-3 ${lang === 'en' ? 'text-left' : 'text-right'} cursor-pointer hover:border-[#f5d87d]/60 transition-colors`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={user.avatarUrl || '/assets/av-me.jpg'}
                    alt={user.displayName}
                    className="w-11 h-11 rounded-full object-cover border border-[#f5d87d]/60 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-extrabold text-[#fff4d6] truncate">
                        {user.displayName}
                      </span>
                      {user.isVip && <Crown className="w-3.5 h-3.5 text-[#f5d87d] shrink-0" />}
                    </div>
                    <div className="text-[11px] text-[#d9c79b]/80 truncate" dir="ltr">
                      {user.isGuest ? s.common.guest : user.handle || `${s.common.level} ${num(user.level)}`}
                    </div>
                  </div>
                </div>
                <ChevronLeft className="w-4 h-4 text-[#d4af37] shrink-0" />
              </button>

              {/* Help, Rules, Support */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-[#d4af37]/85 px-1">{s.menu.helpSection}</div>
                <div className="royal-panel rounded-2xl divide-y divide-white/5 overflow-hidden">
                  <MenuRow
                    icon={<BookOpen className="w-4 h-4 text-[#f5d87d]" />}
                    label={s.menu.rulesRow}
                    sub={s.menu.rulesSub}
                    onClick={() => go(onOpenRules)}
                  />
                  <MenuRow
                    icon={<Headphones className="w-4 h-4 text-[#2dd4bf]" />}
                    label={s.menu.supportRow}
                    sub={s.menu.supportSub}
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setSubView('support');
                    }}
                  />
                  <MenuRow
                    icon={<ShieldCheck className="w-4 h-4 text-emerald-400" />}
                    label={s.menu.privacyRow}
                    sub={s.menu.privacySub}
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setSubView('privacy');
                    }}
                  />
                  <MenuRow
                    icon={<Info className="w-4 h-4 text-sky-300" />}
                    label={s.menu.aboutRow}
                    sub={s.menu.aboutSub}
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setSubView('about');
                    }}
                  />
                </div>
              </div>

              {/* Quick Navigation */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-[#d4af37]/85 px-1">{s.menu.quickAccessSection}</div>
                <div className="royal-panel rounded-2xl divide-y divide-white/5 overflow-hidden">
                  <MenuRow
                    icon={<User className="w-4 h-4 text-[#f5d87d]" />}
                    label={s.menu.myProfile}
                    onClick={() => go(() => (user.isGuest ? onRequestAuth() : onNavigate('PROFILE')))}
                  />
                  <MenuRow
                    icon={<Wallet className="w-4 h-4 text-emerald-300" />}
                    label={s.menu.walletRow}
                    onClick={() => go(onOpenWallet)}
                  />
                  <MenuRow
                    icon={<Gift className="w-4 h-4 text-amber-300" />}
                    label={s.menu.rewardsRow}
                    onClick={() => go(() => onNavigate('REWARDS'))}
                  />
                  <MenuRow
                    icon={<Trophy className="w-4 h-4 text-[#f5d87d]" />}
                    label={s.menu.leaguesRow}
                    onClick={() => go(() => onNavigate('LEAGUES'))}
                  />
                  <MenuRow
                    icon={<ShoppingBag className="w-4 h-4 text-[#2dd4bf]" />}
                    label={s.menu.marketRow}
                    onClick={() => go(() => onNavigate('MARKET'))}
                  />
                  <MenuRow
                    icon={<Users className="w-4 h-4 text-sky-300" />}
                    label={s.menu.friendsRow}
                    onClick={() => go(() => onNavigate('FRIENDS'))}
                  />
                  <MenuRow
                    icon={<Settings className="w-4 h-4 text-[#d9c79b]" />}
                    label={s.menu.settingsRow}
                    onClick={() => go(onOpenSettings)}
                  />
                </div>
              </div>
            </>
          )}

          {subView === 'support' && (
            <div className="space-y-3">
              <div className="royal-panel rounded-2xl p-3.5 text-xs text-[#d9c79b] leading-relaxed">
                اگر با خطای فنی، مشکل در میز، تراکنش یا گزارش تخلف مواجه شدید، پیام خود را ثبت کنید تا بررسی شود.
              </div>
              {supportSent ? (
                <div className="rounded-2xl border border-emerald-400/40 bg-emerald-900/25 p-4 text-center space-y-2">
                  <Check className="w-7 h-7 text-emerald-300 mx-auto" />
                  <div className="text-sm font-extrabold text-emerald-200">درخواست شما ثبت شد</div>
                  <p className="text-[11px] text-[#d9c79b]/85">
                    پیام پشتیبانی ذخیره شد. پس از اتصال پنل پشتیبانی سرور، پاسخ آن در بخش اعلان‌ها نمایش داده می‌شود.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSupportSubmit} className="space-y-3">
                  <div>
                    <label className="block text-[11px] text-[#d9c79b] mb-1">موضوع</label>
                    <input
                      type="text"
                      value={supportSubject}
                      onChange={(e) => setSupportSubject(e.target.value)}
                      placeholder="مثال: راهنمایی درباره میز یا حساب"
                      required
                      className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/35 px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#f5d87d]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#d9c79b] mb-1">شرح پیام</label>
                    <textarea
                      rows={5}
                      value={supportMessage}
                      onChange={(e) => setSupportMessage(e.target.value)}
                      placeholder="توضیحات خود را بنویسید..."
                      required
                      className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/35 px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#f5d87d] resize-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl royal-btn-gold text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    ارسال پیام پشتیبانی
                  </button>
                </form>
              )}
            </div>
          )}

          {subView === 'privacy' && (
            <div className="royal-panel rounded-2xl p-4 space-y-3 text-xs text-[#d9c79b] leading-relaxed">
              <div className="font-extrabold text-[#f5d87d]">اصول حریم خصوصی و بازی عادلانه</div>
              <p>
                اطلاعات هویتی (شماره تماس، ایمیل و نام کامل) تنها با اجازه شما نمایش داده می‌شود و می‌توانید در بخش تنظیمات هر کدام را مخفی کنید.
              </p>
              <p>
                نمایش زنده بازی به دوستان هم کاملاً اختیاری است و از تنظیمات حریم خصوصی قابل قطع و وصل است.
              </p>
              <p>
                در میزهای ضدتقلب، تمام دست‌ها قابل بررسی و بازپخش هستند و امتیازدهی و سطح فقط سمت سرور محاسبه می‌شود.
              </p>
              <button
                type="button"
                onClick={() => go(onOpenSettings)}
                className="w-full py-2 rounded-xl border border-[#d4af37]/35 bg-[#08241d] text-[#f5d87d] font-bold cursor-pointer"
              >
                رفتن به تنظیمات حریم خصوصی
              </button>
            </div>
          )}

          {subView === 'about' && (
            <div className="royal-panel rounded-2xl p-4 space-y-3 text-xs text-[#d9c79b] leading-relaxed">
              <div className="font-extrabold text-[#f5d87d] text-sm">شاه شلم لایو</div>
              <p>نسخه اپلیکیشن: {toFa('1.0.0')}</p>
              <p>
                باشگاه شلم ۴ نفره آنلاین با میزهای رسمی و خصوصی، رده‌بندی هفتگی، ماهانه و فصلی، بازپخش کامل دست‌ها و سیستم ضدتقلب.
              </p>
              <p className="text-[11px] text-[#d9c79b]/75">
                امتیاز لیگ و سطح تنها از میزهای رسمی محاسبه می‌شود و میزهای ساخته‌شده توسط کاربران امتیاز تجربه اضافه نمی‌کنند.
              </p>
            </div>
          )}
        </div>

        {/* Footer Auth Action */}
        <div className="p-4 border-t border-[#d4af37]/20 space-y-2">
          {user.isGuest ? (
            <button
              type="button"
              onClick={() => go(onRequestAuth)}
              className="w-full py-2.5 rounded-xl royal-btn-gold text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {s.menu.signInOrRegister}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => go(onSignOut)}
              className="w-full py-2.5 rounded-xl border border-rose-400/35 bg-rose-950/30 text-xs font-bold text-rose-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {s.common.logout}
            </button>
          )}
          <div className="text-center text-[10px] text-[#d9c79b]/55">{s.menu.versionLabel}</div>
        </div>
      </div>
    </div>
  );
}

function MenuRow({
  icon,
  label,
  sub,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  sub?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-white/5 transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-8 h-8 rounded-xl bg-[#041812] border border-[#d4af37]/25 flex items-center justify-center shrink-0">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#f5eedc] truncate">{label}</div>
          {sub && <div className="text-[10px] text-[#d9c79b]/65 truncate">{sub}</div>}
        </div>
      </div>
      <ChevronLeft className="w-4 h-4 text-[#d4af37]/75 shrink-0" />
    </button>
  );
}

interface NotificationsModalProps {
  open: boolean;
  soundEnabled: boolean;
  notifications: AppNotificationItem[];
  unreadFriends: FriendItem[];
  friendRequests: FriendRequestItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onOpenNotification: (item: AppNotificationItem) => void;
  onAcceptTableInvite?: (item: AppNotificationItem) => void;
  onDeclineTableInvite?: (item: AppNotificationItem) => void;
  onOpenFriendChat: (friendId: string) => void;
  onAcceptFriendRequest: (requestId: string) => void;
  onDeclineFriendRequest: (requestId: string) => void;
}

type NotifTab = 'all' | 'app' | 'messages' | 'requests';

export function NotificationsModal({
  open,
  soundEnabled,
  notifications,
  unreadFriends,
  friendRequests,
  onClose,
  onMarkAllRead,
  onOpenNotification,
  onAcceptTableInvite,
  onDeclineTableInvite,
  onOpenFriendChat,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
}: NotificationsModalProps) {
  const { s, fmt, num, dir, lang } = useI18n();
  const [tab, setTab] = useState<NotifTab>('all');

  if (!open) return null;

  const unreadAppCount = notifications.filter((n) => !n.read).length;
  const unreadMsgTotal = unreadFriends.reduce((sum, f) => sum + f.unread, 0);
  const reqCount = friendRequests.length;
  const totalBadge = unreadAppCount + unreadMsgTotal + reqCount;

  const showApp = tab === 'all' || tab === 'app';
  const showMessages = tab === 'all' || tab === 'messages';
  const showRequests = tab === 'all' || tab === 'requests';

  const visibleCount =
    (showApp ? notifications.length : 0) +
    (showMessages ? unreadFriends.length : 0) +
    (showRequests ? friendRequests.length : 0);

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-[2px] flex items-start justify-center p-3 pt-12"
      onClick={onClose}
      dir={dir}
    >
      <div
        className="w-full max-w-[420px] max-h-[80vh] rounded-2xl border border-[#d4af37]/40 bg-[linear-gradient(180deg,#092b24_0%,#051916_100%)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#d4af37]/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[#f5d87d] shrink-0" />
            <h2 className="text-sm font-black text-[#f5d87d]">{s.notifications.title}</h2>
            {totalBadge > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#2dd4bf]/20 text-[#7ef3cf] text-[10px] font-extrabold tabular-nums">
                {num(totalBadge)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {unreadAppCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  playUiTone('click', soundEnabled);
                  onMarkAllRead();
                }}
                className="px-2.5 py-1 rounded-lg bg-[#0d352d] border border-[#d4af37]/30 text-[10px] font-bold text-[#f5d87d] flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3 h-3" />
                {s.notifications.markAllRead}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-[#0d352d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
              aria-label={s.common.close}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="px-3 py-2 border-b border-white/5 grid grid-cols-4 gap-1.5">
          {[
            { id: 'all' as const, label: s.notifications.tabAll, count: notifications.length + unreadFriends.length + reqCount },
            { id: 'app' as const, label: s.notifications.tabApp, count: unreadAppCount },
            { id: 'messages' as const, label: s.notifications.tabMessages, count: unreadMsgTotal },
            { id: 'requests' as const, label: s.notifications.tabRequests, count: reqCount },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-1.5 px-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-[#d4af37]/20 text-[#f5d87d] border border-[#f5d87d]/45'
                  : 'bg-white/5 text-[#d9c79b]/75 border border-transparent'
              }`}
            >
              {t.label}
              {t.count > 0 ? ` (${num(t.count)})` : ''}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {visibleCount === 0 && (
            <div className="py-10 text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#0d352d] border border-[#d4af37]/25 flex items-center justify-center">
                <Bell className="w-6 h-6 text-[#d4af37]/60" />
              </div>
              <div className="text-xs font-bold text-[#f5eedc]">{s.notifications.empty}</div>
            </div>
          )}

          {showRequests &&
            friendRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-xl border border-[#2dd4bf]/30 bg-[#0d352d]/60 p-3 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#041812] border border-[#2dd4bf]/40 flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4 text-[#2dd4bf]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f5eedc] truncate">
                      {fmt(s.notifications.friendReqFrom, { name: req.name })}
                    </div>
                    <div className="text-[10px] text-[#d9c79b]/75 truncate" dir="ltr">
                      {req.handle} · {s.common.level} {num(req.level)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onAcceptFriendRequest(req.id)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600/80 text-white text-[10px] font-bold cursor-pointer"
                  >
                    {s.notifications.accept}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeclineFriendRequest(req.id)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 text-[#d9c79b] text-[10px] font-bold cursor-pointer"
                  >
                    {s.notifications.decline}
                  </button>
                </div>
              </div>
            ))}

          {showMessages &&
            unreadFriends.map((friend) => (
              <button
                key={`msg_${friend.id}`}
                type="button"
                onClick={() => {
                  onOpenFriendChat(friend.id);
                  onClose();
                }}
                className={`w-full rounded-xl border border-[#d4af37]/25 bg-[#08241d] hover:bg-[#0d352d] p-3 flex items-center justify-between gap-2 ${lang === 'en' ? 'text-left' : 'text-right'} cursor-pointer`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#041812] border border-[#f5d87d]/40 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4 text-[#f5d87d]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f5eedc] truncate">
                      {fmt(s.notifications.unreadFrom, { name: friend.name })}
                    </div>
                    <div className="text-[11px] text-[#d9c79b]/80 truncate">{friend.lastMessage}</div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#2dd4bf] text-[#03130f] text-[10px] font-black tabular-nums shrink-0">
                  {num(friend.unread)}
                </span>
              </button>
            ))}

          {showApp &&
            notifications.map((item) =>
              item.inviteType === 'TABLE_INVITE' ? (
                <div
                  key={item.id}
                  className={`w-full rounded-xl border p-3 space-y-2 ${lang === 'en' ? 'text-left' : 'text-right'} ${
                    item.read
                      ? 'border-white/10 bg-white/5 text-[#d9c79b]/80'
                      : 'border-[#f5d87d]/40 bg-[#11372f]/75 text-[#fff4d6]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <Bell className="w-4 h-4 text-[#f5d87d] mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold truncate">{item.title}</span>
                        <span className="text-[10px] text-[#d9c79b]/65 shrink-0">{item.timeLabel}</span>
                      </div>
                      <p className="text-[11px] text-[#d9c79b]/85 leading-relaxed">{item.body}</p>
                    </div>
                  </div>
                  {!item.read && onAcceptTableInvite && onDeclineTableInvite && (
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onDeclineTableInvite(item);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/10 text-[#d9c79b] text-[10px] font-bold cursor-pointer"
                      >
                        {s.notifications.decline}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAcceptTableInvite(item);
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-lg royal-btn-emerald text-white text-[10px] font-bold cursor-pointer"
                      >
                        {s.notifications.acceptAndJoin}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onOpenNotification(item);
                    onClose();
                  }}
                  className={`w-full rounded-xl border p-3 flex items-start gap-2.5 text-right cursor-pointer ${
                    item.read
                      ? 'border-white/10 bg-white/5 text-[#d9c79b]/80'
                      : 'border-[#f5d87d]/40 bg-[#11372f]/75 text-[#fff4d6]'
                  }`}
                >
                  <Bell className="w-4 h-4 text-[#f5d87d] mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{item.title}</span>
                      <span className="text-[10px] text-[#d9c79b]/65 shrink-0">{item.timeLabel}</span>
                    </div>
                    <p className="text-[11px] text-[#d9c79b]/85 leading-relaxed">{item.body}</p>
                  </div>
                </button>
              )
            )}
        </div>
      </div>
    </div>
  );
}
