import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  ImageBackground,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { addFriend, sendDirectMessage, submitCheatReport } from '../api/client';
import { getAbsoluteAssetUri, TABLE_THEME_OPTIONS, TableThemeId, uiAsset } from '../data/tables';
import { SUIT_NAMES_FA, SUIT_SYMBOLS } from '../game/shelemEngine';
import type { TrickMoveLogItem } from '../screens/GameTableScreen';
import { COLORS, formatCoins, toFa } from '../theme';
import type { BaseSuit, Card, UserAccount } from '../types';
import { CardView } from './CardView';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export interface PublicPlayerInspectPayload {
  id: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
  level: number;
  isVip: boolean;
  gamesPlayed?: number;
  wins?: number;
  shelemCount?: number;
  bio?: string;
}

export interface ReplayModalPayload {
  title: string;
  trumpSuit?: BaseSuit;
  contractBid: number;
  moves: TrickMoveLogItem[];
}

export interface HonorDetailPayload {
  id: string;
  title: string;
  img: string;
  description: string;
  unitLabel: string;
  target: number;
  currentValue: number;
  earned: boolean;
  rewardCoins?: number;
}

/* =====================================================================
 * 1. USER PROFILE MODAL (Inspect Opponent / Partner / Friend)
 * ===================================================================== */
export function UserProfileModal({
  visible,
  player,
  currentUser,
  onClose,
}: {
  visible: boolean;
  player: PublicPlayerInspectPayload | null;
  currentUser: UserAccount;
  onClose: () => void;
}) {
  const [friendStatus, setFriendStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [dmText, setDmText] = useState('');
  const [dmStatus, setDmStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setFriendStatus('idle');
      setDmText('');
      setDmStatus('idle');
      setFeedback(null);
    }
  }, [visible, player?.id]);

  if (!visible || !player) return null;

  const isSelf = player.id === currentUser.userId || player.handle === currentUser.handle;
  const isBot = player.id.startsWith('bot_') || player.id.startsWith('ai_');
  const games = player.gamesPlayed ?? 0;
  const wins = player.wins ?? 0;
  const winRate = games > 0 ? Math.round((wins / games) * 100) : 0;

  const handleAddFriend = async () => {
    if (currentUser.isGuest) {
      setFeedback('برای افزودن دوست ابتدا وارد حساب کاربری شوید.');
      return;
    }
    if (isBot) {
      setFriendStatus('sent');
      setFeedback('این بازیکن ربات تمرینی است.');
      return;
    }
    setFriendStatus('sending');
    setFeedback(null);
    try {
      await addFriend(player.handle);
      setFriendStatus('sent');
      setFeedback('درخواست دوستی ثبت شد.');
    } catch (err) {
      setFriendStatus('error');
      setFeedback(err instanceof Error ? err.message : 'ثبت درخواست دوستی ناموفق بود.');
    }
  };

  const handleSendDm = async () => {
    const trimmed = dmText.trim();
    if (!trimmed) return;
    if (currentUser.isGuest) {
      setFeedback('برای ارسال پیام ابتدا وارد حساب کاربری شوید.');
      return;
    }
    if (isBot) {
      setDmStatus('sent');
      setDmText('');
      setFeedback('پیام به ربات تمرینی ارسال نمی‌شود.');
      return;
    }
    setDmStatus('sending');
    setFeedback(null);
    try {
      await sendDirectMessage(player.handle, trimmed);
      setDmStatus('sent');
      setDmText('');
      setFeedback('پیام مستقیم ارسال شد.');
    } catch (err) {
      setDmStatus('error');
      setFeedback(err instanceof Error ? err.message : 'ارسال پیام ناموفق بود.');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.profileCardWrap}>
          <ImageBackground
            source={{ uri: uiAsset('/ui-p/pf-bg.jpg'), cache: 'force-cache' }}
            style={styles.profileBg}
            imageStyle={{ borderRadius: 22 }}
            resizeMode="cover"
          >
            <View style={styles.profileHeader}>
              <Text style={styles.modalTitle}>پروفایل بازیکن</Text>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.8}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.profileHero}>
              <View style={styles.avatarRingWrap}>
                <Image
                  source={{
                    uri: getAbsoluteAssetUri(player.avatarUrl || '/assets/av-1.jpg'),
                    cache: 'force-cache',
                  }}
                  style={styles.avatarImg}
                  resizeMode="cover"
                />
                <View style={styles.levelBadge}>
                  {player.isVip && <Text style={styles.vipMini}>VIP </Text>}
                  <Text style={styles.levelMini}>Lv.{toFa(player.level || 1)}</Text>
                </View>
              </View>

              <Text style={styles.profileName}>{player.displayName}</Text>
              <Text style={styles.profileHandle}>{player.handle}</Text>

              <View style={styles.privacyPill}>
                <Text style={styles.privacyText}>
                  🔒 اطلاعات هویتی طبق تنظیمات حریم خصوصی پنهان است
                </Text>
              </View>

              {player.bio ? <Text style={styles.profileBio}>{player.bio}</Text> : null}
            </View>

            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{toFa(games)}</Text>
                <Text style={styles.statLbl}>بازی‌ها</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{toFa(wins)}</Text>
                <Text style={styles.statLbl}>بردها</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{toFa(winRate)}٪</Text>
                <Text style={styles.statLbl}>نرخ برد</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{toFa(player.shelemCount ?? 0)}</Text>
                <Text style={styles.statLbl}>شلم</Text>
              </View>
            </View>

            {!isSelf && (
              <View style={styles.profileActions}>
                <TouchableOpacity
                  onPress={() => void handleAddFriend()}
                  disabled={friendStatus === 'sending' || friendStatus === 'sent'}
                  style={[styles.goldBtn, friendStatus === 'sent' && styles.doneBtn]}
                  activeOpacity={0.85}
                >
                  {friendStatus === 'sending' ? (
                    <ActivityIndicator size="small" color="#1a1204" />
                  ) : (
                    <Text style={styles.goldBtnText}>
                      {friendStatus === 'sent' ? '✓ درخواست دوستی ثبت شد' : '+ افزودن به دوستان'}
                    </Text>
                  )}
                </TouchableOpacity>

                <View style={styles.dmRow}>
                  <TextInput
                    value={dmText}
                    onChangeText={setDmText}
                    placeholder="ارسال پیام مستقیم..."
                    placeholderTextColor="rgba(217,199,155,0.55)"
                    style={styles.dmInput}
                    maxLength={240}
                    textAlign="right"
                    onSubmitEditing={() => void handleSendDm()}
                  />
                  <TouchableOpacity
                    onPress={() => void handleSendDm()}
                    disabled={dmStatus === 'sending' || !dmText.trim()}
                    style={styles.dmSendBtn}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.dmSendText}>{dmStatus === 'sending' ? '...' : 'ارسال'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {feedback && <Text style={styles.feedbackText}>{feedback}</Text>}
          </ImageBackground>
        </View>
      </View>
    </Modal>
  );
}

/* =====================================================================
 * 2. MATCH REPLAY MODAL (Step-by-step Trick Replay)
 * ===================================================================== */
export function MatchReplayModal({
  visible,
  replay,
  tableTheme = 'emerald',
  onClose,
  onReportCheat,
}: {
  visible: boolean;
  replay: ReplayModalPayload | null;
  tableTheme?: TableThemeId;
  onClose: () => void;
  onReportCheat?: (tableLabel: string) => void;
}) {
  const [trickIndex, setTrickIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);

  const moves = replay?.moves ?? [];
  const totalTricks = moves.length;

  useEffect(() => {
    if (visible) {
      setTrickIndex(0);
      setPlaying(false);
      setSpeed(1);
    }
  }, [visible, replay]);

  useEffect(() => {
    if (!visible || !playing || totalTricks <= 1) return;
    const ms = Math.max(450, Math.round(1600 / speed));
    const timer = setInterval(() => {
      setTrickIndex((prev) => {
        if (prev >= totalTricks - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => clearInterval(timer);
  }, [visible, playing, speed, totalTricks]);

  const currentMove = useMemo(
    () => (totalTricks > 0 ? moves[Math.min(trickIndex, totalTricks - 1)] : null),
    [moves, trickIndex, totalTricks]
  );

  if (!visible || !replay) return null;

  const themeObj =
    TABLE_THEME_OPTIONS.find((t) => t.id === tableTheme) || TABLE_THEME_OPTIONS[0];
  const feltUri = uiAsset('/ui-t/t-ground.jpg');

  const seatCard = (seat: number): { card: Card; playerName: string } | undefined => {
    const found = currentMove?.cards.find((c) => c.seat === seat);
    return found ? { card: found.card, playerName: found.playerName } : undefined;
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.replayCard}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                بازپخش: {replay.title}
              </Text>
              <Text style={styles.replayMeta}>
                تعهد: {toFa(replay.contractBid)}{' '}
                {replay.trumpSuit
                  ? `• حکم: ${SUIT_SYMBOLS[replay.trumpSuit]} ${SUIT_NAMES_FA[replay.trumpSuit]}`
                  : '• بدون حکم'}
              </Text>
            </View>

            <View style={styles.headerBtnRow}>
              {onReportCheat && (
                <TouchableOpacity
                  onPress={() => onReportCheat(replay.title)}
                  style={styles.flagBtn}
                  activeOpacity={0.8}
                >
                  <Text style={styles.flagBtnText}>گزارش</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.8}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>

          {totalTricks === 0 ? (
            <View style={styles.emptyReplay}>
              <Text style={styles.emptyReplayText}>هنوز دستی برای بازپخش ثبت نشده است.</Text>
            </View>
          ) : (
            <>
              <ImageBackground
                source={{ uri: feltUri, cache: 'force-cache' }}
                style={styles.replayFelt}
                imageStyle={{ borderRadius: 16 }}
                resizeMode="cover"
              >
                <View
                  style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: themeObj.overlay }}
                  pointerEvents="none"
                />
                <View style={styles.replayTrickBadge}>
                  <Text style={styles.replayTrickBadgeText}>
                    دست {toFa(currentMove?.trickNumber ?? trickIndex + 1)} از {toFa(totalTricks)}
                  </Text>
                </View>

                <View style={styles.replayDiamond}>
                  {/* Top Seat (2) */}
                  <View style={[styles.replaySlot, styles.replaySlotTop]}>
                    {seatCard(2) ? (
                      <>
                        <CardView card={seatCard(2)!.card} width={52} height={74} />
                        <Text style={styles.replaySeatLbl} numberOfLines={1}>
                          {seatCard(2)!.playerName}
                        </Text>
                      </>
                    ) : null}
                  </View>

                  {/* Left Seat (1) */}
                  <View style={[styles.replaySlot, styles.replaySlotLeft]}>
                    {seatCard(1) ? (
                      <>
                        <CardView card={seatCard(1)!.card} width={52} height={74} />
                        <Text style={styles.replaySeatLbl} numberOfLines={1}>
                          {seatCard(1)!.playerName}
                        </Text>
                      </>
                    ) : null}
                  </View>

                  {/* Right Seat (3) */}
                  <View style={[styles.replaySlot, styles.replaySlotRight]}>
                    {seatCard(3) ? (
                      <>
                        <CardView card={seatCard(3)!.card} width={52} height={74} />
                        <Text style={styles.replaySeatLbl} numberOfLines={1}>
                          {seatCard(3)!.playerName}
                        </Text>
                      </>
                    ) : null}
                  </View>

                  {/* Bottom Seat (0) */}
                  <View style={[styles.replaySlot, styles.replaySlotBottom]}>
                    {seatCard(0) ? (
                      <>
                        <CardView card={seatCard(0)!.card} width={52} height={74} />
                        <Text style={styles.replaySeatLbl} numberOfLines={1}>
                          {seatCard(0)!.playerName}
                        </Text>
                      </>
                    ) : null}
                  </View>
                </View>

                {currentMove && (
                  <View style={styles.replayWinnerBar}>
                    <Text style={styles.replayWinnerText}>
                      برنده: {currentMove.winnerName} (+{toFa(currentMove.pointsEarned)} امتیاز)
                    </Text>
                  </View>
                )}
              </ImageBackground>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.replayChips}
              >
                {moves.map((m, idx) => (
                  <TouchableOpacity
                    key={`trick-${m.trickNumber}-${idx}`}
                    onPress={() => {
                      setPlaying(false);
                      setTrickIndex(idx);
                    }}
                    style={[styles.trickChip, idx === trickIndex && styles.trickChipActive]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.trickChipText,
                        idx === trickIndex && styles.trickChipTextActive,
                      ]}
                    >
                      دست {toFa(m.trickNumber)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.replayControls}>
                <TouchableOpacity
                  onPress={() => {
                    setPlaying(false);
                    setTrickIndex(0);
                  }}
                  disabled={trickIndex === 0}
                  style={[styles.ctrlBtn, trickIndex === 0 && styles.ctrlDisabled]}
                >
                  <Text style={styles.ctrlBtnText}>⏮</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setPlaying(false);
                    setTrickIndex((p) => Math.max(0, p - 1));
                  }}
                  disabled={trickIndex === 0}
                  style={[styles.ctrlBtn, trickIndex === 0 && styles.ctrlDisabled]}
                >
                  <Text style={styles.ctrlBtnText}>◀</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    if (trickIndex >= totalTricks - 1 && !playing) {
                      setTrickIndex(0);
                    }
                    setPlaying((p) => !p);
                  }}
                  style={styles.playPauseBtn}
                >
                  <Text style={styles.playPauseText}>{playing ? '⏸ توقف' : '▶ پخش'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setPlaying(false);
                    setTrickIndex((p) => Math.min(totalTricks - 1, p + 1));
                  }}
                  disabled={trickIndex >= totalTricks - 1}
                  style={[styles.ctrlBtn, trickIndex >= totalTricks - 1 && styles.ctrlDisabled]}
                >
                  <Text style={styles.ctrlBtnText}>▶</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setPlaying(false);
                    setTrickIndex(totalTricks - 1);
                  }}
                  disabled={trickIndex >= totalTricks - 1}
                  style={[styles.ctrlBtn, trickIndex >= totalTricks - 1 && styles.ctrlDisabled]}
                >
                  <Text style={styles.ctrlBtnText}>⏭</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
                  style={styles.speedBtn}
                >
                  <Text style={styles.speedBtnText}>{toFa(speed)}x</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/* =====================================================================
 * 3. CHEAT REPORT MODAL (Posts to real /api/cheat-reports)
 * ===================================================================== */
const SUSPECT_OPTIONS = ['حریف سمت راست', 'حریف سمت چپ', 'یار روبه‌رو', 'سایر بازیکنان میز'];
const QUICK_REASONS = [
  'تبانی و علامت‌دادن بین دو بازیکن',
  'تاخیر غیرطبیعی و مشکوک در نوبت‌ها',
  'بازی غیرعادی و واگذاری عمدی امتیاز',
];

export function CheatReportModal({
  visible,
  tableLabel,
  user,
  onClose,
}: {
  visible: boolean;
  tableLabel: string;
  user: UserAccount;
  onClose: () => void;
}) {
  const [suspect, setSuspect] = useState(SUSPECT_OPTIONS[0]);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ id: string; policy: string } | null>(null);

  useEffect(() => {
    if (visible) {
      setSuspect(SUSPECT_OPTIONS[0]);
      setReason('');
      setErrorMsg(null);
      setSuccessInfo(null);
    }
  }, [visible]);

  if (!visible) return null;

  const auditId = `AUD-${Math.abs(tableLabel.length * 137 + 4209)}`;

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (reason.trim().length < 6) {
      setErrorMsg('لطفاً توضیح تخلف یا نشانه تبانی را حداقل در ۶ نویسه بنویسید.');
      return;
    }
    if (user.isGuest) {
      setSuccessInfo({
        id: `LOCAL-${auditId}`,
        policy: 'گزارش شما در حالت مهمان به صورت محلی ثبت شد. برای پیگیری رسمی لطفاً وارد حساب کاربری شوید.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitCheatReport({
        matchId: `match_${Date.now()}`,
        videoAuditId: auditId,
        tableName: tableLabel || 'میز شلم',
        suspectName: suspect,
        reason: reason.trim(),
        antiCheatMatch: false,
      });
      setSuccessInfo({ id: res.report.id, policy: res.report.penaltyPolicy });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'ثبت گزارش روی سرور ناموفق بود. لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheetCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>🚩 گزارش تبانی یا تقلب</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.8}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.auditBox}>
            <Text style={styles.auditText}>
              شناسه میز و ممیزی: <Text style={styles.auditCode}>{auditId}</Text>
            </Text>
            <Text style={styles.auditPolicy}>
              لاگ کارت‌ها و گزارش تبانی توسط پشتیبانی بررسی می‌شود و در صورت احراز تخلف، متخلف مسدود خواهد شد.
            </Text>
          </View>

          {successInfo ? (
            <View style={styles.successBox}>
              <Text style={styles.successTitle}>✓ گزارش با شماره {successInfo.id} ثبت شد</Text>
              <Text style={styles.successPolicy}>{successInfo.policy}</Text>
              <TouchableOpacity onPress={onClose} style={styles.goldBtn} activeOpacity={0.85}>
                <Text style={styles.goldBtnText}>بستن</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <Text style={styles.fieldLabel}>بازیکن مشکوک:</Text>
              <View style={styles.chipWrap}>
                {SUSPECT_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt}
                    onPress={() => setSuspect(opt)}
                    style={[styles.selectChip, suspect === opt && styles.selectChipActive]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.selectChipText,
                        suspect === opt && styles.selectChipTextActive,
                      ]}
                    >
                      {opt}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>دلایل سریع:</Text>
              <View style={styles.chipWrap}>
                {QUICK_REASONS.map((qr) => (
                  <TouchableOpacity
                    key={qr}
                    onPress={() => setReason(qr)}
                    style={styles.quickChip}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.quickChipText}>{qr}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>شرح تخلف:</Text>
              <TextInput
                value={reason}
                onChangeText={setReason}
                placeholder="توضیح کوتاه درباره حرکت یا تبانی مشکوک..."
                placeholderTextColor="rgba(217,199,155,0.5)"
                multiline
                maxLength={400}
                textAlign="right"
                style={styles.reasonInput}
              />

              {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

              <TouchableOpacity
                onPress={() => void handleSubmit()}
                disabled={submitting}
                style={styles.dangerBtn}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.dangerBtnText}>ارسال گزارش تخلف</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

/* =====================================================================
 * 4. HONOR DETAIL MODAL (Medal Progress Details)
 * ===================================================================== */
export function HonorDetailModal({
  honor,
  onClose,
}: {
  honor: HonorDetailPayload | null;
  onClose: () => void;
}) {
  if (!honor) return null;
  const pct = Math.min(
    100,
    Math.round((Math.min(honor.target, honor.currentValue) / Math.max(1, honor.target)) * 100)
  );

  return (
    <Modal visible={Boolean(honor)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheetCard, { maxWidth: 320, alignItems: 'center' }]}>
          <View style={[styles.modalHeader, { width: '100%' }]}>
            <Text style={styles.modalTitle}>🏅 جزئیات افتخار</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.8}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <Image
            source={{ uri: uiAsset(honor.img), cache: 'force-cache' }}
            style={[styles.honorMedalImg, !honor.earned && { opacity: 0.45 }]}
            resizeMode="contain"
          />

          <Text style={styles.honorTitle}>{honor.title}</Text>
          <View style={[styles.statusBadge, honor.earned ? styles.earnedBadge : styles.lockedBadge]}>
            <Text style={[styles.statusBadgeText, honor.earned ? { color: '#6ee7b7' } : { color: '#d9c79b' }]}>
              {honor.earned ? '✓ دریافت شده' : '🔒 هنوز قفل است'}
            </Text>
          </View>

          <Text style={styles.honorDesc}>{honor.description}</Text>

          <View style={styles.progressBox}>
            <View style={styles.progressHead}>
              <Text style={styles.progressLabel}>{honor.unitLabel}</Text>
              <Text style={styles.progressVal}>
                {toFa(Math.min(honor.target, honor.currentValue))}/{toFa(honor.target)}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${pct}%` }]} />
            </View>
          </View>

          {honor.rewardCoins && honor.rewardCoins > 0 ? (
            <View style={styles.rewardBox}>
              <Text style={styles.rewardBoxText}>
                🎁 پاداش ویژه: {formatCoins(honor.rewardCoins)} سکه
              </Text>
            </View>
          ) : null}

          <TouchableOpacity onPress={onClose} style={[styles.goldBtn, { width: '100%' }]}>
            <Text style={styles.goldBtnText}>متوجه شدم</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/* =====================================================================
 * 5. COIN FLY OVERLAY (Lightweight RN Animated Coin Burst)
 * ===================================================================== */
export function CoinFlyOverlay({ triggerKey }: { triggerKey: number }) {
  const anims = useRef(
    Array.from({ length: 8 }, () => new Animated.Value(0))
  ).current;
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!triggerKey) return;
    setActive(true);
    anims.forEach((a) => a.setValue(0));
    const seq = Animated.parallel(
      anims.map((a, i) =>
        Animated.timing(a, {
          toValue: 1,
          duration: 750 + i * 45,
          delay: i * 45,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        })
      )
    );
    seq.start(() => setActive(false));
  }, [triggerKey, anims]);

  if (!active) return null;

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} pointerEvents="none">
      {anims.map((a, idx) => {
        const angle = (idx / anims.length) * Math.PI * 2;
        const dx = Math.cos(angle) * (55 + (idx % 3) * 28);
        const dy = Math.sin(angle) * (45 + (idx % 2) * 35) - 65;
        const translateX = a.interpolate({ inputRange: [0, 1], outputRange: [0, dx] });
        const translateY = a.interpolate({ inputRange: [0, 1], outputRange: [0, dy] });
        const opacity = a.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] });
        return (
          <Animated.View
            key={`coin-${idx}`}
            style={[
              styles.coinBurst,
              {
                opacity,
                transform: [{ translateX }, { translateY }],
              },
            ]}
          >
            <Image
              source={{ uri: uiAsset('/ui-s/s-chip-gold.png'), cache: 'force-cache' }}
              style={{ width: 22, height: 22 }}
              resizeMode="contain"
            />
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2,10,8,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212,175,55,0.28)',
    paddingBottom: 10,
    marginBottom: 12,
  },
  headerBtnRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    color: '#f5d87d',
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'right',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(4,24,18,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.38)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { color: '#f5d87d', fontSize: 14, fontWeight: '800' },
  flagBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(159,18,57,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(251,113,133,0.45)',
  },
  flagBtnText: { color: '#fda4af', fontSize: 11, fontWeight: '800' },

  // Profile Modal
  profileCardWrap: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.5)',
  },
  profileBg: { padding: 16 },
  profileHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  profileHero: { alignItems: 'center', gap: 6, marginBottom: 14 },
  avatarRingWrap: { position: 'relative', marginBottom: 4 },
  avatarImg: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 3,
    borderColor: '#f5d87d',
    backgroundColor: '#051c16',
  },
  levelBadge: {
    position: 'absolute',
    bottom: -4,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#09261f',
    borderWidth: 1,
    borderColor: '#f5d87d',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  vipMini: { color: '#fbbf24', fontSize: 9, fontWeight: '900' },
  levelMini: { color: '#ffe7b4', fontSize: 10, fontWeight: '800' },
  profileName: { color: '#ffe7b4', fontSize: 18, fontWeight: '900', textAlign: 'center' },
  profileHandle: { color: '#2dd4bf', fontSize: 12, fontWeight: '700' },
  privacyPill: {
    backgroundColor: 'rgba(0,0,0,0.38)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 2,
  },
  privacyText: { color: '#d9c79b', fontSize: 10, fontWeight: '600', textAlign: 'center' },
  profileBio: {
    color: 'rgba(245,238,220,0.88)',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 4,
  },
  statsRow: {
    flexDirection: 'row-reverse',
    gap: 8,
    marginBottom: 14,
  },
  statBox: {
    flex: 1,
    backgroundColor: 'rgba(4,24,18,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },
  statVal: { color: '#f5d87d', fontSize: 14, fontWeight: '900' },
  statLbl: { color: '#d9c79b', fontSize: 10, marginTop: 2 },
  profileActions: { gap: 10 },
  dmRow: { flexDirection: 'row-reverse', gap: 8, alignItems: 'center' },
  dmInput: {
    flex: 1,
    backgroundColor: 'rgba(4,24,18,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.32)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#fff',
    fontSize: 12,
  },
  dmSendBtn: {
    backgroundColor: '#0f766e',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#2dd4bf',
  },
  dmSendText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  feedbackText: {
    color: '#6ee7b7',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 10,
  },

  // Buttons
  goldBtn: {
    backgroundColor: '#e5b94c',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#fff3c4',
  },
  doneBtn: { backgroundColor: '#10b981', borderColor: '#a7f3d0' },
  goldBtnText: { color: '#1c1303', fontSize: 13, fontWeight: '900' },
  dangerBtn: {
    backgroundColor: '#be123c',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#fda4af',
  },
  dangerBtnText: { color: '#fff', fontSize: 13, fontWeight: '900' },

  // Replay Modal
  replayCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#08201a',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.48)',
  },
  replayMeta: { color: '#cfe8e0', fontSize: 11, textAlign: 'right', marginTop: 2 },
  emptyReplay: { paddingVertical: 40, alignItems: 'center' },
  emptyReplayText: { color: '#d9c79b', fontSize: 13, fontWeight: '700' },
  replayFelt: {
    height: 290,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.4)',
    position: 'relative',
    justifyContent: 'space-between',
    padding: 10,
  },
  replayTrickBadge: {
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: 'rgba(245,216,125,0.4)',
  },
  replayTrickBadgeText: { color: '#f5d87d', fontSize: 11, fontWeight: '800' },
  replayDiamond: { flex: 1, position: 'relative' },
  replaySlot: { position: 'absolute', alignItems: 'center', gap: 2 },
  replaySlotTop: { top: 4, alignSelf: 'center', left: 0, right: 0 },
  replaySlotBottom: { bottom: 4, alignSelf: 'center', left: 0, right: 0 },
  replaySlotLeft: { left: 18, top: '30%' },
  replaySlotRight: { right: 18, top: '30%' },
  replaySeatLbl: {
    color: '#ffe7b4',
    fontSize: 9,
    fontWeight: '800',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    maxWidth: 74,
  },
  replayWinnerBar: {
    alignSelf: 'center',
    backgroundColor: 'rgba(6,78,59,0.9)',
    borderWidth: 1,
    borderColor: '#34d399',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  replayWinnerText: { color: '#a7f3d0', fontSize: 11, fontWeight: '800' },
  replayChips: { flexDirection: 'row-reverse', gap: 6, paddingVertical: 10 },
  trickChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
  },
  trickChipActive: { backgroundColor: '#d4af37', borderColor: '#fff3c4' },
  trickChipText: { color: '#d9c79b', fontSize: 11, fontWeight: '700' },
  trickChipTextActive: { color: '#1b1202', fontWeight: '900' },
  replayControls: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  ctrlBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlDisabled: { opacity: 0.35 },
  ctrlBtnText: { color: '#f5d87d', fontSize: 13, fontWeight: '800' },
  playPauseBtn: {
    paddingHorizontal: 14,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#e5b94c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playPauseText: { color: '#1b1202', fontSize: 12, fontWeight: '900' },
  speedBtn: {
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#0d3127',
    borderWidth: 1,
    borderColor: '#2dd4bf',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedBtnText: { color: '#2dd4bf', fontSize: 12, fontWeight: '900' },

  // Cheat Report
  sheetCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#08221b',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.5)',
    gap: 10,
  },
  auditBox: {
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(45,212,191,0.32)',
    borderRadius: 12,
    padding: 10,
    gap: 4,
  },
  auditText: { color: '#cfe8e0', fontSize: 11, textAlign: 'right' },
  auditCode: { color: '#2dd4bf', fontWeight: '900' },
  auditPolicy: { color: '#fbbf24', fontSize: 10, lineHeight: 16, textAlign: 'right' },
  fieldLabel: { color: '#d9c79b', fontSize: 11, fontWeight: '700', textAlign: 'right' },
  chipWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  selectChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.3)',
  },
  selectChipActive: { backgroundColor: '#be123c', borderColor: '#fda4af' },
  selectChipText: { color: '#d9c79b', fontSize: 11, fontWeight: '700' },
  selectChipTextActive: { color: '#fff', fontWeight: '900' },
  quickChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(212,175,55,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
  },
  quickChipText: { color: '#ffe7b4', fontSize: 10 },
  reasonInput: {
    minHeight: 78,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.35)',
    borderRadius: 12,
    padding: 10,
    color: '#fff',
    fontSize: 12,
    textAlignVertical: 'top',
  },
  errorText: { color: '#fb7185', fontSize: 11, fontWeight: '700', textAlign: 'right' },
  successBox: {
    backgroundColor: 'rgba(6,78,59,0.75)',
    borderWidth: 1,
    borderColor: '#34d399',
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  successTitle: { color: '#ecfdf5', fontSize: 13, fontWeight: '900', textAlign: 'right' },
  successPolicy: { color: '#a7f3d0', fontSize: 11, lineHeight: 17, textAlign: 'right' },

  // Honor Detail
  honorMedalImg: { width: 84, height: 84, marginVertical: 4 },
  honorTitle: { color: '#ffe7b4', fontSize: 16, fontWeight: '900', textAlign: 'center' },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  earnedBadge: { backgroundColor: 'rgba(16,185,129,0.2)', borderColor: 'rgba(52,211,153,0.55)' },
  lockedBadge: { backgroundColor: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.18)' },
  statusBadgeText: { fontSize: 11, fontWeight: '800' },
  honorDesc: { color: 'rgba(245,238,220,0.9)', fontSize: 12, textAlign: 'center', lineHeight: 18 },
  progressBox: {
    width: '100%',
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  progressHead: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { color: '#d9c79b', fontSize: 11 },
  progressVal: { color: '#f5d87d', fontSize: 11, fontWeight: '900' },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.5)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: '#2dd4bf' },
  rewardBox: {
    width: '100%',
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.42)',
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },
  rewardBoxText: { color: '#ffe7b4', fontSize: 12, fontWeight: '800' },

  // Coin burst
  coinBurst: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    marginLeft: -11,
    marginTop: -11,
  },
});
