import React from 'react';
import { AppScreen, UserProfile } from '../types/shelem';
import { useI18n } from '../i18n/I18nContext';
import { formatCoins, formatUsdt } from '../utils/formatters';

interface AppShellProps {
  activeScreen: AppScreen;
  user: UserProfile;
  soundEnabled: boolean;
  unreadFriendsCount: number;
  unreadNotificationsCount?: number;
  onNavigate: (screen: AppScreen) => void;
  onToggleSound: () => void;
  onOpenWallet: () => void;
  onOpenSettings: () => void;
  onOpenMenu: () => void;
  onOpenNotifications: () => void;
  onOpenRewards: () => void;
  onRequestAuth: () => void;
  children: React.ReactNode;
}

const FRAGMENT_MAP: Record<AppScreen, string> = {
  LOGIN: 'game',
  HOME: 'game',
  TABLES: 'game',
  MATCHMAKING: 'game',
  GAME: 'game',
  LEAGUES: 'leagues',
  MARKET: 'market',
  FRIENDS: 'account',
  REWARDS: 'rewards',
  PROFILE: 'game',
};

export function AppShell({
  activeScreen,
  user,
  unreadFriendsCount,
  unreadNotificationsCount,
  onNavigate,
  onOpenWallet,
  onOpenSettings,
  onOpenMenu,
  onOpenNotifications,
  onOpenRewards,
  onRequestAuth,
  children,
}: AppShellProps) {
  const { s, num } = useI18n();
  const bellBadge = unreadNotificationsCount ?? unreadFriendsCount;
  const frag = FRAGMENT_MAP[activeScreen] || 'game';
  const xpMax = Math.max(1, user.xpNext || 100);
  const xpPct = Math.min(100, Math.max(0, Math.round((user.xp / xpMax) * 100)));

  return (
    <div className="sl-viewport sl-viewport--home">
      <div className="home" data-frag={frag}>
        {/* Top Lobby Chrome */}
        <header className="htop">
          <svg viewBox="0 0 756 162" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="htopBg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#071f20" stopOpacity="0.98" />
                <stop offset="100%" stopColor="#082428" stopOpacity="0.96" />
              </linearGradient>
              <linearGradient id="htopGoldLine" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#524229" />
                <stop offset="28%" stopColor="#eddcae" />
                <stop offset="62%" stopColor="#d2b47c" />
                <stop offset="88%" stopColor="#8b6b35" />
                <stop offset="100%" stopColor="#463720" />
              </linearGradient>
            </defs>
            <rect width="756" height="157" fill="url(#htopBg)" />
            <rect x="0" y="156.5" width="756" height="5.5" fill="url(#htopGoldLine)" />
          </svg>
          <img className="hcr" src="/assets/ui-h/h-crescent.png" alt="" />
        </header>

        {/* Player Identity & XP Bar */}
        <div
          className="hwho cursor-pointer pointer-events-auto"
          onClick={() => (user.isGuest ? onRequestAuth() : onNavigate('PROFILE'))}
        >
          <div className="hw-name">{user.displayName}</div>
          {!user.isGuest && (
            <div className="hw-lv">
              <span className="hw-xp">
                <i style={{ width: `${xpPct}%` }} />
              </span>
              <em className="hw-xprem">
                {num(user.xp)}/{num(xpMax)}
              </em>
            </div>
          )}
        </div>

        {!user.isGuest && user.isVip && <div className="hw-vip" />}

        {/* Top Wallet Pills or Guest CTA */}
        {user.isGuest ? (
          <div className="hwallet flex items-center justify-center">
            <button
              type="button"
              onClick={onRequestAuth}
              className="royal-btn-gold px-3 py-1.5 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
            >
              {s.common.loginWithAccount}
            </button>
          </div>
        ) : (
          <div className="hwallet">
            <button
              type="button"
              onClick={onOpenWallet}
              className="hl hcur hcur-coin"
              data-coin-target="true"
              aria-label={s.nav.coinBalanceAria}
            >
              <b>{formatCoins(user.coins)}</b>
            </button>
            <button
              type="button"
              onClick={onOpenWallet}
              className="hl hcur hcur-teth"
              data-usdt-target="true"
              aria-label={s.nav.usdtBalanceAria}
            >
              <b>{formatUsdt(user.usdt)} توکر</b>
            </button>
          </div>
        )}

        {/* Avatar Medal + Level Star */}
        <button
          type="button"
          onClick={() => onNavigate('PROFILE')}
          className="hl h-medal"
          aria-label={s.nav.profile}
        >
          <span className="hm-av">
            <img
              src={user.avatarUrl || '/assets/av-me.jpg'}
              alt={user.displayName}
              referrerPolicy="no-referrer"
            />
          </span>
        </button>

        {!user.isGuest && (() => {
          const GOLD_LEVEL_STAR_THRESHOLD = 50;
          const starTier = user.level >= GOLD_LEVEL_STAR_THRESHOLD ? 'gold' : 'silver';
          const gradId = starTier === 'gold' ? 'hLvStarGold' : 'hLvStarSilver';
          const levelText = num(user.level);
          return (
            <div
              className="h-lv"
              data-star-tier={starTier}
              data-digits={String(user.level).length >= 3 ? '3' : '2'}
            >
              <svg viewBox="0 0 64 64" aria-hidden="true">
                <defs>
                  <linearGradient id="hLvStarSilver" x1="15%" y1="0%" x2="85%" y2="100%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="32%" stopColor="#dfe6ee" />
                    <stop offset="68%" stopColor="#9faab8" />
                    <stop offset="100%" stopColor="#6c7888" />
                  </linearGradient>
                  <linearGradient id="hLvStarGold" x1="15%" y1="0%" x2="85%" y2="100%">
                    <stop offset="0%" stopColor="#fff4c4" />
                    <stop offset="35%" stopColor="#f5cd64" />
                    <stop offset="72%" stopColor="#d49b2f" />
                    <stop offset="100%" stopColor="#9a6816" />
                  </linearGradient>
                </defs>
                <polygon
                  points="32,2 40,22 61,22 44,35 50,56 32,44 14,56 20,35 3,22 24,22"
                  fill={`url(#${gradId})`}
                  stroke={starTier === 'gold' ? '#4a2b08' : '#263342'}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
              </svg>
              <b>{levelText}</b>
            </div>
          );
        })()}

        {/* Top-Right Icons (background images set by CSS classes) */}
        <button type="button" onClick={onOpenSettings} className="hl h-gear" aria-label={s.nav.settings} />
        <button
          type="button"
          onClick={onOpenMenu}
          className="hl h-menu"
          aria-label={s.nav.menu}
        />
        <button
          type="button"
          onClick={onOpenNotifications}
          className="hl h-bell"
          aria-label={s.nav.notifications}
        >
          {bellBadge > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#2dd4bf] text-[#03130f] border border-[#03130f] text-[9px] font-black leading-none flex items-center justify-center tabular-nums">
              {bellBadge > 99 ? num('99+') : num(bellBadge)}
            </span>
          )}
        </button>

        {/* Scrollable Pane (Home, Leagues, Market, Friends) */}
        <main className="hpane">{children}</main>

        {/* Bottom 5-Tab Art-Kit Nav Bar */}
        <div className="hnavp">
          <svg viewBox="0 0 756 112" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="hnavBg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0a2626" stopOpacity="0.98" />
                <stop offset="100%" stopColor="#031015" stopOpacity="1" />
              </linearGradient>
              <linearGradient id="hnavGoldLine" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#463720" />
                <stop offset="28%" stopColor="#eddcae" />
                <stop offset="62%" stopColor="#d2b47c" />
                <stop offset="88%" stopColor="#8b6b35" />
                <stop offset="100%" stopColor="#524229" />
              </linearGradient>
            </defs>
            <rect y="4.5" width="756" height="107.5" fill="url(#hnavBg)" />
            <rect x="0" y="0" width="756" height="5" fill="url(#hnavGoldLine)" />
          </svg>
        </div>

        <nav className="hbar" dir="ltr" aria-label={s.nav.mainAria}>
          {(() => {
            const activeTabIdx =
              activeScreen === 'LEAGUES'
                ? 0
                : activeScreen === 'MARKET'
                ? 1
                : activeScreen === 'HOME'
                ? 2
                : activeScreen === 'FRIENDS'
                ? 3
                : activeScreen === 'REWARDS'
                ? 4
                : -1;
            return (
              <div
                className="hbar-indicator"
                style={{
                  transform: `translateX(${Math.max(0, activeTabIdx) * 100}%)`,
                  opacity: activeTabIdx >= 0 ? 1 : 0,
                }}
                aria-hidden="true"
              />
            );
          })()}

          <button
            type="button"
            onClick={() => onNavigate('LEAGUES')}
            className={`hnb-1 ${activeScreen === 'LEAGUES' ? 'on' : ''}`}
          >
            <i />
            <span>{s.nav.leagues}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('MARKET')}
            className={`hnb-2 ${activeScreen === 'MARKET' ? 'on' : ''}`}
          >
            <i />
            <span>{s.nav.market}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('HOME')}
            className={`hnb-3 ${activeScreen === 'HOME' ? 'on' : ''}`}
          >
            <i />
            <span>{s.nav.home}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('FRIENDS')}
            className={`hnb-4 ${activeScreen === 'FRIENDS' ? 'on' : ''}`}
          >
            <i />
            <span>{s.nav.friends}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('REWARDS')}
            className={`hnb-5 ${activeScreen === 'REWARDS' ? 'on' : ''}`}
          >
            <i />
            <span>{s.nav.rewards}</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
