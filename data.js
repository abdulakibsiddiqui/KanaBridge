// Gojūon (46 basic characters) for Hiragana & Katakana + starter vocabulary decks + built-in phrasebook

const KANA_DATA = [
  // Row A
  { h: "あ", k: "ア", r: "a", tip: "Looks like a looping 'a' — 'a' as in 'ah!'", ex: "あさ (asa) — morning" },
  { h: "い", k: "イ", r: "i", tip: "Two vertical strokes like 'ii' — 'ee' as in 'see'", ex: "いぬ (inu) — dog" },
  { h: "う", k: "ウ", r: "u", tip: "Sideways 'U' with a dash — 'oo' as in 'food'", ex: "うみ (umi) — sea" },
  { h: "え", k: "エ", r: "e", tip: "Energetic 'e' — 'eh' as in 'get'", ex: "えき (eki) — station" },
  { h: "お", k: "オ", r: "o", tip: "Round loop with a dot — 'oh' as in 'more'", ex: "おちゃ (ocha) — tea" },

  // Row KA
  { h: "か", k: "カ", r: "ka", tip: "Looks like a sharp blade cutting — 'ka'", ex: "かさ (kasa) — umbrella" },
  { h: "き", k: "キ", r: "ki", tip: "Looks like a skeleton key — 'ki'", ex: "き (ki) — tree" },
  { h: "く", k: "ク", r: "ku", tip: "Cuckoo bird's beak — 'ku'", ex: "くち (kuchi) — mouth" },
  { h: "け", k: "ケ", r: "ke", tip: "Looks like a keg or gate — 'ke'", ex: "けさ (kesa) — this morning" },
  { h: "こ", k: "コ", r: "ko", tip: "Two coins stacked — 'ko'", ex: "こえ (koe) — voice" },

  // Row SA
  { h: "さ", k: "サ", r: "sa", tip: "Looks like a samurai's face — 'sa'", ex: "さかな (sakana) — fish" },
  { h: "し", k: "シ", r: "shi", tip: "Fishhook or 'she's' hair — 'shi'", ex: "しろ (shiro) — white" },
  { h: "す", k: "ス", r: "su", tip: "Swirling loop — 'su'", ex: "すし (sushi) — sushi" },
  { h: "せ", k: "セ", r: "se", tip: "Looks like a mouth saying 'say' — 'se'", ex: "せかい (sekai) — world" },
  { h: "そ", k: "ソ", r: "so", tip: "Zigzag sewing stitch — 'so'", ex: "そら (sora) — sky" },

  // Row TA
  { h: "た", k: "タ", r: "ta", tip: "Literally looks like 'ta' — 'ta'", ex: "たべる (taberu) — to eat" },
  { h: "ち", k: "チ", r: "chi", tip: "Looks like a 5, cheerleader — 'chi'", ex: "ちず (chizu) — map" },
  { h: "つ", k: "ツ", r: "tsu", tip: "A curling tsunami wave — 'tsu'", ex: "つき (tsuki) — moon" },
  { h: "て", k: "テ", r: "te", tip: "Hand held out like a 'T' — 'te'", ex: "て (te) — hand" },
  { h: "と", k: "ト", r: "to", tip: "A toe with a splinter — 'to'", ex: "とり (tori) — bird" },

  // Row NA
  { h: "な", k: "ナ", r: "na", tip: "A knot tied in rope — 'na'", ex: "なつ (natsu) — summer" },
  { h: "に", k: "ニ", r: "ni", tip: "Looks like a knee — 'ni'", ex: "にほん (nihon) — Japan" },
  { h: "ぬ", k: "ヌ", r: "nu", tip: "Swirly noodles — 'nu'", ex: "ぬの (nuno) — cloth" },
  { h: "ね", k: "ネ", r: "ne", tip: "A cat (neko) curled up — 'ne'", ex: "ねこ (neko) — cat" },
  { h: "の", k: "ノ", r: "no", tip: "A 'No' sign circle — 'no'", ex: "のむ (nomu) — to drink" },

  // Row HA
  { h: "は", k: "ハ", r: "ha", tip: "Looks like 'Ha!' laughing — 'ha'", ex: "はな (hana) — flower" },
  { h: "ひ", k: "ヒ", r: "hi", tip: "A big smiling mouth saying 'hee!' — 'hi'", ex: "ひと (hito) — person" },
  { h: "ふ", k: "フ", r: "fu", tip: "Mount Fuji silhouette — 'fu'", ex: "ふね (fune) — boat" },
  { h: "へ", k: "ヘ", r: "he", tip: "Pointing to heaven (mountain peak) — 'he'", ex: "へや (heya) — room" },
  { h: "ほ", k: "ホ", r: "ho", tip: "Santa's 'ho ho ho' with a hat — 'ho'", ex: "ほし (hoshi) — star" },

  // Row MA
  { h: "ま", k: "マ", r: "ma", tip: "Mama with two arms — 'ma'", ex: "まち (machi) — town" },
  { h: "み", k: "ミ", r: "mi", tip: "Looks like number 21 (me!) — 'mi'", ex: "みず (mizu) — water" },
  { h: "む", k: "ム", r: "mu", tip: "A cow's nose going 'moo' — 'mu'", ex: "むら (mura) — village" },
  { h: "め", k: "メ", r: "me", tip: "An eye (me) with eyelashes — 'me'", ex: "め (me) — eye" },
  { h: "も", k: "モ", r: "mo", tip: "More hooks to catch fish — 'mo'", ex: "もり (mori) — forest" },

  // Row YA
  { h: "や", k: "ヤ", r: "ya", tip: "Yak's horns — 'ya'", ex: "やま (yama) — mountain" },
  null,
  { h: "ゆ", k: "ユ", r: "yu", tip: "A fish swimming in U — 'yu'", ex: "ゆき (yuki) — snow" },
  null,
  { h: "よ", k: "ヨ", r: "yo", tip: "Yo-yo hanging on a string — 'yo'", ex: "よる (yoru) — night" },

  // Row RA
  { h: "ら", k: "ラ", r: "ra", tip: "A rabbit sitting up — 'ra'", ex: "らいねん (rainen) — next year" },
  { h: "り", k: "リ", r: "ri", tip: "Two reeds swaying — 'ri'", ex: "りんご (ringo) — apple" },
  { h: "る", k: "ル", r: "ru", tip: "Loop-the-loop route — 'ru'", ex: "るす (rusu) — away from home" },
  { h: "れ", k: "レ", r: "re", tip: "Reaching out — 're'", ex: "れい (rei) — zero / bow" },
  { h: "ろ", k: "ロ", r: "ro", tip: "Open road (no loop like ru) — 'ro'", ex: "ろく (roku) — six" },

  // Row WA / N
  { h: "わ", k: "ワ", r: "wa", tip: "Wasp with a round belly — 'wa'", ex: "わたし (watashi) — I / me" },
  null,
  null,
  null,
  { h: "を", k: "ヲ", r: "wo", tip: "Object particle (pronounced 'o') — 'wo/o'", ex: "みずを飲む — drink water" },

  { h: "ん", k: "ン", r: "n", tip: "Literally looks like a cursive 'n' — 'n'", ex: "ほん (hon) — book" },
  null,
  null,
  null,
  null
];

const VOCAB_DECKS = {
  greetings: [
    { id: "greetings-01", jp: "おはようございます", romaji: "Ohayō gozaimasu", en: "Good morning (polite)", note: "Use with teachers, coworkers, or strangers." },
    { id: "greetings-02", jp: "こんにちは", romaji: "Konnichiwa", en: "Hello / Good afternoon", note: "Standard daytime greeting." },
    { id: "greetings-03", jp: "こんばんは", romaji: "Konbanwa", en: "Good evening", note: "Used after sunset." },
    { id: "greetings-04", jp: "ありがとうございます", romaji: "Arigatō gozaimasu", en: "Thank you very much", note: "Drop 'gozaimasu' for casual 'Arigatō'." },
    { id: "greetings-05", jp: "すみません", romaji: "Sumimasen", en: "Excuse me / I'm sorry", note: "Essential for getting attention or apologizing lightly." },
    { id: "greetings-06", jp: "はじめまして", romaji: "Hajimemashite", en: "Nice to meet you", note: "Said when meeting someone for the first time." },
    { id: "greetings-07", jp: "はい / いいえ", romaji: "Hai / Iie", en: "Yes / No", note: "'Hai' also means 'I understand' or 'Here you go'." },
    { id: "greetings-08", jp: "おやすみなさい", romaji: "Oyasuminasai", en: "Good night", note: "Said before going to sleep." }],
  travel: [
    { id: "travel-01", jp: "駅はどこですか？", romaji: "Eki wa doko desu ka?", en: "Where is the train station?", note: "'...wa doko desu ka?' means 'Where is ...?'" },
    { id: "travel-02", jp: "いくらですか？", romaji: "Ikura desu ka?", en: "How much is it?", note: "Handy in any shop or market." },
    { id: "travel-03", jp: "これをください", romaji: "Kore o kudasai", en: "This one, please", note: "Point at something and say this to buy or order." },
    { id: "travel-04", jp: "英語を話せますか？", romaji: "Eigo o hanasemasu ka?", en: "Do you speak English?", note: "'Eigo' = English language." },
    { id: "travel-05", jp: "わかりません", romaji: "Wakarimasen", en: "I don't understand", note: "Polite negative of 'wakarimasu' (to understand)." },
    { id: "travel-06", jp: "トイレはどこですか？", romaji: "Toire wa doko desu ka?", en: "Where is the restroom?", note: "'Toire' comes from 'toilet'." },
    { id: "travel-07", jp: "助けてください", romaji: "Tasukete kudasai", en: "Please help me", note: "Useful in urgent situations." }],
  food: [
    { id: "food-01", jp: "いただきます", romaji: "Itadakimasu", en: "Let's eat (lit. I humbly receive)", note: "Always said before starting a meal." },
    { id: "food-02", jp: "ごちそうさまでした", romaji: "Gochisōsama deshita", en: "Thank you for the meal", note: "Said after finishing your meal." },
    { id: "food-03", jp: "お水をお願いします", romaji: "Omizu o onegaishimasu", en: "Water, please", note: "'...o onegaishimasu' is a polite way to request something." },
    { id: "food-04", jp: "おいしいです！", romaji: "Oishii desu!", en: "It's delicious!", note: "Complimenting the chef or food." },
    { id: "food-05", jp: "お会計をお願いします", romaji: "Okaikei o onegaishimasu", en: "Check / bill, please", note: "Said when ready to pay at a restaurant." },
    { id: "food-06", jp: "メニューをください", romaji: "Menyū o kudasai", en: "Menu, please", note: "'Menyū' is katakana for menu." }],
  numbers: [
    { id: "numbers-01", jp: "一 / 二 / 三", romaji: "Ichi / Ni / San", en: "1 / 2 / 3", note: "Basic counting numbers." },
    { id: "numbers-02", jp: "四 / 五 / 六", romaji: "Yon (Shi) / Go / Roku", en: "4 / 5 / 6", note: "'Yon' is preferred over 'shi' in everyday speech." },
    { id: "numbers-03", jp: "七 / 八 / 九 / 十", romaji: "Nana (Shichi) / Hachi / Kyū / Jū", en: "7 / 8 / 9 / 10", note: "Combine tens + ones, e.g. 12 = jū-ni." },
    { id: "numbers-04", jp: "今日", romaji: "Kyō", en: "Today", note: "Time words usually don't need a particle." },
    { id: "numbers-05", jp: "明日", romaji: "Ashita", en: "Tomorrow", note: "Also read 'asu' in formal speech." },
    { id: "numbers-06", jp: "今、何時ですか？", romaji: "Ima, nanji desu ka?", en: "What time is it now?", note: "'Ima' = now, 'nanji' = what hour." }],
  daily: [
    { id: "daily-01", jp: "\u304a\u306f\u3088\u3046", romaji: "Ohayou", en: "Morning (casual)", note: "Casual version of ohayou gozaimasu." },
    { id: "daily-02", jp: "\u304a\u3084\u3059\u307f", romaji: "Oyasumi", en: "Good night (casual)", note: "Casual version of oyasuminasai." },
    { id: "daily-03", jp: "\u3054\u3081\u3093\u306a\u3055\u3044", romaji: "Gomen nasai", en: "I'm sorry", note: "Polite apology for a mistake." },
    { id: "daily-04", jp: "\u3060\u3044\u3058\u3087\u3046\u3076", romaji: "Daijoubu", en: "It's okay / I'm fine", note: "Very common in daily conversation." },
    { id: "daily-05", jp: "\u3059\u3054\u3044", romaji: "Sugoi", en: "Amazing / Great", note: "Casual praise; can express surprise." },
    { id: "daily-06", jp: "\u305f\u306e\u3057\u3044", romaji: "Tanoshii", en: "Fun / Enjoyable", note: "Useful for describing experiences." },
    { id: "daily-07", jp: "\u307b\u3093\u3068\u3046\uff1f", romaji: "Hontou?", en: "Really?", note: "Natural reaction in conversation." },
    { id: "daily-08", jp: "\u3061\u3087\u3063\u3068\u307e\u3063\u3066", romaji: "Chotto matte", en: "Wait a moment", note: "Casual; add 'kudasai' for polite form." }
  ],
  verbs: [
    { id: "verbs-01", jp: "\u305f\u3079\u308b", romaji: "Taberu", en: "To eat", note: "Ru-verb. Example: \u30d1\u30f3\u3092\u305f\u3079\u308b (eat bread)." },
    { id: "verbs-02", jp: "\u306e\u3080", romaji: "Nomu", en: "To drink", note: "U-verb. Example: \u307f\u305a\u3092\u306e\u3080 (drink water)." },
    { id: "verbs-03", jp: "\u3044\u304f", romaji: "Iku", en: "To go", note: "Irregular in te-form: \u3044\u3063\u3066." },
    { id: "verbs-04", jp: "\u307f\u308b", romaji: "Miru", en: "To see / watch", note: "Ru-verb. Example: \u3048\u3044\u304c\u3092\u307f\u308b." },
    { id: "verbs-05", jp: "\u304d\u304f", romaji: "Kiku", en: "To listen / ask", note: "Context decides meaning." },
    { id: "verbs-06", jp: "\u306f\u306a\u3059", romaji: "Hanasu", en: "To speak", note: "Example: \u306b\u307b\u3093\u3054\u3092\u306f\u306a\u3059 (speak Japanese)." },
    { id: "verbs-07", jp: "\u3079\u3093\u304d\u3087\u3046\u3059\u308b", romaji: "Benkyou suru", en: "To study", note: "Suru-verb (noun + suru)." },
    { id: "verbs-08", jp: "\u304b\u3046", romaji: "Kau", en: "To buy", note: "U-verb. Example: \u304a\u307f\u3084\u3052\u3092\u304b\u3046." }
  ]};

// Built-in instant phrasebook for common English -> Japanese phrases (works offline too)
const BUILTIN_PHRASES = {
  "hello": { jp: "こんにちは", romaji: "Konnichiwa", note: "Standard daytime greeting." },
  "hello, nice to meet you": { jp: "こんにちは、はじめまして。", romaji: "Konnichiwa, hajimemashite.", note: "'Hajimemashite' is used on your first meeting." },
  "nice to meet you": { jp: "はじめまして。", romaji: "Hajimemashite.", note: "Used when meeting someone for the first time." },
  "good morning": { jp: "おはようございます。", romaji: "Ohayō gozaimasu.", note: "Polite morning greeting." },
  "good evening": { jp: "こんばんは。", romaji: "Konbanwa.", note: "Evening greeting." },
  "good night": { jp: "おやすみなさい。", romaji: "Oyasuminasai.", note: "Said before sleeping." },
  "thank you": { jp: "ありがとうございます。", romaji: "Arigatō gozaimasu.", note: "Polite 'thank you'." },
  "thank you very much": { jp: "どうもありがとうございます。", romaji: "Dōmo arigatō gozaimasu.", note: "Extra polite thank you." },
  "excuse me": { jp: "すみません。", romaji: "Sumimasen.", note: "Used to get attention or apologize lightly." },
  "i am sorry": { jp: "ごめんなさい。", romaji: "Gomen nasai.", note: "Apologizing for a mistake." },
  "how much is this?": { jp: "これはいくらですか？", romaji: "Kore wa ikura desu ka?", note: "'Kore' = this, 'ikura' = how much." },
  "where is the train station?": { jp: "駅はどこですか？", romaji: "Eki wa doko desu ka?", note: "'Eki' = station, 'doko' = where." },
  "i am learning japanese": { jp: "日本語を勉強しています。", romaji: "Nihongo o benkyō shite imasu.", note: "'Nihongo' = Japanese, 'benkyō shite imasu' = am studying." },
  "i love japan": { jp: "日本が大好きです。", romaji: "Nihon ga daisuki desu.", note: "'Daisuki' = really like / love." },
  "water please": { jp: "お水をお願いします。", romaji: "Omizu o onegaishimasu.", note: "Polite request at a restaurant." },
  "yes": { jp: "はい", romaji: "Hai", note: "Yes." },
  "no": { jp: "いいえ", romaji: "Iie", note: "No." }
};
