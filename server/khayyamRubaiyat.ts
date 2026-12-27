export interface KhayyamRubai {
  id: number;
  fitzNumber: number;
  fa: [string, string, string, string];
  en: [string, string, string, string];
  ar: [string, string, string, string];
}

/**
 * Curated Omar Khayyam Rubaiyat paired with Edward FitzGerald's English translations
 * and classical rhymed Arabic poetic adaptations preserving each quatrain's meaning.
 */
export const KHAYYAM_RUBAIYAT: readonly KhayyamRubai[] = [
  {
    id: 1,
    fitzNumber: 1,
    fa: [
      'خورشید کمندِ صبح بر بام افکند',
      'کیخسروِ روز، باده در جام افکند',
      'می خور که منادیِ سحرگه خیزان',
      'آوازهٔ اشربوا در ایام افکند',
    ],
    en: [
      'Awake! for Morning in the Bowl of Night',
      'Has flung the Stone that puts the Stars to Flight:',
      'And Lo! the Hunter of the East has caught',
      "The Sultán's Turret in a Noose of Light.",
    ],
    ar: [
      'لاحَ الصَّباحُ فَحُلَّ قَيدَ نُجومِنا',
      'وَرَمىٰ بِحَجرِ النّورِ كَأسَ هُمومِنا',
      'صَيّادُ شَرقٍ صادَ بِالشَّمسِ الذُّرىٰ',
      'فَانهَضْ وَدَعْ طَيفَ الكَرىٰ لِخُصومِنا',
    ],
  },
  {
    id: 2,
    fitzNumber: 2,
    fa: [
      'آمد سحر ندا ز میخانهٔ ما',
      'کای رندِ خراباتیِ دیوانهٔ ما',
      'برخیز که پُر کنیم پیمانه ز می',
      'زان پیش که پُر کنند پیمانهٔ ما',
    ],
    en: [
      "Dreaming when Dawn's Left Hand was in the Sky",
      'I heard a Voice within the Tavern cry,',
      '"Awake, my Little ones, and fill the Cup',
      'Before Life\'s Liquor in its Cup be dry."',
    ],
    ar: [
      'نادىٰ بِنا صَوتٌ قُبَيلَ الصُّبحِ لاحْ',
      'في حانَةِ العُشّاقِ في وَقتِ الرَّواحْ',
      'قُمْ نَملَأُ الأَقداحَ مِن خَمرِ المُنىٰ',
      'قَبلَ جَفافِ العُمرِ في كَأسِ الرِّياحْ',
    ],
  },
  {
    id: 3,
    fitzNumber: 7,
    fa: [
      'این قافلهٔ عُمر عجب می‌گذرد',
      'دریاب دمی که با طرب می‌گذرد',
      'ساقی غمِ فردای حریفان چه خوری',
      'پیش آر پیاله را که شب می‌گذرد',
    ],
    en: [
      'Come, fill the Cup, and in the fire of Spring',
      'The Winter Garment of Repentance fling:',
      'The Bird of Time has but a little way',
      'To fly—and Lo! the Bird is on the Wing.',
    ],
    ar: [
      'مَرَّتْ قَوافِلُ عُمرِنا مَرَّ السَّحابْ',
      'فَاغنَمْ سُوَيْعاتِ الهَنا قَبلَ الذَّهابْ',
      'لا تَحزَنَنْ لِغَدٍ وَهاتِ الكَأسَ لِي',
      'فَاللَّيلُ يَمضي وَالشَّبابُ إِلىٰ غِيابْ',
    ],
  },
  {
    id: 4,
    fitzNumber: 12,
    fa: [
      'تُنگِ میِ لعل و نانِ گندم تا هست',
      'شعرِ خوش و دلبرِ سمن‌بر تا هست',
      'با یار نشسته در میانِ سبزه',
      'خوش‌تر ز بهشت و مُلکِ شاهان تا هست',
    ],
    en: [
      'Here with a Loaf of Bread beneath the Bough,',
      'A Flask of Wine, a Book of Verse—and Thou',
      'Beside me singing in the Wilderness—',
      'And Wilderness is Paradise enow.',
    ],
    ar: [
      'رَغيفُ خُبزٍ وَالكِتابُ وَصَاحِبي',
      'في رَوضَةٍ خَضراءَ تَحتَ كَواكِبي',
      'تَشدو بِقُربي وَالطَّبيعةُ جَنَّةٌ',
      'تُغني عَنِ الدُّنيا وَمُلكِ المَواكِبِ',
    ],
  },
  {
    id: 5,
    fitzNumber: 13,
    fa: [
      'گویند کسان بهشت با حور خوش است',
      'من می‌گویم که آبِ انگور خوش است',
      'این نقد بگیر و دست از آن نسیه بدار',
      'کآوازِ دُهُل شنیدن از دور خوش است',
    ],
    en: [
      'Some for the Glories of This World; and some',
      "Sigh for the Prophet's Paradise to come;",
      'Ah, take the Cash, and let the Credit go,',
      'Nor heed the rumble of a distant Drum!',
    ],
    ar: [
      'قالوا النَّعيمُ غَداً وَجَنّاتُ العُلىٰ',
      'وَلَنا بِذاكَ الوَعدِ ما نَرجو بِلا',
      'خُذْ حاضِرَ اللّذّاتِ وَاترُكْ غائِباً',
      'فَالطَّبلُ يَحلو صَوتُهُ مُتَباعِدا',
    ],
  },
  {
    id: 6,
    fitzNumber: 18,
    fa: [
      'آن قصر که بهرام در او جام گرفت',
      'آهو بچه کرد و روبَه آرام گرفت',
      'بهرام که گور می‌گرفتی همه عُمر',
      'دیدی که چگونه گور بهرام گرفت',
    ],
    en: [
      'They say the Lion and the Lizard keep',
      'The Courts where Jamshyd gloried and drank deep:',
      'And Bahrám, that great Hunter—the Wild Ass',
      "Stamps o'er his Head, and he lies fast asleep.",
    ],
    ar: [
      'ذاكَ القُصورُ مَراتِعُ الغِزلانِ',
      'وَاللَّيثُ يَأوي مَجلِسَ السُّلطانِ',
      'بَهرامُ يَصطادُ الوُحوشَ وَيَومَها',
      'صادَتْهُ كَفُّ المَوتِ في النِّسيانِ',
    ],
  },
  {
    id: 7,
    fitzNumber: 19,
    fa: [
      'پیش از من و تو لیل و نهاری بوده است',
      'گردنده فلک نیز به کاری بوده است',
      'زنهار قدم به خاک آهسته نهی',
      'کان مردمکِ چشمِ نگاری بوده است',
    ],
    en: [
      'I sometimes think that never blows so red',
      'The Rose as where some buried Caesar bled;',
      'That every Hyacinth the Garden wears',
      'Dropt in its Lap from some once lovely Head.',
    ],
    ar: [
      'كَمْ شَرقَتِ الشَّمسُ قَبلَ وُجودِنا',
      'وَالفُلكُ دارَتْ في السَّما لِجُدودِنا',
      'فَامشِ الهُوَينىٰ فَوقَ هذا الثَّرىٰ',
      'قَدْ كانَ طَرفَ مَليحَةٍ بِعُهودِنا',
    ],
  },
  {
    id: 8,
    fitzNumber: 20,
    fa: [
      'هر سبزه که بر کنارِ جویی رسته است',
      'گویی ز لبِ فرشته‌خویی رسته است',
      'پا بر سرِ سبزه تا به خواری ننهی',
      'کان سبزه ز خاکِ لاله‌رویی رسته است',
    ],
    en: [
      'And this delightful Herb whose tender Green',
      "Fledges the River's Lip on which we lean—",
      'Ah, lean upon it lightly! for who knows',
      'From what once lovely Lip it springs unseen!',
    ],
    ar: [
      'هذا النَّباتُ عَلىٰ ضِفافِ الجَدوَلِ',
      'يَزهو كَثَغرِ الحُسنِ لَم يَتَبَدَّلِ',
      'فَارْفُقْ بِوَطئِكَ فَوقَهُ فَلَرُبَّما',
      'نَبَتَ الرَّبيعُ عَلىٰ خُدودِ الأَجمَلِ',
    ],
  },
  {
    id: 9,
    fitzNumber: 23,
    fa: [
      'آنها که کهن شدند و اینها که نوند',
      'هر کس به مرادِ خویش یک تک بدوند',
      'این کهنه جهان به کس نماند باقی',
      'رفتند و رویم، دیگر آیند و روند',
    ],
    en: [
      'And we, that now make merry in the Room',
      'They left, and Summer dresses in new bloom,',
      'Ourselves must we beneath the Couch of Earth',
      'Descend—ourselves to make a Couch—for whom?',
    ],
    ar: [
      'الأَوَّلونَ مَضَوا وَنَحنُ خِلالُهُمْ',
      'سَعياً نَسيرُ وَما يَدومُ مَقامُهُمْ',
      'هذي الدُّنا لا تَستَقِرُّ لِواحِدٍ',
      'نَمضي وَيَأتي بَعدَنا أَجيالُهُمْ',
    ],
  },
  {
    id: 10,
    fitzNumber: 24,
    fa: [
      'یک لحظه و یک نفس غنیمت بشمار',
      'کین فرصتِ عمر را نباشد تکرار',
      'امروز که نوبتِ جوانی است بخوش',
      'چون عمر گذشت، کس نگردد بیدار',
    ],
    en: [
      'Ah, make the most of what we yet may spend,',
      'Before we too into the Dust descend;',
      'Dust into Dust, and under Dust, to lie,',
      'Sans Wine, sans Song, sans Singer, and—sans End!',
    ],
    ar: [
      'فَاغنَمْ مِنَ الأَيّامِ كُلَّ دَقيقَةٍ',
      'فَالعُمرُ يَمضي لا يَعودُ حَقيقَةً',
      'عِشْ في رَبيعِ الصِّبا وَاشرَبْ هَنا',
      'قَبلَ الرَّحيلِ إِلىٰ التُّرابِ طَريقَةً',
    ],
  },
  {
    id: 11,
    fitzNumber: 26,
    fa: [
      'آنان که محیطِ فضل و آداب شدند',
      'در جمعِ کمال، شمعِ اصحاب شدند',
      'ره زین شبِ تاریک نبردند برون',
      'گفتند فسانه‌ای و در خواب شدند',
    ],
    en: [
      "Why, all the Saints and Sages who discuss'd",
      'Of the Two Worlds so learnedly are thrust',
      'Like foolish Prophets forth; their Words to Scorn',
      "Are scatter'd, and their Mouths are stopt with Dust.",
    ],
    ar: [
      'أَهلُ النُّهىٰ وَالعِلمِ في أَسمىٰ رُتَبْ',
      'كانوا شُموعَ الرَّكبِ في دَيجى الكُرَبْ',
      'ما أَدرَكوا سِرَّ الظَّلامِ وَإِنَّما',
      'قَصّوا حِكاياتٍ وَناموا في التُّرَبْ',
    ],
  },
  {
    id: 12,
    fitzNumber: 27,
    fa: [
      'هر چند به علمِ خود شدم غوطه‌وران',
      'در مدرسه و صومعه و پیشِ سران',
      'از هر درِ بحث و علم آمد بیرون',
      'نادان تر از اول شدم از سرگشتان',
    ],
    en: [
      'Myself when young did eagerly frequent',
      'Doctor and Saint, and heard great argument',
      'About it and about: but evermore',
      'Came out by the same Door as in I went.',
    ],
    ar: [
      'جالَستُ في صِغَري ذَوي العِرفانِ',
      'وَسَمِعتُ أَبحاثاً عَنِ الأَكوانِ',
      'لَكِنَّني بِالحَيرَةِ الأُولىٰ رَجَعتُ',
      'كَأَنَّني ما زُرتُ غَيرَ مَكاني',
    ],
  },
  {
    id: 13,
    fitzNumber: 29,
    fa: [
      'از آمدنم نبود گردون را سود',
      'وز رفتنِ من جلال و جاهش نفزود',
      'وز هیچ کسی نیز دو گوشم نشنود',
      'کاین آمدن و رفتنم از بهر چه بود',
    ],
    en: [
      'Into this Universe, and Why not knowing',
      'Nor Whence, like Water willy-nilly flowing;',
      'And out of it, as Wind along the Waste,',
      'I know not Whither, willy-nilly blowing.',
    ],
    ar: [
      'لَم يَجنِ هَذا الكَونُ مِن إِقبالي',
      'نَفعاً وَلا زادَ الرَّحيلُ جَلالي',
      'لا أَحدَ يَدري ما مَجِيئي وَالنَّوىٰ',
      'كَالماءِ أَجري أو كَريحِ رِمالِ',
    ],
  },
  {
    id: 14,
    fitzNumber: 32,
    fa: [
      'در پردهٔ اسرار کسی را ره نیست',
      'زین تعبیه جان هیچ کس آگه نیست',
      'جز در دلِ خاکِ تیره منزلگه نیست',
      'می خور که چنین فسانه‌ها کوته نیست',
    ],
    en: [
      'There was a Door to which I found no Key:',
      'There was a Veil past which I could not see:',
      'Some little talk awhile of Me and Thee',
      "There seem'd—and then no more of Thee and Me.",
    ],
    ar: [
      'بابٌ لِسِرِّ الغَيبِ لَيسَ لَهُ رِتاجْ',
      'وَالحُجبُ تُخفيهِ عَنِ النَّظَرِ الوَهّاجْ',
      'تَدورُ أَلفاظُ الأَنامِ حِيالَهُ',
      'ثُمَّ السُّكوتُ يَعُمُّ بَعدَ الاِمتِزاجْ',
    ],
  },
  {
    id: 15,
    fitzNumber: 36,
    fa: [
      'بر سنگ زدم دوش سبوی کاشی',
      'سرمست بُدم که کردم این اوباشی',
      'با من به زبانِ حال می‌گفت سبو',
      'من چون تو بُدم تو نیز چون من باشی',
    ],
    en: [
      'For I remember stopping by the way',
      'To watch a Potter thumping his wet Clay:',
      'And with its all-obliterated Tongue',
      'It murmur\'d—"Gently, Brother, gently, pray!"',
    ],
    ar: [
      'أَبصَرتُ خَزّافاً يَدُقُّ طِينا',
      'بِالقَسوِ يَصنَعُ كوزَهُ المَوزونا',
      'فَأَنَّتِ الصَّلصالُ تَهمِسُ لِلفَتىٰ',
      'رِفقاً أَخي كُنّا كَما تَمسونا',
    ],
  },
  {
    id: 16,
    fitzNumber: 47,
    fa: [
      'ای بس که نباشیم و جهان خواهد بود',
      'نی نام ز ما و نی نشان خواهد بود',
      'زین پیش نبودیم و نبد هیچ خلل',
      'زین پس چو نباشیم همان خواهد بود',
    ],
    en: [
      'When You and I behind the Veil are past,',
      'Oh, but the long, long while the World shall last,',
      'Which of our Coming and Departure heeds',
      "As the Sea's self should heed a pebble-cast.",
    ],
    ar: [
      'سَنَغيبُ نَحنُ وَيَلبَثُ الدَّهرُ الطَّويلْ',
      'لا ذِكرَ يُروىٰ أَو صَدىٰ مِثلَ الدَّليلْ',
      'كالبَحرِ يَجري ما تَغَيَّرَ مَوجُهُ',
      'إِنْ سَقَطَتْ حَصاةُ عُمرٍ في المَسيلْ',
    ],
  },
  {
    id: 17,
    fitzNumber: 57,
    fa: [
      'از دی که گذشت هیچ از او یاد مکن',
      'فردا که نیامده‌ست فریاد مکن',
      'بر نامده و گذشته بنیاد مکن',
      'حالی خوش باش و عمر بر باد مکن',
    ],
    en: [
      'Ah, fill the Cup:—what boots it to repeat',
      'How Time is slipping underneath our Feet:',
      'Unborn Tomorrow, and dead Yesterday,',
      'Why fret about them if Today be sweet!',
    ],
    ar: [
      'لا تَذكُرِ الأَمسَ الَّذي قَدْ وَلّىٰ',
      'وَغَداً بِغَيبِ المَجهولِ لا تَتَعَنّىٰ',
      'دَعْ ما مَضىٰ وَالقادِمَ المَكتوبا',
      'وَاغنَمْ حَلاوَةَ يَومِنا تَتهَنّىٰ',
    ],
  },
  {
    id: 18,
    fitzNumber: 64,
    fa: [
      'افسوس که سرمایه ز کف بیرون شد',
      'وز دستِ اجل بسی جگرها خون شد',
      'کس نامد از آن جهان که تا پرسم از او',
      'کاحوالِ مسافرانِ دنیا چون شد',
    ],
    en: [
      'Strange, is it not? that of the myriads who',
      "Before us pass'd the door of Darkness through,",
      'Not one returns to tell us of the Road,',
      'Which to discover we must travel too.',
    ],
    ar: [
      'عَجَباً لِقَومٍ جاوَزوا بابَ الفَناءْ',
      'مِن قَبلِنا أَلْفاً وَساروا في الخَفاءْ',
      'لَم يَرجِعِ الرّوّادُ يُنبِئُنا الصَّدىٰ',
      'حَتّىٰ نَسيرَ بِدَربِهِمْ نَحوَ البَقاءْ',
    ],
  },
  {
    id: 19,
    fitzNumber: 68,
    fa: [
      'این چرخِ فلک که ما در او حیرانیم',
      'فانوسِ خیال از او مثالی دانیم',
      'خورشید چراغ دان و عالم فانوس',
      'ما چون صُوَریم کاندر او گردانیم',
    ],
    en: [
      'We are no other than a moving row',
      'Of Magic Shadow-shapes that come and go',
      'Round with the Sun-illumined Lantern held',
      'In Midnight by the Master of the Show.',
    ],
    ar: [
      'فانوسُ خَيالٍ ذاكَ الفَلَكُ الدّائِرْ',
      'نَحنُ الصُّوَرُ تَطوفُ فيهِ وَتُغادِرْ',
      'وَالشَّمسُ سِراجُهُ وَرَبُّ الدَّهرِ',
      'يُديرُ مَشاهِدَ الدُّنا وَيُناظِرْ',
    ],
  },
  {
    id: 20,
    fitzNumber: 69,
    fa: [
      'ما لُعبتکانیم و فلک لُعبت‌باز',
      'از روی حقیقتی نه از روی مجاز',
      'یک چند در این بساط بازی کردیم',
      'رفتیم به صندوقِ عدم یک‌یک باز',
    ],
    en: [
      'But helpless Pieces of the Game He plays',
      'Upon this Chequer-board of Nights and Days;',
      'Hither and thither moves, and checks, and slays,',
      'And one by one back in the Closet lays.',
    ],
    ar: [
      'نَحنُ الدُّمىٰ وَالدَّهرُ يَلعَبُ بالرِّقاعْ',
      'في رُقعَةِ الأَيّامِ وَاللَّيلِ المُطاعْ',
      'نُنقَلُ بَينَ الفَوزِ وَالكَسرِ الَّذي',
      'يُعيدُنا في الصُّندوقِ صَمتاً لِلوَداعْ',
    ],
  },
  {
    id: 21,
    fitzNumber: 71,
    fa: [
      'زین پیش نشان بودنی‌ها بوده است',
      'پیوسته قلم ز نیک و بد آسوده است',
      'در روزِ ازل هر آنچه بایست بداد',
      'غم خوردن و کوشیدنِ ما بیهوده است',
    ],
    en: [
      'The Moving Finger writes; and, having writ,',
      'Moves on: nor all your Piety nor Wit',
      'Shall lure it back to cancel half a Line,',
      'Nor all your Tears wash out a Word of it.',
    ],
    ar: [
      'خَطَّ القَضاءُ سُطورَهُ ثُمَّ انطَوىٰ',
      'لا يَنثَني عَن حُكمِهِ مَهما جَرىٰ',
      'لا تَقوىٰ نَفسٍ أو دُموعُ نَدامَةٍ',
      'تَمحو مِنَ المَكتوبِ حَرفاً قَد مَضىٰ',
    ],
  },
  {
    id: 22,
    fitzNumber: 87,
    fa: [
      'در کارگهِ کوزه‌گری رفتم دوش',
      'دیدم دو هزار کوزه گویا و خموش',
      'هر یک به زبانِ حال با من گفتند',
      'کو کوزه‌گر و کوزه‌خر و کوزه‌فروش',
    ],
    en: [
      'Shapes of all Sorts and Sizes, great and small,',
      'That stood along the floor and by the wall;',
      'And some loquacious Vessels were; and some',
      "Listen'd perhaps, but never talk'd at all.",
    ],
    ar: [
      'زارَ الخَطا مَصنَعَ خَزّافٍ دُجىٰ',
      'فَأَبصَرَ الآلافَ صَمتاً وَصَدىٰ',
      'نَطَقَ الجِرارُ بِأَينَ مَن قَد صاغَنا',
      'وَالشّاري وَالبائِعُ أَينَ مُبتَدىٰ',
    ],
  },
  {
    id: 23,
    fitzNumber: 99,
    fa: [
      'گر بر فلکم دست بُدی چون یزدان',
      'برداشتمی من این فلک را ز میان',
      'از نو فلکی دگر چنان ساختمی',
      'کآزاده به کامِ دل رسیدی آسان',
    ],
    en: [
      'Ah Love! could thou and I with Fate conspire',
      'To grasp this sorry Scheme of Things entire,',
      'Would not we shatter it to bits—and then',
      "Re-mould it nearer to the Heart's Desire!",
    ],
    ar: [
      'لو كُنتُ أَملِكُ مِثلَ قُدرَةِ خالِقِ',
      'لَمَحَوتُ هَذا الكَونَ غَيرَ مُوافِقِ',
      'وَبَنَيتُ عالَمَنا جَديداً رائِعاً',
      'يَسمو لِأَحلامِ المُحِبِّ الصّادِقِ',
    ],
  },
  {
    id: 24,
    fitzNumber: 100,
    fa: [
      'چون عُهده نمی‌شود کسی فردا را',
      'حالی خوش دار این دلِ پُرسودا را',
      'می نوش به ماهتاب ای ماه که ماه',
      'بسیار بتابد و نیابد ما را',
    ],
    en: [
      "Ah, Moon of my Delight who know'st no wane,",
      "The Moon of Heav'n is rising once again:",
      'How oft hereafter rising shall she look',
      'Through this same Garden after me—in vain!',
    ],
    ar: [
      'يا قَمَرَ البَهجَةِ لا يَعتَريهِ أُفولْ',
      'بَدرُ السَّماءِ يُطِلُّ في اللَّيلِ الجَميلْ',
      'كَمْ مَرَّةٍ يَرنو إِلىٰ بُستانِنا',
      'مِن بَعدِنا يَبكي الفِراقَ وَلا يَنولْ',
    ],
  },
];

export function pickRandomKhayyam(excludeId?: number): KhayyamRubai {
  const pool =
    typeof excludeId === 'number' && KHAYYAM_RUBAIYAT.length > 1
      ? KHAYYAM_RUBAIYAT.filter((r) => r.id !== excludeId)
      : KHAYYAM_RUBAIYAT;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] || KHAYYAM_RUBAIYAT[0];
}
