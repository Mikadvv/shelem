import {
  HonorDefinition,
  LeaguePeriod,
  SpinPrize,
  TableTier,
  UserProfile,
  VipSkin,
} from '../types/shelem';

/**
 * Unified Economy Scale:
 * 1,000 Coins = 1 USD / 1 USDT
 * 1 USDT = 300,000 Toman (default fallback; server endpoint /api/pricing/rate can supply live rates)
 */
export const COINS_PER_USDT = 1000;
export const DEFAULT_TOMAN_PER_USDT = 300000;
export const AD_REWARD_COINS = 15;
export const REFERRAL_INSTALL_COINS = 50;
export const REFERRAL_VERIFIED_REMAINING_COINS = 100;
export const REFERRAL_BONUS_COINS = REFERRAL_INSTALL_COINS + REFERRAL_VERIFIED_REMAINING_COINS;
export const REFERRAL_LOYAL_FRIEND_TARGET = 25;
export const REFERRAL_LOYAL_FRIEND_BONUS_COINS = 1000;

export const LEAGUE_PRIZES_USDT: Record<LeaguePeriod, number> = {
  weekly: 50,
  monthly: 100,
  seasonal: 200,
};

/**
 * XP required to complete `level`:
 * Level 0 = 100 XP (to reach Level 1); each next level requires +10% rounded down (floor).
 * e.g. L0=100, L1=110, L2=121, L3=133, L4=146...
 */
export function getXpRequiredForLevel(level: number): number {
  const safeLv = Math.max(0, Math.floor(level));
  let req = 100;
  for (let i = 0; i < safeLv; i++) {
    req = Math.floor(req * 1.1);
  }
  return req;
}

/** Official default table XP / League point rules (custom private/public tables grant 0 XP). */
export const DEFAULT_TABLE_XP_RULES: Record<string, { win: number; loss: number }> = {
  starter_joker: { loss: 1, win: 3 },
  classic_no_joker: { loss: 2, win: 6 },
  pro_joker: { loss: 3, win: 9 },
  shah_heavy: { loss: 4, win: 12 },
  vip_usdt: { loss: 5, win: 15 },
};

export function isDefaultTableId(tierId?: string | null): boolean {
  return Boolean(tierId && Object.prototype.hasOwnProperty.call(DEFAULT_TABLE_XP_RULES, tierId));
}

export const HONORS_CATALOG: HonorDefinition[] = [
  {
    id: 'loyal_friend',
    title: 'رفیق باوفا',
    medalImg: '/assets/ui-p/pf-medal-5.png',
    description:
      'با دعوت موفق ۲۵ دوست به بازی اهدا می‌شود. ۵۰ سکه هنگام نصب و ثبت‌نام پرداخت شده و با رسیدن دوست دعوت‌شده به سطح ۱، دعوت تایید و ۱۰۰ سکه باقی‌مانده واریز می‌شود.',
    target: 25,
    unitLabel: 'دوست تاییدشده',
    rewardCoins: 1000,
    metric: 'verifiedReferrals',
  },
  {
    id: 'wins_100',
    title: 'کهنه‌کار میز',
    medalImg: '/assets/ui-p/pf-medal-3.png',
    description: 'کسب ۱۰۰ برد در میزهای رسمی (لیگ). برد در میزهای خصوصی و عمومی ساخته‌شده توسط کاربران محاسبه نمی‌شود.',
    target: 100,
    unitLabel: 'برد رسمی',
    metric: 'defaultWins',
  },
  {
    id: 'wins_500',
    title: 'سردار شلم',
    medalImg: '/assets/ui-p/pf-medal-4.png',
    description: 'کسب ۵۰۰ برد در میزهای رسمی (لیگ) و اثبات مهارت پیوسته مقابل بازیکنان حرفه‌ای.',
    target: 500,
    unitLabel: 'برد رسمی',
    metric: 'defaultWins',
  },
  {
    id: 'wins_1000',
    title: 'افسانه جاودان',
    medalImg: '/assets/ui-p/pf-medal-1.png',
    description: 'کسب ۱,۰۰۰ برد در میزهای رسمی (لیگ)؛ نشان برتر اسطوره‌های باشگاه لایو شلم.',
    target: 1000,
    unitLabel: 'برد رسمی',
    metric: 'defaultWins',
  },
  {
    id: 'champ_weekly',
    title: 'فاتح هفته',
    medalImg: '/assets/ui-p/pf-medal-2.png',
    description: 'کسب رتبه اول در جدول امتیازات لیگ هفتگی (جایزه اصلی: ۵۰ تتر پس از ۱۰,۰۰۰ نصب بازی).',
    target: 1,
    unitLabel: 'قهرمانی هفتگی',
    metric: 'champWeekly',
  },
  {
    id: 'champ_monthly',
    title: 'ستاره ماه',
    medalImg: '/assets/ui-p/pf-medal-3.png',
    description: 'کسب رتبه اول در جدول امتیازات لیگ ماهانه (جایزه اصلی: ۱۰۰ تتر پس از ۱۰,۰۰۰ نصب بازی).',
    target: 1,
    unitLabel: 'قهرمانی ماهانه',
    metric: 'champMonthly',
  },
  {
    id: 'champ_seasonal',
    title: 'شاه فصل',
    medalImg: '/assets/ui-p/pf-medal-1.png',
    description: 'کسب رتبه اول در جدول امتیازات لیگ فصلی (جایزه اصلی: ۲۰۰ تتر پس از ۱۰,۰۰۰ نصب بازی).',
    target: 1,
    unitLabel: 'قهرمانی فصلی',
    metric: 'champSeasonal',
  },
];

export function getDailyRewardForDay(day: number): number {
  if (day <= 5) return 5;
  if (day <= 10) return 15;
  if (day <= 14) return 50;
  return 100;
}

export function getTableTargetScore(tierId: string, jokerMode: boolean): number {
  switch (tierId) {
    case 'starter_joker':
      return jokerMode ? 400 : 300;
    case 'classic_no_joker':
      return jokerMode ? 650 : 500;
    case 'pro_joker':
      return jokerMode ? 900 : 700;
    case 'shah_heavy':
      return jokerMode ? 1100 : 900;
    case 'vip_usdt':
      return jokerMode ? 1200 : 1000;
    default:
      return jokerMode ? 700 : 500;
  }
}

export const DAILY_STREAK_TABLE = Array.from({ length: 15 }, (_, idx) => {
  const day = idx + 1;
  return {
    day,
    coins: getDailyRewardForDay(day),
    tier: day <= 5 ? 'bronze' : day <= 10 ? 'silver' : day <= 14 ? 'gold' : 'royal',
  } as const;
});

export function createEmptyUserProfile(): UserProfile {
  return {
    id: '',
    displayName: 'بازیکن جدید',
    fullName: '',
    handle: '',
    email: '',
    isGuest: true,
    isVip: false,
    level: 0,
    xp: 0,
    xpNext: getXpRequiredForLevel(0),
    coins: 0,
    usdt: 0,
    referralCode: '',
    referralCount: 0,
    referralEarnings: 0,
    phone: '',
    phoneVerified: false,
    countryCode: 'IR',
    conductScore: 100,
    friendsCount: 0,
    gamesPlayed: 0,
    wins: 0,
    shelemCount: 0,
    leagueRank: 0,
    bio: '',
    activeSkin: 'none',
    ownedSkins: ['none'],
    allowFriendSpectate: true,
    privacyHidePhone: true,
    privacyHideEmail: true,
    privacyHideFullName: true,
    dailyStreakDay: 1,
    dailyClaimedDays: [],
    lastDailyClaimDate: null,
    lastPlayedDate: null,
    defaultWins: 0,
    defaultLosses: 0,
    leaguePointsWeekly: 0,
    leaguePointsMonthly: 0,
    leaguePointsSeasonal: 0,
    verifiedReferrals: 0,
    pendingReferrals: 0,
    unlockedHonors: [],
    claimedHonorRewards: [],
  };
}

export const TABLE_TIERS: TableTier[] = [
  {
    id: 'starter_joker',
    title: 'میز مبتدی - دشت اول',
    subtitle: '۴ نفره · با جوکر',
    currency: 'COINS',
    entryFee: 5,
    prizePool: 18,
    jokerMode: true,
    requiresCameraMic: false,
    targetScore: 400,
    playersOnline: 0,
    maxPlayers: 4,
    theme: 'emerald',
  },
  {
    id: 'classic_no_joker',
    title: 'میز برنز - کلوپ دوستان',
    subtitle: '۴ نفره · با جوکر',
    currency: 'COINS',
    entryFee: 15,
    prizePool: 54,
    jokerMode: true,
    requiresCameraMic: false,
    targetScore: 650,
    playersOnline: 0,
    maxPlayers: 4,
    theme: 'bronze',
  },
  {
    id: 'pro_joker',
    title: 'میز نقره‌ای - حرفه‌ای',
    subtitle: '۴ نفره · با جوکر · ضدتقلب',
    currency: 'COINS',
    entryFee: 50,
    prizePool: 180,
    jokerMode: true,
    requiresCameraMic: true,
    targetScore: 900,
    playersOnline: 0,
    maxPlayers: 4,
    featured: true,
    theme: 'emerald',
  },
  {
    id: 'shah_heavy',
    title: 'میز طلایی - لایو شلم',
    subtitle: '۴ نفره · با جوکر · دوربین اجباری',
    currency: 'COINS',
    entryFee: 100,
    prizePool: 360,
    jokerMode: true,
    requiresCameraMic: true,
    targetScore: 1100,
    playersOnline: 0,
    maxPlayers: 4,
    theme: 'gold',
  },
  {
    id: 'vip_usdt',
    title: 'میز VIP تتر (USDT)',
    subtitle: '۴ نفره · کارمزد ۱۰٪ (۱٪ VIP) · دوربین اجباری',
    currency: 'USDT',
    entryFee: 1,
    prizePool: 3.6,
    jokerMode: true,
    requiresCameraMic: true,
    targetScore: 1200,
    playersOnline: 0,
    maxPlayers: 4,
    theme: 'teal',
  },
];

export const VIP_SKINS: VipSkin[] = [
  {
    id: 'none',
    name: 'بدون عینک (تصویر خام)',
    description: 'نمایش تصویر عادی دوربین بدون فیلتر روی چهره',
    priceCoins: 0,
    vipOnly: false,
  },
  {
    id: 'gold_shades',
    name: 'عینک آفتابی رویال خلبانی',
    description: 'عینک طلایی خلبانی با حرکت نور روی شیشه و فریم سه‌بعدی',
    priceCoins: 0,
    vipOnly: false,
  },
  {
    id: 'thug_glasses',
    name: 'عینک پیکسلی باس (Thug Life)',
    description: 'عینک مشکی پیکسلی معروف و رفلکس سفید هماهنگ با حرکت سر',
    priceCoins: 0,
    vipOnly: false,
  },
  {
    id: 'heart_glasses',
    name: 'عینک قلبی شیشه‌ای صورتی',
    description: 'عینک قلبی فریم طلایی با شیشه شفاف صورتی و درخشش نور',
    priceCoins: 0,
    vipOnly: false,
  },
  {
    id: 'cyber_visor',
    name: 'عینک نئونی سایبرپانک',
    description: 'ویزور دیجیتال با خط اسکن لیزری متحرک روی چشم‌ها',
    priceCoins: 1500,
    vipOnly: true,
  },
];

export const SPIN_PRIZES: SpinPrize[] = [
  { id: 'p1', label: '۵ سکه', type: 'COINS', value: 5, color: '#0f766e' },
  { id: 'p2', label: 'اسکین ۷ روزه', type: 'SKIN_7D', value: 7, color: '#6d28d9' },
  { id: 'p3', label: '۱۰ سکه', type: 'COINS', value: 10, color: '#1e3a8a' },
  { id: 'p4', label: '۳ روز VIP', type: 'VIP_3D', value: 3, color: '#b45309' },
  { id: 'p5', label: '۲۰ سکه', type: 'COINS', value: 20, color: '#334155' },
  { id: 'p6', label: '۱ تتر', type: 'USDT', value: 1, color: '#047857' },
  { id: 'p7', label: '۳۰ سکه', type: 'COINS', value: 30, color: '#991b1b' },
  { id: 'p8', label: '۵۰ سکه', type: 'COINS', value: 50, color: '#a16207' },
];
