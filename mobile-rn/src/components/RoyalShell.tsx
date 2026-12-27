import { t } from "../i18n";
import React, { ReactNode } from 'react';
import { Image, ImageBackground, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { getAbsoluteAssetUri, uiAsset } from '../data/tables';
import { formatCoinsEn, formatUsdt, toFa } from '../theme';
import type { AppRoute, UserAccount } from '../types';
import { TwoPieceHeaderFrame } from './TwoPieceHeaderFrame';
interface RoyalShellProps {
  route: AppRoute;
  user: UserAccount;
  unreadNotifications: number;
  unreadMessages: number;
  /** Optional override for header height (defaults taller on Lobby) */
  headerHeight?: number;
  onNavigate: (route: AppRoute) => void;
  onOpenNotifications: () => void;
  onOpenMenu: () => void;
  onOpenSettings: () => void;
  onOpenWallet: () => void;
  onRequestAuth: () => void;
  children: ReactNode;
}
function getNAv_items(): Array<{
  route: AppRoute;
  label: string;
  icon: string;
  wRatio: number;
  hRatio: number;
  raise?: boolean;
}> {
  return [{
  route: 'LEAGUES',
  label: t('ka5z30e'),
  icon: '/ui-h/h-nav-1.webp',
  wRatio: 0.105,
  hRatio: 0.068
}, {
  route: 'MARKET',
  label: t('kynv9qt'),
  icon: '/ui-h/h-nav-market.webp',
  wRatio: 0.086,
  hRatio: 0.058
}, {
  route: 'LOBBY',
  label: t('kzh4ug7'),
  icon: '/ui-h/h-nav-3.webp',
  wRatio: 0.114,
  hRatio: 0.114,
  raise: true
}, {
  route: 'FRIENDS',
  label: t('k1stmrja'),
  icon: '/ui-h/h-nav-4.webp',
  wRatio: 0.079,
  hRatio: 0.066
}, {
  route: 'REWARDS',
  label: t('ky6x0qm'),
  icon: '/ui-h/h-nav-5.webp',
  wRatio: 0.079,
  hRatio: 0.067
}];
}
export function RoyalShell({
  route,
  user,
  unreadNotifications,
  unreadMessages,
  headerHeight,
  onNavigate,
  onOpenNotifications,
  onOpenMenu,
  onOpenSettings,
  onOpenWallet,
  onRequestAuth,
  children
}: RoyalShellProps) {
  const {
    width,
    height
  } = useWindowDimensions();
  const W = Math.min(width, 460);
  const Y = Math.min(height, W * 2.1674);
  const isHome = route === 'LOBBY';
  const xpMax = Math.max(1, user.xpNext || 100);
  const xpPct = Math.min(100, Math.max(0, Math.round(Math.max(0, user.xp) / xpMax * 100)));

  // Consistent compact header height across Lobby and all bottom-nav sub-pages
  const headerH = headerHeight ?? Math.max(74, Math.round(Y * 0.105));
  const navH = Math.max(60, Math.round(Y * 0.0825));
  const avatarSize = Math.round(W * 0.128);
  // Balance bars: each pill keeps its artwork's own aspect ratio so the coin
  // stays round (gold bar 975x186, Tjoker bar 980x211).
  const walletW = W * 0.36;
  const goldPillH = Math.max(20, Math.round(walletW / (975 / 186)));
  const tjokerPillH = Math.max(20, Math.round(walletW / (980 / 211)));
  const walletGap = Math.max(4, Math.round(headerH * 0.055));
  const walletTotalH = goldPillH + tjokerPillH + walletGap;
  return <ImageBackground source={{
    uri: uiAsset('/ui-h/home-ground.webp'),
    cache: 'force-cache'
  }} style={styles.root} resizeMode="stretch">
      {/* Top Header using exact Waiting Room upper frame (m2-header-top.png) */}
      <View style={styles.headerOuter}>
        <TwoPieceHeaderFrame width={W} height={headerH} zIndex={14}>
          {/* Avatar Medal + Level Badge + VIP (Left Piece) */}
          <TouchableOpacity activeOpacity={0.85} onPress={() => user.isGuest ? onRequestAuth() : onNavigate('PROFILE')} style={[styles.avatarOuter, {
          left: W * 0.022,
          top: Math.max(5, (headerH - avatarSize) * (user.isVip && !user.isGuest ? 0.36 : 0.48)),
          width: avatarSize,
          height: avatarSize,
          borderRadius: avatarSize / 2
        }]}>
            <Image source={{
            uri: getAbsoluteAssetUri(user.avatarUrl),
            cache: 'force-cache'
          }} style={styles.avatarImg} resizeMode="cover" />
            {!user.isGuest && <View style={[styles.lvBadge, {
            backgroundColor: user.level >= 50 ? '#f5cd64' : '#dfe6ee',
            borderColor: user.level >= 50 ? '#4a2b08' : '#263342'
          }]}>
                <Text style={[styles.lvText, {
              color: user.level >= 50 ? '#3d2606' : '#182330'
            }]}>
                  {toFa(user.level)}
                </Text>
              </View>}
            {!user.isGuest && user.isVip && <Image source={{
            uri: uiAsset('/ui-h/h-vip.webp'),
            cache: 'force-cache'
          }} style={styles.vipBadge} resizeMode="contain" />}
          </TouchableOpacity>

          {/* Name + XP Bar (Left Piece, stays left of m2-header diagonal divider) */}
          <TouchableOpacity activeOpacity={0.85} onPress={() => user.isGuest ? onRequestAuth() : onNavigate('PROFILE')} style={[styles.whoBox, {
          left: W * 0.162,
          top: Math.max(8, (headerH - 40) * 0.45),
          width: W * 0.162
        }]}>
            <Text style={[styles.whoName, {
            fontSize: Math.max(11, W * 0.031)
          }]} numberOfLines={1}>
              {user.displayName}
            </Text>
            {!user.isGuest ? <View style={styles.xpWrap}>
                <View style={[styles.xpTrack, {
              height: Math.max(5.5, W * 0.014)
            }]}>
                  <View style={[styles.xpFill, {
                width: `${xpPct}%`
              }]} />
                </View>
                <Text style={styles.xpText}>
                  {toFa(user.xp)}/{toFa(xpMax)}
                </Text>
              </View> : <Text style={styles.guestSub}>{t("kqedjr9")}</Text>}
          </TouchableOpacity>

          {/* Wallet Capsules (Right Piece) OR Guest Login CTA */}
          {user.isGuest ? <TouchableOpacity onPress={onRequestAuth} style={[styles.guestLoginPill, {
          left: W * 0.405,
          top: Math.max(10, (headerH - Math.round(headerH * 0.44)) * 0.48),
          width: W * 0.36,
          height: Math.round(headerH * 0.44)
        }]}>
              <Text style={styles.guestLoginText}>{t("kkv91pv")}</Text>
            </TouchableOpacity> : <View style={[styles.walletCol, {
          left: W * 0.405,
          top: Math.max(6, Math.round((headerH - walletTotalH) * 0.46)),
          width: W * 0.36,
          gap: walletGap
        }]}>
              <TouchableOpacity onPress={onOpenWallet} style={[styles.walletPill, {
            height: goldPillH
          }]}>
                <ImageBackground source={{
              uri: uiAsset('/ui-h/h-bar-gold.webp'),
              cache: 'force-cache'
            }} style={styles.walletPillBg} resizeMode="stretch">
                  <Text style={[styles.walletVal, {
                fontSize: Math.max(10.5, W * 0.032)
              }]} numberOfLines={1}>
                    {formatCoinsEn(user.coins)}
                  </Text>
                </ImageBackground>
              </TouchableOpacity>
              <TouchableOpacity onPress={onOpenWallet} style={[styles.walletPill, {
            height: tjokerPillH
          }]}>
                <ImageBackground source={{
              uri: uiAsset('/ui-h/h-bar-tjoker.webp'),
              cache: 'force-cache'
            }} style={styles.walletPillBg} resizeMode="stretch">
                  <Text style={[styles.walletVal, {
                fontSize: Math.max(10, W * 0.030)
              }]} numberOfLines={1}>
                    {formatUsdt(user.usdt)}
                  </Text>
                </ImageBackground>
              </TouchableOpacity>
            </View>}

          {/* Right Utility Icons (gear, menu, bell) */}
          <TouchableOpacity onPress={onOpenSettings} style={[styles.iconBtn, {
          left: W * 0.805,
          top: Math.round(headerH * 0.16),
          width: W * 0.062,
          height: W * 0.064
        }]}>
            <Image source={{
            uri: uiAsset('/ui-h/h-ic-gear.webp'),
            cache: 'force-cache'
          }} style={styles.fullImg} resizeMode="contain" />
          </TouchableOpacity>
          <TouchableOpacity onPress={onOpenMenu} style={[styles.iconBtn, {
          left: W * 0.902,
          top: Math.round(headerH * 0.18),
          width: W * 0.056,
          height: W * 0.052
        }]}>
            <Image source={{
            uri: uiAsset('/ui-h/h-ic-menu.webp'),
            cache: 'force-cache'
          }} style={styles.fullImg} resizeMode="contain" />
          </TouchableOpacity>
          <TouchableOpacity onPress={onOpenNotifications} style={[styles.iconBtn, {
          left: W * 0.902,
          top: Math.round(headerH * 0.54),
          width: W * 0.058,
          height: W * 0.064
        }]}>
            <Image source={{
            uri: uiAsset('/ui-h/h-ic-bell.webp'),
            cache: 'force-cache'
          }} style={styles.fullImg} resizeMode="contain" />
            {unreadNotifications > 0 && <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>
                  {unreadNotifications > 99 ? t("k38bo0y") : toFa(unreadNotifications)}
                </Text>
              </View>}
          </TouchableOpacity>
        </TwoPieceHeaderFrame>
      </View>

      {/* Main Content Area */}
      <View style={[styles.content, !isHome && styles.contentSub]}>{children}</View>

      {/* Bottom 5-Tab Art-Kit Navigation Bar */}
      <View style={[styles.navBar, {
      height: navH
    }]}>
        <View style={styles.navGoldLine} />
        {getNAv_items().map(item => {
        const active = route === item.route;
        // Unread messages only show a small dot on the tab (no numeric counter).
        const unreadDot = item.route === 'FRIENDS' && unreadMessages > 0;
        return <TouchableOpacity key={item.route} activeOpacity={0.85} onPress={() => onNavigate(item.route)} style={[styles.navBtn, active && styles.navBtnActive]}>
              <Image source={{
            uri: uiAsset(item.icon),
            cache: 'force-cache'
          }} style={{
            width: Math.round(W * item.wRatio),
            height: Math.round(W * item.hRatio),
            marginTop: item.raise ? -Math.round(navH * 0.34) : 2,
            opacity: active ? 1 : 0.85
          }} resizeMode="contain" />
              {unreadDot && <View style={styles.navDot} />}
              <Text style={[styles.navLabel, item.raise && styles.navLabelHome, active && styles.navLabelActive]}>
                {item.label}
              </Text>
            </TouchableOpacity>;
      })}
      </View>
    </ImageBackground>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0c2b2b'
  },
  headerOuter: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: 'transparent',
    zIndex: 14
  },
  crescent: {
    position: 'absolute',
    top: 0,
    opacity: 0.95
  },
  avatarOuter: {
    position: 'absolute',
    borderWidth: 2.5,
    borderColor: '#eddcae',
    backgroundColor: '#123048',
    overflow: 'visible',
    zIndex: 8
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: 999
  },
  lvBadge: {
    position: 'absolute',
    left: -4,
    bottom: -2,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  lvText: {
    fontSize: 10,
    fontWeight: '900'
  },
  vipBadge: {
    position: 'absolute',
    bottom: -11,
    alignSelf: 'center',
    width: 44,
    height: 20
  },
  whoBox: {
    position: 'absolute',
    zIndex: 7
  },
  whoName: {
    color: '#fdf7ea',
    fontWeight: '800',
    textAlign: 'left'
  },
  xpWrap: {
    marginTop: 4,
    width: '100%',
    gap: 2
  },
  xpTrack: {
    width: '100%',
    borderRadius: 999,
    backgroundColor: '#0c1a2b',
    borderWidth: 1,
    borderColor: 'rgba(233, 196, 137, 0.4)',
    overflow: 'hidden'
  },
  xpFill: {
    height: '100%',
    backgroundColor: '#e6bd6c',
    borderRadius: 999
  },
  xpText: {
    color: '#ffe7b4',
    fontSize: 9,
    fontWeight: '800',
    textAlign: 'left'
  },
  guestSub: {
    color: '#d6cbb3',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2
  },
  guestLoginPill: {
    position: 'absolute',
    backgroundColor: '#d4a648',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#fff0d2',
    alignItems: 'center',
    justifyContent: 'center'
  },
  guestLoginText: {
    color: '#2b1803',
    fontSize: 11,
    fontWeight: '900'
  },
  walletCol: {
    position: 'absolute',
    gap: 4,
    zIndex: 7
  },
  walletPill: {
    width: '100%'
  },
  walletPillBg: {
    flex: 1,
    justifyContent: 'center',
    // keep the amount clear of the coin on the left and the "+" button on the
    // right of both balance-bar sprites (the "+" starts at ~82% of the width)
    paddingLeft: '24%',
    paddingRight: '19%'
  },
  walletVal: {
    color: '#fff3d6',
    fontWeight: '800',
    textAlign: 'center'
  },
  iconBtn: {
    position: 'absolute',
    zIndex: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  fullImg: {
    width: '100%',
    height: '100%'
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#2dd4bf',
    borderWidth: 1,
    borderColor: '#03130f',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  bellBadgeText: {
    color: '#03130f',
    fontSize: 9,
    fontWeight: '900'
  },
  content: {
    flex: 1,
    overflow: 'hidden'
  },
  contentSub: {
    backgroundColor: 'rgba(6, 22, 23, 0.88)'
  },
  navBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#051a1c',
    position: 'relative',
    zIndex: 12
  },
  navGoldLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 2.5,
    backgroundColor: '#d2b47c'
  },
  navBtn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 4
  },
  navBtnActive: {
    backgroundColor: 'rgba(232, 189, 99, 0.16)',
    borderTopWidth: 2,
    borderTopColor: '#ffe291'
  },
  navLabel: {
    color: '#f2e6cc',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2
  },
  navLabelHome: {
    fontSize: 12,
    color: '#fff6e0',
    fontWeight: '900'
  },
  navLabelActive: {
    color: '#ffeec6',
    fontWeight: '900'
  },
  navBadge: {
    position: 'absolute',
    top: 4,
    right: '20%',
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#2dd4bf',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  navBadgeText: {
    color: '#03130f',
    fontSize: 9,
    fontWeight: '900'
  },
  // Small unread dot on the friends tab (replaces the old numeric badge).
  navDot: {
    position: 'absolute',
    top: 5,
    right: '24%',
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#f87171',
    borderWidth: 1,
    borderColor: '#03130f'
  }
});
