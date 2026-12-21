import type { AppLanguage } from '../types/shelem';

export interface AppStrings {
  common: {
    appName: string;
    cancel: string;
    close: string;
    confirm: string;
    save: string;
    saved: string;
    back: string;
    retry: string;
    send: string;
    loading: string;
    yes: string;
    no: string;
    coin: string;
    usdt: string;
    level: string;
    ready: string;
    notReady: string;
    players: string;
    online: string;
    offline: string;
    vip: string;
    guest: string;
    login: string;
    logout: string;
    loginWithAccount: string;
    search: string;
    empty: string;
    error: string;
    you: string;
    partner: string;
    opponent: string;
    copy: string;
    copied: string;
    rules: string;
  };
  nav: {
    mainAria: string;
    leagues: string;
    market: string;
    home: string;
    friends: string;
    rewards: string;
    wallet: string;
    settings: string;
    menu: string;
    notifications: string;
    profile: string;
    coinBalanceAria: string;
    usdtBalanceAria: string;
  };
  login: {
    title: string;
    subtitle: string;
    displayNameLabel: string;
    displayNamePlaceholder: string;
    handleLabel: string;
    handlePlaceholder: string;
    enterBtn: string;
    guestBtn: string;
    googleBtn: string;
    handleHint: string;
  };
  home: {
    playNow: string;
    practice: string;
    tables: string;
    joinPrivate: string;
    dailyReward: string;
    dailyClaimed: string;
    luckyWheel: string;
    referral: string;
    leagueTitle: string;
    weekly: string;
    monthly: string;
    seasonal: string;
    lastMatch: string;
    win: string;
    loss: string;
    noMatches: string;
    weeklyLeagueTitle: string;
    monthlyLeagueTitle: string;
    seasonalLeagueTitle: string;
    prize50: string;
    prize100: string;
    prize200: string;
    clubMembersOnly: string;
    online4Title: string;
    online4Sub: string;
    champLeagueTitle: string;
    champLeagueSub: string;
    privateFriendsTitle: string;
    privateFriendsSub: string;
    freePracticeTitle: string;
    freePracticeSub: string;
    dayGiftLabel: string;
    marketTitle: string;
    marketSub: string;
    inviteTop: string;
    inviteSub: string;
    friendsTop: string;
    friendsSub: string;
    privateModalTitle: string;
    privateCodeLabel: string;
    enterWithCodeBtn: string;
    createNewTableBtn: string;
    codeMinErr: string;
  };
  tables: {
    title: string;
    jokerOnly: string;
    classic: string;
    createTable: string;
    joinByCode: string;
    practiceBtn: string;
    entryFee: string;
    prizePool: string;
    targetScore: string;
    playersOnlineLabel: string;
    mediaRequired: string;
    mediaOptional: string;
    mediaOff: string;
    publicTable: string;
    privateTable: string;
    antiCheat: string;
    emptyRoomNote: string;
    seatNow: string;
    rulesBtn: string;
    zeroFee: string;
    vipFeeBadge: string;
    officialTablesTab: string;
    playingNowCount: string;
    pointsUnit: string;
    rowBadges: [string, string, string, string, string];
    publicTablesTitle: string;
    activeTablesCount: string;
    hostLabel: string;
    createCustomTitle: string;
    tableNameLabel: string;
    gameTypeLabel: string;
    jokerOption: string;
    classicOption: string;
    targetScoreLabel: string;
    camMicLabel: string;
    currencyModeLabel: string;
    createAndGetCode: string;
    creatingLabel: string;
    enterInviteCodePrompt: string;
    passwordOptionalPlaceholder: string;
    enterCreatedTable: string;
  };
  matchmaking: {
    waitingTitle: string;
    readyBtn: string;
    readyCancelBtn: string;
    inviteBtn: string;
    kickBtn: string;
    leaveBtn: string;
    seatEmpty: string;
    waitingSeat: string;
    hostTag: string;
    cameraOn: string;
    cameraOff: string;
    micOn: string;
    micOff: string;
    inviteModalTitle: string;
    tabFriends: string;
    onlineFriends: string;
    recentlyOnline: string;
    publicOneInviteNote: string;
    publicInviteLimitReached: string;
    privateHostOnlyNote: string;
    tabContacts: string;
    tabLookup: string;
    searchPlaceholder: string;
    sendInvite: string;
    invited: string;
    waitingForOthers: string;
    chatPlaceholder: string;
    noResults: string;
  };
  game: {
    teamUs: string;
    teamOpp: string;
    trump: string;
    bid: string;
    pass: string;
    shelem: string;
    confirmBid: string;
    discardPrompt: string;
    waitingDiscard: string;
    pickTrumpOptional: string;
    startGame: string;
    tricksUnit: string;
    roundLabel: string;
    targetLabel: string;
    contractLabel: string;
    totalLabel: string;
    trickProgress: string;
    leadFirstCard: string;
    waitingForTurn: string;
    waitingForBid: string;
    yourTurn: string;
    dealerTag: string;
    rulerLabel: string;
    handOverTitle: string;
    matchWinTitle: string;
    matchLossTitle: string;
    bidMade: string;
    bidFailed: string;
    nextHandBtn: string;
    waitingNextHand: string;
    backToLobby: string;
    reportCheat: string;
    exitTable: string;
    chatPlaceholder: string;
    settingsTitle: string;
    quickEmotes: string;
    connectingTitle: string;
    connectingDesc: string;
    connectErrorTitle: string;
    mustFollowSuit: string;
    selectExactCards: string;
    mediaPermissionDenied: string;
    noMediaSupport: string;
    liveTableBadge: string;
  };
  rewards: {
    title: string;
    subtitle: string;
    dailyTitle: string;
    dailyClaimed: string;
    wheelTitle: string;
    referralTitle: string;
    referralRule: string;
    instantCoins: string;
    pendingReferrals: string;
    verifiedReferrals: string;
    watchAdTitle: string;
    goToMarket: string;
  };
  market: {
    title: string;
    cardBacks: string;
    glasses: string;
    coinPacks: string;
    watchAd: string;
    buy: string;
    equip: string;
    equipped: string;
    vipOnly: string;
    fiatBuy: string;
  };
  leagues: {
    title: string;
    weekly: string;
    monthly: string;
    seasonal: string;
    rank: string;
    points: string;
    prizePool: string;
    claimReward: string;
    claimed: string;
  };
  friends: {
    title: string;
    tabFriends: string;
    tabContacts: string;
    tabRequests: string;
    addByHandle: string;
    searchPlaceholder: string;
    chatPlaceholder: string;
    inviteToTable: string;
    noFriends: string;
    syncContacts: string;
  };
  profile: {
    title: string;
    editProfile: string;
    gamesPlayed: string;
    wins: string;
    winRate: string;
    shelems: string;
    honors: string;
    history: string;
    showMore: string;
    showingCount: string;
    verifyPhone: string;
    conductScore: string;
  };
  settings: {
    title: string;
    tableTheme: string;
    cardBack: string;
    cameraQuality: string;
    qualityStandard: string;
    qualityHd: string;
    language: string;
    langFa: string;
    langEn: string;
    handleLabel: string;
    handleHint: string;
    submitHandle: string;
    sound: string;
    privacyTitle: string;
    allowSpectate: string;
    invitePolicyTitle: string;
    inviteNotifyTitle: string;
    policyEveryone: string;
    policyContacts: string;
    policyFriends: string;
    policyNobody: string;
    notifyNever: string;
  };
  menu: {
    title: string;
    supportTitle: string;
    aboutTitle: string;
    privacyTitle: string;
    helpSection: string;
    quickAccessSection: string;
    rulesRow: string;
    rulesSub: string;
    supportRow: string;
    supportSub: string;
    privacyRow: string;
    privacySub: string;
    aboutRow: string;
    aboutSub: string;
    myProfile: string;
    walletRow: string;
    rewardsRow: string;
    leaguesRow: string;
    marketRow: string;
    friendsRow: string;
    settingsRow: string;
    signInOrRegister: string;
    versionLabel: string;
  };
  notifications: {
    title: string;
    empty: string;
    tableInviteTitle: string;
    acceptAndJoin: string;
    decline: string;
    markAllRead: string;
    tabAll: string;
    tabApp: string;
    tabMessages: string;
    tabRequests: string;
    accept: string;
    unreadFrom: string;
    friendReqFrom: string;
  };
  suits: {
    spades: string;
    hearts: string;
    diamonds: string;
    clubs: string;
  };
}

export const STRINGS: Record<AppLanguage, AppStrings> = {
  fa: {
    common: {
      appName: 'شاه شلم لایو',
      cancel: 'انصراف',
      close: 'بستن',
      confirm: 'تایید',
      save: 'ذخیره',
      saved: 'ذخیره شد',
      back: 'بازگشت',
      retry: 'تلاش مجدد',
      send: 'ارسال',
      loading: 'در حال بارگذاری...',
      yes: 'بله',
      no: 'خیر',
      coin: 'سکه',
      usdt: 'تتر',
      level: 'سطح',
      ready: 'آماده',
      notReady: 'آماده نیست',
      players: 'نفر',
      online: 'آنلاین',
      offline: 'آفلاین',
      vip: 'VIP',
      guest: 'مهمان',
      login: 'ورود',
      logout: 'خروج',
      loginWithAccount: 'ورود با اکانت',
      search: 'جستجو',
      empty: 'موردی یافت نشد',
      error: 'خطا',
      you: 'شما',
      partner: 'یار شما',
      opponent: 'حریف',
      copy: 'کپی',
      copied: 'کپی شد',
      rules: 'قوانین',
    },
    nav: {
      mainAria: 'ناوبری اصلی',
      leagues: 'لیگ‌ها',
      market: 'مارکت',
      home: 'خانه',
      friends: 'دوستان',
      rewards: 'صندوق جوایز',
      wallet: 'کیف پول',
      settings: 'تنظیمات',
      menu: 'منو',
      notifications: 'اعلان‌ها',
      profile: 'پروفایل بازیکن',
      coinBalanceAria: 'موجودی سکه',
      usdtBalanceAria: 'موجودی تتر',
    },
    login: {
      title: 'شاه شلم لایو',
      subtitle: 'میزهای زنده ۴ نفره با تصویر و صوت واقعی',
      displayNameLabel: 'نام نمایشی',
      displayNamePlaceholder: 'مثلاً علی رضایی',
      handleLabel: 'شناسه یکتا (Handle)',
      handlePlaceholder: '@ali_rezaei',
      enterBtn: 'ورود به باشگاه',
      guestBtn: 'ورود به عنوان مهمان',
      googleBtn: 'ورود با جیمیل',
      handleHint: 'حداقل ۵ و حداکثر ۲۴ نویسه انگلیسی، عدد یا زیرخط (_)',
    },
    home: {
      playNow: 'شروع بازی',
      practice: 'تمرین با ربات',
      tables: 'میزهای بازی',
      joinPrivate: 'ورود با کد دعوت',
      dailyReward: 'جایزه روزانه',
      dailyClaimed: 'دریافت شد',
      luckyWheel: 'گردونه شانس',
      referral: 'دعوت دوستان',
      leagueTitle: 'لیگ‌ها',
      weekly: 'هفتگی',
      monthly: 'ماهانه',
      seasonal: 'فصلی',
      lastMatch: 'آخرین بازی',
      win: 'برد',
      loss: 'باخت',
      noMatches: 'هنوز مسابقه‌ای ثبت نشده است.',
      weeklyLeagueTitle: 'لیگ هفتگی شاه شلم',
      monthlyLeagueTitle: 'لیگ ماهانه شاه شلم',
      seasonalLeagueTitle: 'لیگ فصلی شاه شلم',
      prize50: 'جایزه: ۵۰ تتر',
      prize100: 'جایزه: ۱۰۰ تتر',
      prize200: 'جایزه: ۲۰۰ تتر',
      clubMembersOnly: 'ویژه اعضای کلوپ',
      online4Title: 'بازی آنلاین ۴ نفره',
      online4Sub: 'شروع فوری سر میز سکه و تتر',
      champLeagueTitle: 'لیگ قهرمانان شلم',
      champLeagueSub: 'رتبه‌بندی هفتگی و جوایز تتر',
      privateFriendsTitle: 'میز خصوصی دوستان',
      privateFriendsSub: 'ساخت میز یا ورود با کد دعوت',
      freePracticeTitle: 'تمرین رایگان',
      freePracticeSub: 'آفلاین و آنلاین',
      dayGiftLabel: 'هدیه روز {day}',
      marketTitle: 'مارکت',
      marketSub: 'اسکین و کارت',
      inviteTop: 'دعوت',
      inviteSub: 'دوستان',
      friendsTop: 'دوستان',
      friendsSub: 'و چت',
      privateModalTitle: 'میز خصوصی با دوستان',
      privateCodeLabel: 'کد دعوت میز خصوصی',
      enterWithCodeBtn: 'ورود به میز با کد',
      createNewTableBtn: 'ساخت میز جدید',
      codeMinErr: 'کد میز باید حداقل ۴ نویسه باشد.',
    },
    tables: {
      title: 'انتخاب میز',
      jokerOnly: 'با جوکر',
      classic: 'کلاسیک',
      createTable: 'ساخت میز',
      joinByCode: 'کد دعوت',
      practiceBtn: 'تمرین رایگان',
      entryFee: 'ورودی',
      prizePool: 'جایزه',
      targetScore: 'هدف',
      playersOnlineLabel: 'نفر روی میز',
      mediaRequired: 'دوربین و صوت الزامی',
      mediaOptional: 'دوربین و صوت اختیاری',
      mediaOff: 'دوربین خاموش',
      publicTable: 'میز عمومی',
      privateTable: 'میز خصوصی',
      antiCheat: 'ضدتقلب',
      emptyRoomNote: 'بدون بات — فقط بازیکنان واقعی',
      seatNow: 'نشستن',
      rulesBtn: 'قوانین',
      zeroFee: 'کارمزد ۱۰٪',
      vipFeeBadge: '۱٪ کارمزد VIP',
      officialTablesTab: 'میزهای رسمی',
      playingNowCount: '{count} میز در حال بازی',
      pointsUnit: 'امتیاز',
      rowBadges: ['مبتدی', 'برنز', 'نقره‌ای', 'طلایی', 'VIP تتر'],
      publicTablesTitle: 'میزهای عمومی بازیکنان',
      activeTablesCount: '{count} میز فعال',
      hostLabel: 'میزبان',
      createCustomTitle: 'ساخت میز خصوصی سفارشی',
      tableNameLabel: 'نام میز',
      gameTypeLabel: 'نوع بازی',
      jokerOption: 'با جوکر (۲۰۰ امتیازی)',
      classicOption: 'بدون جوکر (۱۶۵ امتیازی)',
      targetScoreLabel: 'امتیاز شرط پیروزی',
      camMicLabel: 'دوربین و میکروفون میز',
      currencyModeLabel: 'نوع ورودی میز',
      createAndGetCode: 'ایجاد میز و دریافت کد ورود سرور',
      creatingLabel: 'در حال ثبت در سرور...',
      enterInviteCodePrompt: 'کد دعوت میز خصوصی دوستان را وارد کنید:',
      passwordOptionalPlaceholder: 'رمز عبور میز (اگر رمزدار است)',
      enterCreatedTable: 'ورود به میز ساخته‌شده',
    },
    matchmaking: {
      waitingTitle: 'اتاق انتظار واقعی',
      readyBtn: 'آماده بازی',
      readyCancelBtn: 'لغو آمادگی',
      inviteBtn: 'دعوت',
      kickBtn: 'اخراج',
      leaveBtn: 'خروج',
      seatEmpty: 'صندلی خالی',
      waitingSeat: 'در انتظار...',
      hostTag: 'میزبان',
      cameraOn: 'دوربین روشن',
      cameraOff: 'دوربین خاموش',
      micOn: 'میکروفون روشن',
      micOff: 'میکروفون خاموش',
      inviteModalTitle: 'دعوت به صندلی خالی',
      tabFriends: 'دوستان',
      onlineFriends: 'دوستان آنلاین و اخیر',
      recentlyOnline: 'اخیراً آنلاین',
      publicOneInviteNote: 'در میز عمومی هر بازیکن ۱ نفر را می‌تواند دعوت کند.',
      publicInviteLimitReached: 'در میز عمومی سهمیه ۱ دعوت شما استفاده شده است.',
      privateHostOnlyNote: 'در میز خصوصی فقط مالک میز می‌تواند بازیکنان را روی صندلی‌ها بنشاند.',
      tabContacts: 'مخاطبین گوشی',
      tabLookup: 'آیدی / شماره',
      searchPlaceholder: 'شناسه @handle یا شماره موبایل',
      sendInvite: 'ارسال دعوت',
      invited: 'دعوت شد',
      waitingForOthers: 'در انتظار آماده شدن سایر بازیکنان',
      chatPlaceholder: 'پیام در اتاق انتظار...',
      noResults: 'کاربری پیدا نشد',
    },
    game: {
      teamUs: 'تیم ما',
      teamOpp: 'تیم حریف',
      trump: 'حکم',
      bid: 'خوانش',
      pass: 'پاس',
      shelem: 'شلم',
      confirmBid: 'تایید',
      discardPrompt: 'حاکم شدید ({bid}) · {count} برگ برای زمین انتخاب کنید ({picked}/{count})',
      waitingDiscard: 'در انتظار انتخاب زمین توسط حاکم ({name})...',
      pickTrumpOptional: 'حکم (اختیاری):',
      startGame: 'ثبت زمین و شروع بازی',
      tricksUnit: 'دست',
      roundLabel: 'دور',
      targetLabel: 'شرط برد',
      contractLabel: 'تعهد',
      totalLabel: 'کل',
      trickProgress: 'دست {current} از ۱۲ · حکم {suit}',
      leadFirstCard: 'اولین برگ را انتخاب کنید تا حکم تعیین شود',
      waitingForTurn: 'در انتظار {name}...',
      waitingForBid: 'نوبت خوانش {name}...',
      yourTurn: 'نوبت شماست',
      dealerTag: 'پخش‌کننده',
      rulerLabel: 'حاکم',
      handOverTitle: 'پایان دور {round}',
      matchWinTitle: 'تبریک! برنده بازی شدید',
      matchLossTitle: 'پایان مسابقه',
      bidMade: 'پاس شد',
      bidFailed: 'سوخت',
      nextHandBtn: 'برو دست بعد ({count}/۴ آماده)',
      waitingNextHand: 'منتظر سایر بازیکنان ({count}/۴)',
      backToLobby: 'بازگشت به لابی',
      reportCheat: 'گزارش تخلف یا تبانی',
      exitTable: 'خروج از میز',
      chatPlaceholder: 'پیام به میز...',
      settingsTitle: 'تنظیمات میز آنلاین',
      quickEmotes: 'پیام سریع',
      connectingTitle: 'در حال راه‌اندازی میز آنلاین...',
      connectingDesc: 'برگ‌ها روی سرور پخش می‌شوند و تصویر و صدای بازیکنان متصل می‌شود.',
      connectErrorTitle: 'خطا در اتصال به میز واقعی',
      mustFollowSuit: 'باید از خال شروع‌کننده پیروی کنید.',
      selectExactCards: 'دقیقاً {count} برگ را برای رد کردن انتخاب کنید.',
      mediaPermissionDenied: 'دسترسی به دوربین یا میکروفون داده نشد',
      noMediaSupport: 'مرورگر به دوربین/میکروفون دسترسی ندارد',
      liveTableBadge: 'میز واقعی ۴ نفره · اتاق: {roomId} · دوربین و صوت زنده متصل ({count} نفر)',
    },
    rewards: {
      title: 'صندوق جوایز و هدایا',
      subtitle: 'جوایز روزانه، گردونه و دعوت دوستان',
      dailyTitle: 'جایزه روزانه',
      dailyClaimed: 'امروز دریافت شده',
      wheelTitle: 'گردونه شانس',
      referralTitle: 'دعوت از دوستان',
      referralRule: '۵۰ سکه فوری پس از ثبت‌نام + ۱۰۰ سکه پس از رسیدن به سطح ۱',
      instantCoins: '۵۰ سکه فوری',
      pendingReferrals: 'در انتظار سطح ۱',
      verifiedReferrals: 'تایید شده',
      watchAdTitle: 'تماشای ویدیو و دریافت سکه',
      goToMarket: 'رفتن به مارکت',
    },
    market: {
      title: 'مارکت رویال',
      cardBacks: 'پشت کارت',
      glasses: 'عینک‌های AR',
      coinPacks: 'بسته‌های سکه',
      watchAd: 'تماشای تبلیغ',
      buy: 'خرید',
      equip: 'استفاده',
      equipped: 'فعال',
      vipOnly: 'مخصوص VIP',
      fiatBuy: 'خرید ریالی',
    },
    leagues: {
      title: 'جدول لیگ‌ها',
      weekly: 'هفتگی',
      monthly: 'ماهانه',
      seasonal: 'فصلی',
      rank: 'رتبه',
      points: 'امتیاز',
      prizePool: 'جایزه لیگ',
      claimReward: 'دریافت جایزه',
      claimed: 'دریافت شده',
    },
    friends: {
      title: 'دوستان و پیام‌ها',
      tabFriends: 'دوستان',
      tabContacts: 'مخاطبین گوشی',
      tabRequests: 'درخواست‌ها',
      addByHandle: 'افزودن با آیدی',
      searchPlaceholder: 'جستجو با نام یا @handle',
      chatPlaceholder: 'پیام خود را بنویسید...',
      inviteToTable: 'دعوت به میز',
      noFriends: 'هنوز دوستی اضافه نکرده‌اید.',
      syncContacts: 'همگام‌سازی مخاطبین',
    },
    profile: {
      title: 'پروفایل بازیکن',
      editProfile: 'ویرایش پروفایل',
      gamesPlayed: 'بازی‌ها',
      wins: 'بردها',
      winRate: 'درصد برد',
      shelems: 'شلم‌ها',
      honors: 'مدال‌ها و افتخارات',
      history: 'تاریخچه بازی‌ها',
      showMore: 'بیشتر',
      showingCount: 'نمایش {shown} از {total} بازی',
      verifyPhone: 'تایید شماره موبایل',
      conductScore: 'امتیاز خوش‌رفتاری',
    },
    settings: {
      title: 'تنظیمات',
      tableTheme: 'تم میز بازی',
      cardBack: 'طرح پشت کارت‌ها',
      cameraQuality: 'کیفیت دوربین زنده',
      qualityStandard: 'استاندارد',
      qualityHd: 'HD ۷۲۰',
      language: 'زبان برنامه',
      langFa: 'فارسی',
      langEn: 'English',
      handleLabel: 'شناسه یکتا (Handle)',
      handleHint: 'حداقل ۵ و حداکثر ۲۴ نویسه انگلیسی، عدد یا زیرخط (_)',
      submitHandle: 'ثبت',
      sound: 'صدا و افکت‌ها',
      privacyTitle: 'حریم خصوصی دعوت به میز',
      allowSpectate: 'اجازه تماشای زنده دوستان',
      invitePolicyTitle: 'چه کسی می‌تواند من را به میز دعوت کند؟',
      inviteNotifyTitle: 'اعلان دعوت از طرف چه کسی ارسال شود؟',
      policyEveryone: 'همه',
      policyContacts: 'مخاطبین',
      policyFriends: 'دوستان',
      policyNobody: 'هیچ‌کس',
      notifyNever: 'هیچ‌وقت',
    },
    menu: {
      title: 'منوی شاه شلم',
      supportTitle: 'پشتیبانی و ارتباط با ما',
      aboutTitle: 'راهنما و درباره بازی',
      privacyTitle: 'حریم خصوصی و امنیت',
      helpSection: 'راهنما و پشتیبانی',
      quickAccessSection: 'دسترسی سریع',
      rulesRow: 'قوانین بازی و ضدتقلب',
      rulesSub: 'آموزش، امتیازدهی و مقررات آنتی‌چیت',
      supportRow: 'پشتیبانی و گزارش مشکل',
      supportSub: 'ثبت درخواست راهنمایی یا پیگیری',
      privacyRow: 'حریم خصوصی و قوانین کاربری',
      privacySub: 'تنظیمات نمایش اطلاعات و امنیت حساب',
      aboutRow: 'درباره شاه شلم',
      aboutSub: 'اطلاعات نسخه و راهنمای سریع',
      myProfile: 'پروفایل من',
      walletRow: 'کیف پول و تراکنش‌ها',
      rewardsRow: 'صندوق جوایز و دعوت دوستان',
      leaguesRow: 'لیگ‌های هفتگی، ماهانه و فصلی',
      marketRow: 'فروشگاه و بازار',
      friendsRow: 'دوستان و چت',
      settingsRow: 'تنظیمات',
      signInOrRegister: 'ورود / ایجاد حساب کاربری',
      versionLabel: 'شاه شلم لایو · نسخه ۱.۰.۰',
    },
    notifications: {
      title: 'اعلان‌ها',
      empty: 'اعلان جدیدی ندارید.',
      tableInviteTitle: 'دعوت به میز',
      acceptAndJoin: 'قبول و ورود به میز',
      decline: 'رد',
      markAllRead: 'خواندن همه',
      tabAll: 'همه',
      tabApp: 'اپ',
      tabMessages: 'پیام‌ها',
      tabRequests: 'دوستی',
      accept: 'قبول',
      unreadFrom: 'پیام ناخوانده از {name}',
      friendReqFrom: 'درخواست دوستی از {name}',
    },
    suits: {
      spades: 'پیک',
      hearts: 'دل',
      diamonds: 'خشت',
      clubs: 'گشنیز',
    },
  },
  en: {
    common: {
      appName: 'Shah Shelem Live',
      cancel: 'Cancel',
      close: 'Close',
      confirm: 'Confirm',
      save: 'Save',
      saved: 'Saved',
      back: 'Back',
      retry: 'Retry',
      send: 'Send',
      loading: 'Loading...',
      yes: 'Yes',
      no: 'No',
      coin: 'Coins',
      usdt: 'USDT',
      level: 'Level',
      ready: 'Ready',
      notReady: 'Not ready',
      players: 'Players',
      online: 'Online',
      offline: 'Offline',
      vip: 'VIP',
      guest: 'Guest',
      login: 'Sign In',
      logout: 'Sign Out',
      loginWithAccount: 'Sign In',
      search: 'Search',
      empty: 'Nothing found',
      error: 'Error',
      you: 'You',
      partner: 'Partner',
      opponent: 'Opponent',
      copy: 'Copy',
      copied: 'Copied',
      rules: 'Rules',
    },
    nav: {
      mainAria: 'Main navigation',
      leagues: 'Leagues',
      market: 'Market',
      home: 'Home',
      friends: 'Friends',
      rewards: 'Rewards',
      wallet: 'Wallet',
      settings: 'Settings',
      menu: 'Menu',
      notifications: 'Alerts',
      profile: 'Player profile',
      coinBalanceAria: 'Coin balance',
      usdtBalanceAria: 'USDT balance',
    },
    login: {
      title: 'Shah Shelem Live',
      subtitle: 'Live 4-player tables with real video & voice',
      displayNameLabel: 'Display Name',
      displayNamePlaceholder: 'e.g. Alex Carter',
      handleLabel: 'Unique Handle',
      handlePlaceholder: '@alex_carter',
      enterBtn: 'Enter Club',
      guestBtn: 'Continue as Guest',
      googleBtn: 'Sign in with Google',
      handleHint: '5 to 24 letters, digits, or underscore (_)',
    },
    home: {
      playNow: 'Play Now',
      practice: 'Practice vs Bots',
      tables: 'Game Tables',
      joinPrivate: 'Join by Code',
      dailyReward: 'Daily Bonus',
      dailyClaimed: 'Claimed',
      luckyWheel: 'Lucky Wheel',
      referral: 'Invite Friends',
      leagueTitle: 'Leagues',
      weekly: 'Weekly',
      monthly: 'Monthly',
      seasonal: 'Seasonal',
      lastMatch: 'Last Match',
      win: 'Win',
      loss: 'Loss',
      noMatches: 'No matches played yet.',
      weeklyLeagueTitle: 'Shah Shelem Weekly League',
      monthlyLeagueTitle: 'Shah Shelem Monthly League',
      seasonalLeagueTitle: 'Shah Shelem Seasonal League',
      prize50: 'Prize: 50 USDT',
      prize100: 'Prize: 100 USDT',
      prize200: 'Prize: 200 USDT',
      clubMembersOnly: 'Club Members Only',
      online4Title: 'Live 4-Player Match',
      online4Sub: 'Join Coin & USDT Tables Now',
      champLeagueTitle: 'Champions League',
      champLeagueSub: 'Weekly Rankings & USDT Prizes',
      privateFriendsTitle: 'Private Friends Table',
      privateFriendsSub: 'Create Table or Join by Code',
      freePracticeTitle: 'Free Practice',
      freePracticeSub: 'Offline & AI Bots',
      dayGiftLabel: 'Day {day} Gift',
      marketTitle: 'Market',
      marketSub: 'Skins & Cards',
      inviteTop: 'Invite',
      inviteSub: 'Friends',
      friendsTop: 'Friends',
      friendsSub: '& Chat',
      privateModalTitle: 'Private Table with Friends',
      privateCodeLabel: 'Private Table Invite Code',
      enterWithCodeBtn: 'Join with Code',
      createNewTableBtn: 'Create New Table',
      codeMinErr: 'Invite code must be at least 4 characters.',
    },
    tables: {
      title: 'Select Table',
      jokerOnly: 'With Joker',
      classic: 'Classic',
      createTable: 'Create Table',
      joinByCode: 'Invite Code',
      practiceBtn: 'Free Practice',
      entryFee: 'Entry',
      prizePool: 'Prize',
      targetScore: 'Target',
      playersOnlineLabel: 'seated',
      mediaRequired: 'Cam & Mic Required',
      mediaOptional: 'Cam & Mic Optional',
      mediaOff: 'Cam Off',
      publicTable: 'Public Table',
      privateTable: 'Private Table',
      antiCheat: 'Anti-Cheat',
      emptyRoomNote: 'No bots — real players only',
      seatNow: 'Sit Down',
      rulesBtn: 'Rules',
      zeroFee: '10% Fee',
      vipFeeBadge: '1% VIP Fee',
      officialTablesTab: 'Official Tables',
      playingNowCount: '{count} playing',
      pointsUnit: 'pts',
      rowBadges: ['Rookie', 'Bronze', 'Silver', 'Gold', 'VIP USDT'],
      publicTablesTitle: 'Public Player Tables',
      activeTablesCount: '{count} active',
      hostLabel: 'Host',
      createCustomTitle: 'Create Custom Table',
      tableNameLabel: 'Table Name',
      gameTypeLabel: 'Game Mode',
      jokerOption: 'With Joker (200 pts)',
      classicOption: 'Classic (165 pts)',
      targetScoreLabel: 'Winning Target',
      camMicLabel: 'Table Camera & Mic',
      currencyModeLabel: 'Entry Currency',
      createAndGetCode: 'Create Table & Get Code',
      creatingLabel: 'Creating on server...',
      enterInviteCodePrompt: 'Enter private table invite code:',
      passwordOptionalPlaceholder: 'Room password (if protected)',
      enterCreatedTable: 'Enter Created Table',
    },
    matchmaking: {
      waitingTitle: 'Live Waiting Room',
      readyBtn: 'Ready',
      readyCancelBtn: 'Cancel Ready',
      inviteBtn: 'Invite',
      kickBtn: 'Kick',
      leaveBtn: 'Leave',
      seatEmpty: 'Open Seat',
      waitingSeat: 'Waiting...',
      hostTag: 'Host',
      cameraOn: 'Camera On',
      cameraOff: 'Camera Off',
      micOn: 'Mic On',
      micOff: 'Mic Off',
      inviteModalTitle: 'Invite to Open Seat',
      tabFriends: 'Friends',
      onlineFriends: 'Online & Recent Friends',
      recentlyOnline: 'Recently active',
      publicOneInviteNote: 'In public tables each player can invite 1 player.',
      publicInviteLimitReached: 'You already used your 1 invite for this public table.',
      privateHostOnlyNote: 'Only the table owner can invite players in a private table.',
      tabContacts: 'Phone Contacts',
      tabLookup: 'Handle / Phone',
      searchPlaceholder: '@handle or phone number',
      sendInvite: 'Send Invite',
      invited: 'Invited',
      waitingForOthers: 'Waiting for other players to get ready',
      chatPlaceholder: 'Message waiting room...',
      noResults: 'No matching users',
    },
    game: {
      teamUs: 'Our Team',
      teamOpp: 'Opponents',
      trump: 'Trump',
      bid: 'Bid',
      pass: 'Pass',
      shelem: 'Shelem',
      confirmBid: 'Bid',
      discardPrompt: 'You won bid ({bid}) · pick {count} cards for the kitty ({picked}/{count})',
      waitingDiscard: 'Waiting for {name} to discard the kitty...',
      pickTrumpOptional: 'Trump (optional):',
      startGame: 'Confirm Kitty & Start',
      tricksUnit: 'tricks',
      roundLabel: 'Round',
      targetLabel: 'Target',
      contractLabel: 'Bid',
      totalLabel: 'Total',
      trickProgress: 'Trick {current}/12 · Trump {suit}',
      leadFirstCard: 'Play the first card to set the trump suit',
      waitingForTurn: 'Waiting for {name}...',
      waitingForBid: 'Waiting for {name} to bid...',
      yourTurn: 'Your turn',
      dealerTag: 'Dealer',
      rulerLabel: 'Declarant',
      handOverTitle: 'End of Round {round}',
      matchWinTitle: 'Victory! You Won',
      matchLossTitle: 'Match Finished',
      bidMade: 'Made',
      bidFailed: 'Set',
      nextHandBtn: 'Next Hand ({count}/4 ready)',
      waitingNextHand: 'Waiting for players ({count}/4)',
      backToLobby: 'Back to Lobby',
      reportCheat: 'Report Cheating / Collusion',
      exitTable: 'Leave Table',
      chatPlaceholder: 'Message table...',
      settingsTitle: 'Live Table Settings',
      quickEmotes: 'Quick Chat',
      connectingTitle: 'Connecting to live table...',
      connectingDesc: 'Cards are dealt on the server and live video/voice is syncing.',
      connectErrorTitle: 'Could not connect to live table',
      mustFollowSuit: 'You must follow the led suit.',
      selectExactCards: 'Select exactly {count} cards to discard.',
      mediaPermissionDenied: 'Camera or microphone permission denied',
      noMediaSupport: 'Camera/microphone not supported in this browser',
      liveTableBadge: 'Live 4-player room: {roomId} · Connected peers: {count}',
    },
    rewards: {
      title: 'Rewards & Gifts',
      subtitle: 'Daily bonuses, lucky wheel & referrals',
      dailyTitle: 'Daily Bonus',
      dailyClaimed: 'Claimed today',
      wheelTitle: 'Lucky Wheel',
      referralTitle: 'Invite Friends',
      referralRule: '50 coins instantly on sign-up + 100 coins when they reach Level 1',
      instantCoins: '50 instant coins',
      pendingReferrals: 'Waiting for Lv 1',
      verifiedReferrals: 'Verified',
      watchAdTitle: 'Watch Ad for Coins',
      goToMarket: 'Open Market',
    },
    market: {
      title: 'Royal Market',
      cardBacks: 'Card Backs',
      glasses: 'AR Glasses',
      coinPacks: 'Coin Packs',
      watchAd: 'Watch Ad',
      buy: 'Buy',
      equip: 'Equip',
      equipped: 'Active',
      vipOnly: 'VIP Only',
      fiatBuy: 'Fiat Checkout',
    },
    leagues: {
      title: 'Leaderboards',
      weekly: 'Weekly',
      monthly: 'Monthly',
      seasonal: 'Seasonal',
      rank: 'Rank',
      points: 'Points',
      prizePool: 'Prize Pool',
      claimReward: 'Claim Reward',
      claimed: 'Claimed',
    },
    friends: {
      title: 'Friends & Messages',
      tabFriends: 'Friends',
      tabContacts: 'Phone Contacts',
      tabRequests: 'Requests',
      addByHandle: 'Add by Handle',
      searchPlaceholder: 'Search by name or @handle',
      chatPlaceholder: 'Write a message...',
      inviteToTable: 'Invite to Table',
      noFriends: 'You have not added any friends yet.',
      syncContacts: 'Sync Contacts',
    },
    profile: {
      title: 'Player Profile',
      editProfile: 'Edit Profile',
      gamesPlayed: 'Matches',
      wins: 'Wins',
      winRate: 'Win Rate',
      shelems: 'Shelems',
      honors: 'Medals & Honors',
      history: 'Match History',
      showMore: 'Show More',
      showingCount: 'Showing {shown} of {total}',
      verifyPhone: 'Verify Phone',
      conductScore: 'Fair Play Score',
    },
    settings: {
      title: 'Settings',
      tableTheme: 'Table Theme',
      cardBack: 'Card Back Style',
      cameraQuality: 'Live Camera Quality',
      qualityStandard: 'Standard',
      qualityHd: 'HD 720p',
      language: 'Language',
      langFa: 'فارسی',
      langEn: 'English',
      handleLabel: 'Unique Handle',
      handleHint: '5 to 24 letters, digits, or underscore (_)',
      submitHandle: 'Save',
      sound: 'Sound & Effects',
      privacyTitle: 'Table Invite Privacy',
      allowSpectate: 'Allow friends to spectate live',
      invitePolicyTitle: 'Who can invite me to a table?',
      inviteNotifyTitle: 'Who triggers invite notifications?',
      policyEveryone: 'Everyone',
      policyContacts: 'Contacts',
      policyFriends: 'Friends',
      policyNobody: 'Nobody',
      notifyNever: 'Never',
    },
    menu: {
      title: 'Shah Shelem Menu',
      supportTitle: 'Support & Contact',
      aboutTitle: 'Guide & About',
      privacyTitle: 'Privacy & Security',
      helpSection: 'Help & Support',
      quickAccessSection: 'Quick Access',
      rulesRow: 'Game & Anti-Cheat Rules',
      rulesSub: 'Tutorial, scoring & fair-play policy',
      supportRow: 'Support & Report Issue',
      supportSub: 'Send a help ticket or report',
      privacyRow: 'Privacy & Terms',
      privacySub: 'Account security & visibility',
      aboutRow: 'About Shah Shelem',
      aboutSub: 'Version info & quick guide',
      myProfile: 'My Profile',
      walletRow: 'Wallet & Transactions',
      rewardsRow: 'Rewards & Referrals',
      leaguesRow: 'Weekly, Monthly & Seasonal Leagues',
      marketRow: 'Shop & Market',
      friendsRow: 'Friends & Chat',
      settingsRow: 'Settings',
      signInOrRegister: 'Sign In / Create Account',
      versionLabel: 'Shah Shelem Live · v1.0.0',
    },
    notifications: {
      title: 'Notifications',
      empty: 'No new notifications.',
      tableInviteTitle: 'Table Invite',
      acceptAndJoin: 'Accept & Join',
      decline: 'Decline',
      markAllRead: 'Mark all read',
      tabAll: 'All',
      tabApp: 'App',
      tabMessages: 'Messages',
      tabRequests: 'Friends',
      accept: 'Accept',
      unreadFrom: 'Unread message from {name}',
      friendReqFrom: 'Friend request from {name}',
    },
    suits: {
      spades: 'Spades',
      hearts: 'Hearts',
      diamonds: 'Diamonds',
      clubs: 'Clubs',
    },
  },
};

export function getStrings(lang: AppLanguage): AppStrings {
  return STRINGS[lang] || STRINGS.fa;
}

export function formatTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : `{${key}}`
  );
}

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function localizeDigits(value: string | number, lang: AppLanguage): string {
  const str = String(value);
  if (lang === 'en') return str;
  return str.replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}
