export type TrickManualId =
  | 'web'
  | 'calc'
  | 'deck'
  | 'combo'
  | 'contacts'
  | 'duality'
  | 'voice'
  | 'notes'
  | 'stranger'
  | 'vesper'
  | 'air'
  | 'master'
  | 'notecast'
  | 'inkpaper';

export type ManualLang = 'en' | 'hi';

export interface TrickManualContent {
  title: string;
  effect: string;
  howItWorks: string;
  steps: string[];
  tips: string[];
}

export interface TrickManual {
  id: TrickManualId;
  code: string;
  magicianPath: string;
  spectatorPath: string;
  en: TrickManualContent;
  hi: TrickManualContent;
}

export const TRICK_MANUALS: Record<TrickManualId, TrickManual> = {
  web: {
    id: 'web',
    code: '01',
    magicianPath: '/web',
    spectatorPath: '/s',
    en: {
      title: 'Web Prediction',
      effect:
        'A spectator freely thinks of any word, movie, celebrity, city, or product and sees it magically appear on their own phone inside Google, Wikipedia, Amazon, Maps, Dictionary, or Images—as if it was already searched or predicted there.',
      howItWorks:
        'Your phone (/web) looks like a normal Favorites browser. As soon as you type or search any target and trigger it, the server pushes the exact query over WebSockets to the spectator link (/s) with optional smart spelling fix and number force modes.',
      steps: [
        'Send or open /s on the spectator phone (no login needed).',
        'On your phone, configure Search Mode (Google, Amazon, Wikipedia, etc.), Spectator Look, and Browser Theme inside Settings.',
        'Open /web fullscreen. Ask the spectator to name anything freely.',
        'Type the word or number silently on /web and submit to send it straight to /s.',
        'Triple-tap or long-press the top header to unlock hidden magician controls anytime.',
      ],
      tips: [
        'Use Number Force mode if you want a forced number (like DOB or 4-digit pin) to appear automatically on submit.',
        'Enable AI Smart Fix to clean up hurried typos before revealing on the spectator phone.',
        'You can preview /s right inside Settings using "Test Spectator Phone Here".',
      ],
    },
    hi: {
      title: 'वेब प्रेडिक्शन',
      effect:
        'स्पेक्टेटर अपनी मर्ज़ी से कोई भी शब्द, फिल्म, शहर, सेलिब्रिटी या प्रोडक्ट सोचता है और वही चीज़ जादुई रूप से उसके अपने फ़ोन पर Google, Wikipedia, Amazon, Maps या Images में खुली हुई दिखाई देती है।',
      howItWorks:
        'आपका फ़ोन (/web) एक साधारण Favorites ब्राउज़र जैसा दिखता है। जैसे ही आप कोई शब्द या नंबर टाइप करके सबमिट करते हैं, वह लाइव WebSocket के ज़रिए तुरंत स्पेक्टेटर के लिंक (/s) पर पहुँच जाता है।',
      steps: [
        'स्पेक्टेटर के फ़ोन पर बिना लॉगिन वाला /s लिंक खोलें।',
        'Settings में Search Mode (Google, Amazon, आदि), Spectator Look और Browser Theme चुनें।',
        'अपने फ़ोन पर /web को फुलस्क्रीन में खोलें और स्पेक्टेटर से कुछ भी सोचने को कहें।',
        '/web पर वही शब्द टाइप करके सबमिट करें — स्पेक्टेटर के फ़ोन (/s) पर वही रिज़ल्ट खुल जाएगा।',
        'हिडन कंट्रोल वापस लाने के लिए ऊपर हेडर पर ट्रिपल-टैप या लॉन्ग-प्रेस करें।',
      ],
      tips: [
        'नंबर फ़ोर्स करने के लिए Number Force ऑप्शन ऑन रखें।',
        'जल्दबाज़ी की स्पेलिंग गलती सुधारने के लिए AI Smart Fix ऑन रखें।',
        'Settings में "Test Spectator Phone Here" बटन से पहले ही टेस्ट कर सकते हैं।',
      ],
    },
  },

  calc: {
    id: 'calc',
    code: '02',
    magicianPath: '/calc',
    spectatorPath: '/c',
    en: {
      title: 'Calculator Teleport',
      effect:
        'A spectator enters random numbers and calculates on a normal-looking calculator, yet the final answer magically lands on your secret target—like their date of birth, today’s date, current live time, or a custom number—and can even teleport or shatter off their phone screen.',
      howItWorks:
        'The calculator (/calc for magician, /c for spectator) mimics native iPhone, Samsung, Xiaomi, OnePlus, or Android themes. Using Direct Equals or Toxic Force mode, the forced value triggers on the chosen "=" press and syncs live with vibration and vanish effects.',
      steps: [
        'Open Settings and choose your Force Preset (DOB, Today’s Date, Live Time, Custom, or Spectator Wish).',
        'Set Force Mode (Direct Equals or Toxic) and the Equals Press Trigger count.',
        'Open /c on the spectator phone (looks like a real calculator) and /calc on yours.',
        'Have the spectator add/multiply random numbers and press "=" until the preset number appears.',
        'After the configured delay, the screen vibrates, shatters/vanishes, and optionally exits cleanly to Google.',
      ],
      tips: [
        'Use Auto Detect theme so /c automatically matches the spectator’s phone brand.',
        'Set After Vanish to Google Replace so pressing Back reveals zero trace of the trick.',
        'Adjust Vibration strength for a realistic physical teleport sensation in the spectator’s hand.',
      ],
    },
    hi: {
      title: 'कैलकुलेटर टेलीपोर्ट',
      effect:
        'स्पेक्टेटर कैलकुलेटर में अपने मन से अलग-अलग नंबर जोड़ता/गुणा करता है, लेकिन "=" दबाते ही जवाब जादुई रूप से आपके सेट किए नंबर (जन्मतिथि, आज की तारीख़, लाइव टाइम या कस्टम नंबर) पर पहुँच जाता है और स्क्रीन वाइब्रेट होकर गायब हो सकती है।',
      howItWorks:
        '/calc (मैजिशियन) और /c (स्पेक्टेटर) बिल्कुल असली iPhone, Samsung, Xiaomi, OnePlus या Android कैलकुलेटर जैसे दिखते हैं। Direct Equals या Toxic मोड से तय "=" प्रेस पर आपका फ़ोर्स नंबर आ जाता है और लाइव सिंक होता है।',
      steps: [
        'Settings में Force Preset चुनें (DOB, Today’s Date, Live Time, Custom, या Spectator Wish)।',
        'Force Mode और Equals Press Trigger सेट करें कि कितनी बार "=" दबाने पर नंबर आए।',
        'स्पेक्टेटर के फ़ोन में /c और अपने फ़ोन में /calc खोलें।',
        'स्पेक्टेटर से रैंडम हिसाब करवाएँ और आख़िर में "=" दबवाएँ — सेट नंबर सामने आ जाएगा।',
        'तय समय के बाद स्क्रीन शटर/गायब हो जाती है और चाहे तो सीधे Google पर रीडायरेक्ट हो जाती है।',
      ],
      tips: [
        'Auto Detect थीम रखें ताकि /c अपने आप स्पेक्टेटर के फ़ोन जैसा दिखे।',
        'Back बटन से कुछ न दिखे इसके लिए After Vanish में Google Replace चुनें।',
        'बेहतर फ़ील के लिए Vibration को Strong रखें।',
      ],
    },
  },

  deck: {
    id: 'deck',
    code: '03',
    magicianPath: '/deck',
    spectatorPath: '/d',
    en: {
      title: 'Magic Deck',
      effect:
        'The magician pulls or reveals a chosen playing card—or performs an impossible Any Card At Any Number (ACAAN)—and the exact card magically teleports to the spectator’s phone, lights up with a flash, vibrates, and dissolves away.',
      howItWorks:
        '/deck runs a real-time card stage synchronized to /d. Choose your Force Card, 4-card spread, or ACAAN position in Settings. When triggered, the spectator’s phone displays the card, flashes the screen/torch effect, vibrates, and shatters after your chosen delay.',
      steps: [
        'In Settings, pick your Force Card (Rank + Suit) and mode (ACAAN or 4-Card Spread).',
        'Set Force Position, Shatter Delay, Flash, Vibration, and After-Vanish action.',
        'Open /d on the spectator phone and /deck on your phone.',
        'Perform the card count or reveal, then fire the card onto /d.',
        'Enjoy the bright reveal, strong vibration, and clean vanish to black or Google.',
      ],
      tips: [
        'Enable the Clock Practice Guide only during rehearsal; turn it off before performing.',
        'Use "Locked Black" after vanish when you want the spectator’s phone to stay dead-silent and blank.',
        'Triple-tap the top zone on /deck to reopen controls anytime.',
      ],
    },
    hi: {
      title: 'मैजिक डेक',
      effect:
        'मैजिशियन स्पेक्टेटर द्वारा सोचा हुआ कार्ड (या ACAAN पोज़िशन) निकालता है और वही कार्ड जादुई रूप से स्पेक्टेटर के फ़ोन (/d) पर फ़्लैश व वाइब्रेशन के साथ टेलीपोर्ट होकर गायब हो जाता है।',
      howItWorks:
        '/deck और /d रियल-टाइम WebSocket से जुड़े हैं। Settings में सेट किया गया Force Card, 4 कार्ड्स या ACAAN पोज़िशन ट्रिगर होते ही स्पेक्टेटर के फ़ोन पर खुलता है और तय सेकंड बाद शटर होकर गायब हो जाता है।',
      steps: [
        'Settings में Force Card (Rank व Suit) और मोड (ACAAN या 4 कार्ड) चुनें।',
        'Force Position, Shatter Delay, Flash और Vibration सेट करें।',
        'स्पेक्टेटर के फ़ोन में /d और अपने फ़ोन में /deck खोलें।',
        'रूटीन के दौरान कार्ड काउंट कराएँ और ट्रिगर करते ही कार्ड /d पर भेजें।',
        'तय समय बाद कार्ड वाइब्रेट और शटर होकर ब्लैक स्क्रीन या Google पर चला जाएगा।',
      ],
      tips: [
        'Clock Practice Guide केवल प्रैक्टिस में ऑन रखें, शो में बंद कर दें।',
        'फ़ोन को शांत और खाली रखने के लिए After Vanish में Locked Black चुनें।',
        '/deck में कंट्रोल वापस लाने के लिए ऊपर हिस्से पर ट्रिपल-टैप करें।',
      ],
    },
  },

  combo: {
    id: 'combo',
    code: '04',
    magicianPath: '/combo',
    spectatorPath: '/x',
    en: {
      title: 'Calc + Card Combo',
      effect:
        'A seamless two-phase routine combining Calculator Force and Playing Card Teleport: the spectator ends up with a forced number on a calculator and a matching card reveal right on the same spectator link (/x).',
      howItWorks:
        'Combo Hub links your existing Calculator Settings (/calc) and Deck Settings (/deck) into a single synchronized flow on /combo ↔ /x so you never have to switch links mid-performance.',
      steps: [
        'Configure both the Calc tab and Card tab right inside Combo Settings.',
        'Open /x on the spectator phone once and keep it there for the whole act.',
        'Open /combo on your phone.',
        'Perform Phase 1 (Calculator force) and seamlessly move into Phase 2 (Card reveal/teleport).',
        'Use triple-tap on header if you need hidden controls or reset.',
      ],
      tips: [
        'Great for stage/close-up openers where one spectator phone handles two hits back-to-back.',
        'Test both tabs together before performing so delays and vanish actions match smoothly.',
      ],
    },
    hi: {
      title: 'कैलक + कार्ड कॉम्बो',
      effect:
        'एक ही लिंक (/x) पर दो बड़े जादू: पहले कैलकुलेटर में फ़ोर्स नंबर आता है और उसी के तुरंत बाद चुना हुआ ताश का पत्ता भी उसी फ़ोन पर टेलीपोर्ट होकर रिवील हो जाता है।',
      howItWorks:
        'Combo Hub आपकी Calculator Settings और Deck Settings दोनों को जोड़कर /combo ↔ /x पर एक साथ चलाता है ताकि शो के बीच लिंक बदलने की ज़रूरत न पड़े।',
      steps: [
        'Combo Settings में जाकर Calc टैब और Card टैब दोनों को पहले सेट कर लें।',
        'स्पेक्टेटर के फ़ोन में केवल एक बार /x खोलें।',
        'अपने फ़ोन में /combo खोलें।',
        'पहले कैलकुलेटर फ़ेज़ और फिर कार्ड टेलीपोर्ट फ़ेज़ पूरा करें।',
        'हिडन कंट्रोल या रीसेट के लिए हेडर पर ट्रिपल-टैप करें।',
      ],
      tips: [
        'क्लोज़-अप शो में एक ही फ़ोन पर बैक-टू-बैक दो इफ़ेक्ट देने के लिए बेस्ट है।',
        'शो से पहले दोनों टैब की टाइमिंग और वैनिश सेटिंग एक साथ टेस्ट कर लें।',
      ],
    },
  },

  contacts: {
    id: 'contacts',
    code: '05',
    magicianPath: '/contacts',
    spectatorPath: '/p',
    en: {
      title: 'Hypermnesia Contacts',
      effect:
        'A spectator scrolls freely through what looks like your real phone Contacts app and picks someone—or you force a specific contact—and your peek screen (/p) instantly reveals who they chose with a silent vibration cue.',
      howItWorks:
        '/contacts clones an authentic mobile Contacts interface populated with your custom or imported VCF list. In Free Peek mode, whichever contact is tapped silently streams to /p. In Scroll Force or Hybrid mode, your chosen contact lands on the configured tap count.',
      steps: [
        'In Settings, pick Mode (Free Peek, Scroll Force, or Hybrid) and phone Theme.',
        'Optionally import a real .VCF contacts file or add custom names & numbers.',
        'Open /p on a peek phone/watch (no login needed) and /contacts on your main phone.',
        'Hand your phone to the spectator to scroll and tap a contact.',
        'Glance at /p or feel the vibration confirmation to immediately reveal the name & phone number.',
      ],
      tips: [
        'Import your local city’s realistic names via VCF so the contact list looks 100% authentic.',
        'Turn on Auto Scroll Top on Search to keep scrolling natural.',
        'Use "Preview Peek Screen (/p)" inside Settings to confirm the layout.',
      ],
    },
    hi: {
      title: 'हाइपरम्नीशिया कॉन्टैक्ट्स',
      effect:
        'स्पेक्टेटर आपके असली जैसे दिखने वाले कॉन्टैक्ट्स ऐप में स्क्रॉल करके कोई भी नाम चुनता है (या आपका फ़ोर्स किया गया कॉन्टैक्ट आता है), और आपके पीक लिंक (/p) पर तुरंत वह नाम और नंबर दिखाई दे जाता है।',
      howItWorks:
        '/contacts बिल्कुल असली फ़ोन कॉन्टैक्ट्स जैसा इंटरफ़ेस देता है। Free Peek मोड में टैप किया गया कोई भी नाम तुरंत /p पर चला जाता है और वाइब्रेशन भी मिलती है। Scroll Force या Hybrid मोड में तय टैप पर आपका सेट कॉन्टैक्ट खुलता है।',
      steps: [
        'Settings में Mode (Free Peek, Scroll Force या Hybrid) और फ़ोन Theme चुनें।',
        'चाहें तो असली .VCF कॉन्टैक्ट्स फ़ाइल इम्पोर्ट करें या खुद नाम जोड़ें।',
        'अपने पीक फ़ोन में /p और मेन फ़ोन में /contacts खोलें।',
        'स्पेक्टेटर को फ़ोन दें ताकि वह स्क्रॉल करके किसी कॉन्टैक्ट को चुने।',
        'तुरंत /p देखकर या वाइब्रेशन महसूस करके नाम और नंबर बता दें।',
      ],
      tips: [
        'ज़्यादा असली लगने के लिए अपने शहर के कॉमन नामों की VCF लिस्ट इम्पोर्ट करें।',
        'नेचुरल फ़ील के लिए Auto Scroll Top on Search ऑन रखें।',
        'Settings में "Preview Peek Screen (/p)" से लाइव टेस्ट कर लें।',
      ],
    },
  },

  duality: {
    id: 'duality',
    code: '06',
    magicianPath: '/video',
    spectatorPath: '/t',
    en: {
      title: 'Duality Video',
      effect:
        'A spectator freely writes, draws, or enters a number on their phone (/t). You open an "old pre-recorded video" from your phone’s Gallery (/video) showing you holding a blank paper/board—and their exact choice appears handwritten inside the video! Then you press-hold and throw the video off your phone so it flies onto the spectator’s phone, plays, and shatters away in smoke.',
      howItWorks:
        'A native <video> plays underneath a hardware-accelerated transparent <canvas> overlay locked by frame sync and blend mode (Multiply/Screen). Built-in marker/board presets include keyframe motion tracking and real-time hand/marker occlusion matting so ink stays cleanly behind moving hands. Custom videos save locally in IndexedDB.',
      steps: [
        'In Settings, pick one of the built-in video presets or upload your own MP4 prediction clip.',
        'Drag the blue guide box onto the blank paper/board; set font, ink color, reveal start/end time, and blend mode.',
        'Choose your Opener disguise (Calculator, Notes, or Fake Album) and Spectator mode (/t).',
        'Have the spectator enter or draw their choice on /t, then open the video inside your disguised folder on /video.',
        'Hold on the video to float it, flick/throw in any direction—it lands on /t, plays, shatters into particles with smoke & sound, and vanishes cleanly.',
      ],
      tips: [
        'Triple-tap or hold 5 seconds on the header to unlock hidden magician controls & Settings.',
        'Adjust "Shatter after video end" timing to give the audience time to react before it vanishes.',
        'In Notes opener mode, double-tap the empty note area to jump straight into the Fake Album.',
      ],
    },
    hi: {
      title: 'डुऐलिटी वीडियो',
      effect:
        'स्पेक्टेटर अपने फ़ोन (/t) पर अपनी मर्ज़ी से कोई शब्द, नंबर या ड्राइंग लिखता है। आप अपनी गैलरी से "पहले का रिकॉर्ड वीडियो" (/video) चलाते हैं — और उसी वीडियो के काग़ज़/बोर्ड पर वही चीज़ हाथ से लिखी हुई दिखाई देती है! फिर आप वीडियो को पकड़कर स्पेक्टेटर की तरफ़ फेंकते हैं, वह उसके फ़ोन (/t) पर आकर चलता है और धुएँ में बिखरकर गायब हो जाता है।',
      howItWorks:
        'असली <video> के ऊपर एक ट्रांसपेरेंट <canvas> हैंडराइटिंग ओवरले चलता है जो Multiply/Screen ब्लेंड और keyframe ट्रैकिंग से काग़ज़ पर लॉक रहता है। मार्कर/बोर्ड क्लिप्स में रियल-टाइम occlusion मास्किंग है जिससे स्याही चलते हाथ और मार्कर के पीछे ही रहती है। कस्टम वीडियो आपके डिवाइस के IndexedDB में सेव रहते हैं।',
      steps: [
        'Settings में बिल्ट-इन वीडियो प्रीसेट चुनें या अपना खुद का MP4 वीडियो अपलोड करें।',
        'नीले गाइड बॉक्स को काग़ज़/बोर्ड पर ड्रैग करें और फॉन्ट, स्याही का रंग, स्टार्ट/एंड टाइम सेट करें।',
        'Opener डिस्गाइज़ (Calculator, Notes या Album) और Spectator मोड (/t) चुनें।',
        'स्पेक्टेटर से /t पर लिखवाएँ/बनवाएँ, फिर /video के फ़ोल्डर से वीडियो चलाकर दिखाएँ।',
        'वीडियो पर लॉन्ग-प्रेस करें और किसी भी तरफ़ स्वाइप करके फेंकें — यह /t पर चलेगा और धुएँ के साथ टूटकर गायब हो जाएगा।',
      ],
      tips: [
        'हिडन कंट्रोल खोलने के लिए हेडर पर ट्रिपल-टैप या 5 सेकंड होल्ड करें।',
        'वीडियो ख़त्म होने के कितनी देर बाद शटर हो, इसे Settings से अपने हिसाब से सेट करें।',
        'Notes ओपनर में खाली जगह पर डबल-टैप करते ही Fake Album खुल जाता है।',
      ],
    },
  },

  voice: {
    id: 'voice',
    code: '07',
    magicianPath: '/voice',
    spectatorPath: '/v',
    en: {
      title: 'Voice Vanish',
      effect:
        'The spectator says numbers out loud or enters them on a disguised calculator (/v). One by one, the predicted numbers appear inside their calculator with timed pocket vibrations, hold briefly, and then shatter away in drifting smoke—leaving zero trace behind.',
      howItWorks:
        '/voice listens and pushes spoken/entered numbers in real time to /v. Configurable timers control the first reveal delay, interval between numbers, long vibration cue, break interval, and smoke vanish duration.',
      steps: [
        'Open Settings to tune reveal delays, vibration cue timing, and smoke duration.',
        'Open /v on the spectator phone (looks like a normal calculator).',
        'Open /voice on your phone and run the routine.',
        'As numbers lock in, they reveal one-by-one on /v with pocket vibration cues.',
        'After the hold timer, the calculator breaks apart in smoke and exits to Google or blank black.',
      ],
      tips: [
        'Keep vibration enabled so you can time your spoken reveal effortlessly without looking down.',
        'Test your interval speed once in rehearsal so every number feels naturally paced.',
      ],
    },
    hi: {
      title: 'वॉइस वैनिश',
      effect:
        'स्पेक्टेटर बोलकर या कैलकुलेटर (/v) पर नंबर चुनता है। तय टाइमिंग पर एक-एक करके नंबर उसके कैलकुलेटर पर आते हैं, पॉकेट वाइब्रेशन मिलती है, और आख़िर में स्क्रीन धुएँ में बिखरकर पूरी तरह गायब हो जाती है।',
      howItWorks:
        '/voice आपके फ़ोन से लाइव /v पर नंबर और टाइमिंग भेजता है। Settings से आप पहला रिवील डिले, हर नंबर के बीच का गैप, लंबी वाइब्रेशन और स्मोक वैनिश की अवधि तय कर सकते हैं।',
      steps: [
        'Settings में रिवील डिले, वाइब्रेशन टाइमिंग और स्मोक ड्यूरेशन सेट करें।',
        'स्पेक्टेटर के फ़ोन में /v (सामान्य कैलकुलेटर जैसा) खोलें।',
        'अपने फ़ोन में /voice खोलकर रूटीन शुरू करें।',
        'नंबर तय टाइमिंग पर एक-एक करके /v पर दिखेंगे और वाइब्रेशन सिग्नल मिलेगा।',
        'आख़िरी नंबर के बाद स्क्रीन धुएँ के साथ टूटकर Google या ब्लैक स्क्रीन पर चली जाएगी।',
      ],
      tips: [
        'फ़ोन देखे बिना सही टाइमिंग पकड़ने के लिए Vibration ऑन रखें।',
        'शो से पहले एक बार अपनी बोलने की स्पीड के हिसाब से इंटरवल चेक कर लें।',
      ],
    },
  },

  notes: {
    id: 'notes',
    code: '08',
    magicianPath: '/notes',
    spectatorPath: '/n',
    en: {
      title: 'Voice Doodle & Notes',
      effect:
        'The spectator draws a picture, writes a word/number in Doodle mode, or types/speaks into a normal Notes app (/n). Even if they erase or lock their screen, your magician phone (/notes) displays the exact doodle/word—and whispers the exact spoken human-voice description right into your Bluetooth earbud when you lock the screen or press your remote button.',
      howItWorks:
        '/n syncs strokes, canvas snapshots, typed notes, and voice transcripts live to /notes. Vision analysis reads the exact word, number, or drawing shape (without inventing generic labels) and pre-generates natural human TTS audio so playback is instant and realistic.',
      steps: [
        'In Settings, pick Notepad/Phone theme, Voice Language, Human Voice persona, and After-Reveal action.',
        'Open /n on the spectator phone (they see Doodle/Notes—never the magician panel).',
        'Open /notes on your phone (only Reveal & Settings views appear).',
        'Let the spectator draw, write, or speak anything freely.',
        'Lock your screen or press your earbud/remote button to hear the exact doodle/word spoken in a natural human voice.',
      ],
      tips: [
        'Make sure your Bluetooth earbud is paired before starting so voice reveals stay completely private.',
        'Set backdated timestamp if you want the revealed note to look like it was saved days ago.',
        'Use "Smoke + Google" after reveal if you want the note to vanish automatically.',
      ],
    },
    hi: {
      title: 'वॉइस डूडल और नोट्स',
      effect:
        'स्पेक्टेटर अपने फ़ोन (/n) पर डूडल बनाकर कुछ भी ड्रॉ करता है, कोई नाम/नंबर लिखता है या नोटपैड में टाइप/बोलता है। मैजिशियन के फ़ोन (/notes) पर सिर्फ़ रिवील और सेटिंग्स खुलती हैं — और स्क्रीन लॉक करने या ब्लूटूथ इयरबड बटन दबाते ही बिल्कुल असली इंसान जैसी आवाज़ में कान में वही सटीक चीज़ सुनाई देती है जो स्पेक्टेटर ने लिखी या बनाई है।',
      howItWorks:
        '/n से डूडल इमेज, टेक्स्ट और वॉइस ट्रांसक्रिप्ट लाइव /notes पर आते हैं। स्मार्ट विज़न ठीक वही शब्द, नंबर या शेप पढ़ता है और नेचुरल ह्यूमन AI वॉइस पहले से तैयार रखता है ताकि ऑडियो तुरंत और बिल्कुल असली लगे।',
      steps: [
        'Settings में नोटपैड थीम, भाषा, ह्यूमन वॉइस पर्सोना और After-Reveal एक्शन सेट करें।',
        'स्पेक्टेटर के फ़ोन में /n खोलें (उन्हें सिर्फ़ डूडल/नोट्स दिखेगा)।',
        'अपने फ़ोन में /notes खोलें (आपको सिर्फ़ रिवील स्क्रीन और सेटिंग्स मिलेंगी)।',
        'स्पेक्टेटर से फ्री चॉइस से कुछ भी ड्रॉ करवाएँ या लिखवाएँ।',
        'स्क्रीन लॉक करें या इयरबड/स्पेयर बटन दबाएँ — कान में तुरंत असली आवाज़ में वही शब्द/आकृति सुनाई देगी।',
      ],
      tips: [
        'शो से पहले ब्लूटूथ इयरबड कनेक्ट करके एक बार आवाज़ की वॉल्यूम चेक कर लें।',
        'पुराना प्रेडिक्शन दिखाने के लिए Backdated Timestamp का इस्तेमाल करें।',
        'रिवील के बाद सब कुछ गायब करने के लिए Smoke + Google ऑप्शन चुनें।',
      ],
    },
  },

  stranger: {
    id: 'stranger',
    code: '09',
    magicianPath: '/stranger',
    spectatorPath: '/call',
    en: {
      title: 'Stranger Call & Doodle',
      effect:
        'A spectator calls a "random stranger" from a normal phone dialer (/call)—and the stranger magically names the exact card, word, number, or doodle the spectator chose (/doodle) right over the phone call!',
      howItWorks:
        '/stranger manages your reveal target, accomplice cue screen (/sc), offline backup audio recordings, and stranger phone queue. The spectator dials on /call while the stranger reads the live target + doodle instantly on /sc.',
      steps: [
        'In Settings, add your accomplice/stranger phone number(s) or WhatsApp group link.',
        'Share /sc with your accomplice so they see the live reveal target & doodle on their screen.',
        'Open /call on the spectator’s (or borrowed) phone and /doodle if collecting a drawing.',
        'Set or receive the target card/number/word in Stranger Settings—/sc updates instantly.',
        'Have the spectator dial the stranger and hear the impossible reveal live on speakerphone!',
      ],
      tips: [
        'You can advance through multiple strangers in your queue so repeats feel totally organic.',
        'Pull targets straight from Deck, Calculator, Notes, or Doodle with one tap inside Settings.',
      ],
    },
    hi: {
      title: 'स्ट्रेंजर कॉल और डूडल',
      effect:
        'स्पेक्टेटर डायलर (/call) से किसी "अजनबी" को फ़ोन लगाता है — और दूसरी तरफ़ से वह अजनबी फ़ोन पर ठीक वही कार्ड, नंबर, शब्द या डूडल (/doodle) बता देता है जो स्पेक्टेटर ने सोचा है!',
      howItWorks:
        '/stranger आपके टारगेट, साथी की क्यू स्क्रीन (/sc), ऑफ़लाइन रिकॉर्डिंग और स्ट्रेंजर नंबर की क्यू को मैनेज करता है। जैसे ही कार्ड/नंबर/डूडल आता है, वह लाइव /sc पर दिख जाता है।',
      steps: [
        'Settings में अपने साथी/स्ट्रेंजर के नंबर या WhatsApp ग्रुप लिंक जोड़ें।',
        'अपने साथी को /sc लिंक दें ताकि वह लाइव टारगेट और डूडल देख सके।',
        'स्पेक्टेटर के फ़ोन में /call (और ड्राइंग के लिए /doodle) खोलें।',
        'जैसे ही चॉइस तय हो, उसे टारगेट पर सेट करें — /sc तुरंत अपडेट हो जाएगा।',
        'स्पेक्टेटर को कॉल लगाने दें और स्पीकरफ़ोन पर चमत्कारिक रिवील सुनें।',
      ],
      tips: [
        'लगातार कई बार करने के लिए नंबर क्यू (Advance Stranger) फीचर इस्तेमाल करें।',
        'Deck, Calculator, Notes या Doodle से एक टैप में सीधे टारगेट भेज सकते हैं।',
      ],
    },
  },

  vesper: {
    id: 'vesper',
    code: '10',
    magicianPath: '/vesper',
    spectatorPath: '/stats',
    en: {
      title: 'Vesper Studio',
      effect:
        'A spectator browses realistic personal stats (movies, music, books, TV, custom lists) on /stats, a fake Google bridge (/g), or a virtual playing card deck (/vdeck)—and whatever they focus on or pick streams instantly to your Vesper Studio peek feed, smartwatch, FM radio display, or disguise reveals (Inception, Focus, Cognito).',
      howItWorks:
        'Vesper runs zero-process live syncing across /stats, /g, /vdeck, and your magician routes (/vesper, /vesper/radio, /vesper/inception, /vesper/focus, /vesper/cognito). Spectator taps and list selections record instantly in Live Feed mode or personal Direct Peek URLs.',
      steps: [
        'Choose your spectator link from the Links tab (/stats, /g, or /vdeck) and share it.',
        'In Lists tab, customize the movies, music, books, or custom choices you want available.',
        'In Settings, pick Peek Mode (Live Feed or Direct Peek) and optional Offline Mode.',
        'Let the spectator choose inside /stats or /vdeck.',
        'Check your Peek tab, Radio screen (/vesper/radio), or disguise reveal screens to see the exact pick immediately.',
      ],
      tips: [
        'Use /g (Google Bridge) when you want a super innocent starting link for the spectator.',
        'Custom lists let you tailor categories specifically to your audience or event.',
      ],
    },
    hi: {
      title: 'वेस्पर स्टूडियो',
      effect:
        'स्पेक्टेटर /stats (मूवी, म्यूज़िक, किताबें, कस्टम लिस्ट), /g (Google ब्रिज), या /vdeck (वर्चुअल डेक) पर कुछ चुनता है — और उसकी चॉइस तुरंत आपके Vesper Studio, FM रेडियो डिस्प्ले (/vesper/radio) या डिस्गाइज़ रिवील (Inception, Focus, Cognito) पर आ जाती है।',
      howItWorks:
        'Vesper बिना किसी झंझट के रियल-टाइम WebSocket पर /stats, /g और /vdeck से सीधे आपकी मैजिशियन स्क्रीन पर पीक भेजता है। आप Live Feed या Direct Peek मोड चुन सकते हैं।',
      steps: [
        'Links टैब से स्पेक्टेटर के लिए /stats, /g या /vdeck लिंक कॉपी करें।',
        'Lists टैब में अपनी पसंद की मूवी, गाने, किताबें या कस्टम आइटम सेट करें।',
        'Settings में Peek Mode (Live Feed या Direct Peek) चुनें।',
        'स्पेक्टेटर को लिंक पर अपनी पसंद चुनने दें।',
        'तुरंत Peek टैब, /vesper/radio या किसी भी डिस्गाइज़ रिवील स्क्रीन पर उसका चुनाव देख लें।',
      ],
      tips: [
        'बिल्कुल साधारण शुरुआत के लिए स्पेक्टेटर को /g (Google Bridge) भेजें।',
        'इवेंट या शो के हिसाब से Custom Lists में अपने ऑप्शन जोड़ सकते हैं।',
      ],
    },
  },

  air: {
    id: 'air',
    code: '11',
    magicianPath: '/magic-air',
    spectatorPath: '/air',
    en: {
      title: 'Magic in the Air',
      effect:
        'Completely hands-free mentalism: whenever a spectator picks a word, number, search, or calculation on /air, /air/calc, or /air/web—you simply lock your screen or press your Bluetooth button and hear the exact answer spoken privately in your earpiece in a realistic, natural human voice.',
      howItWorks:
        'All spectator events flow live to Magic Air Hub. Your studio (/magic-air) pre-warms natural studio-grade human TTS audio (with offline fallback) so there is zero delay or robotic tone. Words and numbers can be announced separately or one-by-one with custom pacing.',
      steps: [
        'Connect your Bluetooth earbud or spare wireless clicker button to your phone.',
        'In Magic Air Studio (/magic-air), pick your Human Voice persona, speaking style, and Word/Number pacing.',
        'Click "Save Settings" so your preferences stay locked across reloads.',
        'Have the spectator open /air, /air/calc, or /air/web and make their choice.',
        'Lock your screen or press the Bluetooth button to privately hear the exact choice in your ear—or tap Replay anytime.',
      ],
      tips: [
        'Human HD uses natural studio voice so it sounds like a real person whispering to you.',
        'Keep "Save Settings" pressed after changing voice or delays so nothing resets.',
        'Use the separate Words & Numbers one-by-one controls for easy recall of long digits.',
      ],
    },
    hi: {
      title: 'मैजिक इन द एयर',
      effect:
        'बिना फ़ोन देखे हैंड्स-फ़्री मेंटलिज़्म: स्पेक्टेटर /air, /air/calc या /air/web पर जो भी शब्द, नंबर या हिसाब चुनता है — आपको बस अपनी स्क्रीन लॉक करनी है या ब्लूटूथ बटन दबाना है, और आपके इयरबड में बिल्कुल असली इंसान जैसी आवाज़ में जवाब सुनाई देता है।',
      howItWorks:
        'स्पेक्टेटर का हर इनपुट लाइव Magic Air Hub में आता है। /magic-air पहले से नेचुरल स्टूडियो-क्वालिटी ह्यूमन TTS ऑडियो तैयार रखता है (ऑफ़लाइन फ़ॉलबैक के साथ) ताकि आवाज़ रोबोट जैसी बिल्कुल न लगे।',
      steps: [
        'अपने फ़ोन से ब्लूटूथ इयरबड या स्पेयर वायरलेस बटन कनेक्ट करें।',
        '/magic-air में ह्यूमन वॉइस, बोलने का स्टाइल और Word/Number की स्पीड चुनें।',
        '"Save Settings" दबाएँ ताकि आपकी सेटिंग हमेशा सेव रहे।',
        'स्पेक्टेटर से /air, /air/calc या /air/web पर उसकी चॉइस चुनवाएँ।',
        'स्क्रीन लॉक करें या बटन दबाएँ — कान में तुरंत साफ़ असली आवाज़ में जवाब सुनाई देगा।',
      ],
      tips: [
        'लंबे नंबर आराम से सुनने के लिए Words & Numbers One-by-One ऑप्शन ऑन रखें।',
        'वॉइस बदलने के बाद "Save Settings" दबाना न भूलें।',
        'ज़रूरत पड़े तो किसी भी पुरानी एंट्री पर Replay दबाकर दोबारा सुन सकते हैं।',
      ],
    },
  },

  master: {
    id: 'master',
    code: '12',
    magicianPath: '/',
    spectatorPath: '/go',
    en: {
      title: 'Master Link',
      effect:
        'One permanent spectator link (/go) printed on your QR code, NFC card, or bookmarked once—yet it silently flips into ANY trick in the entire suite (01 to 14) instantly whenever you tap a chip on your launcher!',
      howItWorks:
        'Spectators stay connected to /go over WebSockets. Switching the active target chip in the Master Link panel broadcasts a live redirect command to every open /go screen immediately without changing the URL on their QR/NFC tag.',
      steps: [
        'Print the QR code (tap QR icon) or program an NFC tag once with your domain + /go.',
        'Before a performance, tap any trick chip (e.g., 02 Calculator, 06 Video, 14 InkPaper) to arm /go.',
        'Let the spectator scan the QR or tap the NFC tag—it opens the exact armed trick instantly.',
        'Between acts, just tap another chip to flip /go to the next trick seamlessly!',
      ],
      tips: [
        'Short-hold (press & hold) any trick chip to copy its direct link quickly.',
        'The amber badge shows exactly which trick /go is currently armed to launch.',
      ],
    },
    hi: {
      title: 'मास्टर लिंक',
      effect:
        'एक ही स्थायी लिंक (/go) जिसे आप एक बार QR कोड, NFC कार्ड या बुकमार्क में सेव कर दें — और आपके लॉन्चर से किसी भी चिप पर टैप करते ही /go तुरंत उस ट्रिक (01 से 14 तक) में बदल जाता है!',
      howItWorks:
        'स्पेक्टेटर का फ़ोन /go पर लाइव जुड़ा रहता है। जैसे ही आप मास्टर लिंक बॉक्स में नई ट्रिक चुनते हैं, WebSocket तुरंत /go को उस चुनी हुई ट्रिक पर भेज देता है — लिंक बदलने की कोई ज़रूरत नहीं।',
      steps: [
        'QR बटन दबाकर QR सेव करें या अपने NFC टैग में /go लिंक एक बार डाल दें।',
        'शो से पहले जिस ट्रिक को करना हो, उसका चिप (जैसे 02 Calculator, 06 Video या 14 InkPaper) टैप करें।',
        'स्पेक्टेटर जैसे ही QR स्कैन करेगा, सीधा वही ट्रिक खुल जाएगी।',
        'अगली ट्रिक के लिए बस दूसरा चिप दबा दें — /go तुरंत बदल जाएगा!',
      ],
      tips: [
        'किसी भी चिप को हल्का दबाकर रखने (press & hold) से उसका सीधा लिंक कॉपी हो जाता है।',
        'हाइलाइट किया हुआ चिप दिखाता है कि अभी /go किस ट्रिक पर सेट है।',
      ],
    },
  },

  notecast: {
    id: 'notecast',
    code: '13',
    magicianPath: '/notecast',
    spectatorPath: '/nc',
    en: {
      title: 'NoteCast ESP',
      effect:
        'A spectator writes anything inside a clean Notepad (/nc) and erases it back to completely blank. Even after erasing, their exact note stays secretly saved on your Reveal screen (/notecast), whispers through your Bluetooth earbud/clicker button, AND broadcasts automatically as Wi-Fi network names in 50-value format on your ESP32 hardware!',
      howItWorks:
        'As the spectator types on /nc, NoteCast silently captures their peak text before erasure. It pushes simultaneously to the /notecast Reveal screen, natural voice earbud output, and the open hardware endpoint /api/notecast/esp32 for your ESP32 Wi-Fi broadcaster.',
      steps: [
        'Share /nc with the spectator (opens a completely normal blank Notepad).',
        'Open /notecast on your phone to access the Reveal tab, ESP32 setup tab, and Settings.',
        'Ask the spectator to type any word/name/number and erase it completely before handing back the phone.',
        'Reveal it silently on your Reveal tab, press your Bluetooth earbud/spare button to hear it, OR glance at your ESP32 Wi-Fi network list.',
        'Use Reset inside /notecast when ready for the next spectator.',
      ],
      tips: [
        'Use the ESP32 tab to view the exact polling URL and 50-value Wi-Fi payload live.',
        'Remember to click "Save Settings" after changing voice or Notepad theme preferences.',
      ],
    },
    hi: {
      title: 'नोटकास्ट ESP',
      effect:
        'स्पेक्टेटर बिल्कुल साधारण नोटपैड (/nc) में कुछ भी लिखता है और फिर उसे मिटाकर पूरा खाली कर देता है। फिर भी उसका मिटाया हुआ नोट चुपचाप आपके /notecast रिवील टैब पर सेव रहता है, ब्लूटूथ इयरबड/बटन दबाने पर कान में सुनाई देता है, और आपके ESP32 के Wi-Fi नेटवर्क में 50 की वैल्यू में भी ब्रॉडकास्ट होता है!',
      howItWorks:
        'स्पेक्टेटर जैसे ही /nc में टाइप करता है, मिटाने से पहले का असली टेक्स्ट NoteCast Hub में लॉक हो जाता है। वही डेटा /notecast स्क्रीन, ह्यूमन वॉइस ऑडियो और /api/notecast/esp32 एंडपॉइंट पर एक साथ पहुँच जाता है।',
      steps: [
        'स्पेक्टेटर के फ़ोन में बिना लॉगिन वाला /nc लिंक खोलें।',
        'अपने फ़ोन में /notecast खोलें जहाँ Reveal, ESP32 और Settings टैब हैं।',
        'स्पेक्टेटर से कुछ भी लिखवाकर पूरा मिटवा (Erase) दें।',
        'Reveal टैब पर देखें, इयरबड/स्पेयर ब्लूटूथ बटन दबाकर सुनें, या ESP32 Wi-Fi लिस्ट में देख लें।',
        'अगले शो के लिए Reset बटन दबाकर नया राउंड शुरू करें।',
      ],
      tips: [
        'ESP32 टैब में लाइव 50-वैल्यू Wi-Fi डेटा और पोलिंग URL सीधे देख सकते हैं।',
        'सेटिंग्स या वॉइस बदलने के बाद Save Settings दबाना न भूलें।',
      ],
    },
  },

  inkpaper: {
    id: 'inkpaper',
    code: '14',
    magicianPath: '/inkpad',
    spectatorPath: '/ip',
    en: {
      title: 'InkPaper Reveal',
      effect:
        'A spectator freely chooses between Drawing on an InkPad, typing in a Notepad, or entering a number in a Calculator (/ip). Everything mirrors live onto your identical InkPad (/inkpad), gets written realistically in handwriting (with your small lowercase signature "by mentalist manish" underneath) onto the white paper in your photo—and automatically saves to their mobile gallery!',
      howItWorks:
        'Both /ip and /inkpad render the exact same 3-mode InkPad connected via WebSockets. Magician Settings holds 5 custom photo slots (each remembers its own paper box position/size/rotation/tilt). On Done, idle timer, or your remote button, a high-resolution composite image blends ink with Multiply mode onto the white paper and triggers gallery download (Android direct; iPhone one-tap Share → Save to Photos).',
      steps: [
        'Open /inkpad on your phone and tap the Settings gear icon in the top bar.',
        'Pick one of the 5 Photo Slots (Slot 1 is ready with your uploaded photo) or upload new white-paper photos.',
        'Drag the blue guide box onto the blank paper and adjust width/height/rotation, handwriting style, ink color, and footer signature.',
        'Share /ip with the spectator—let them freely pick InkPad (Draw), Notepad (Type), or Calculator (Number).',
        'Watch their choice mirror live on /inkpad. When they tap Done (or you tap "Save to Spectator Gallery"), the handwritten paper photo saves straight to their phone.',
      ],
      tips: [
        'Triple-tap the top header on /inkpad anytime to hide/show the magician icons for clean stealth.',
        'Silent auto-save is ON by default (no popup on spectator screen). Android Chrome downloads M01_*.jpg directly in the background into Gallery → Downloads (keep Chrome "Ask where to save files" OFF).',
        'Mobile browsers do not allow websites to create a custom new Gallery subfolder automatically, and iPhone Safari blocks silent saves into Photos (enable the optional preview toggle if performing for iPhone).',
        'You can save up to 5 different photos (different outfits/locations) and switch instantly before any show.',
      ],
    },
    hi: {
      title: 'इंकपेपर रिवील',
      effect:
        'स्पेक्टेटर /ip पर अपनी मर्ज़ी से तीनों में से कोई भी ऑप्शन चुन सकता है — InkPad (ड्रॉइंग), Notepad (टाइपिंग), या Calculator (नंबर)। वह जो भी लिखेगा/बनाएगा वह लाइव आपके बिल्कुल सेम InkPad (/inkpad) पर दिखेगा, आपकी अपलोड की गई सफ़ेद पेपर वाली फोटो पर असली हैंडराइटिंग में (नीचे छोटे अक्षरों में "by mentalist manish" के साथ) बन जाएगा, और स्पेक्टेटर के फ़ोन की गैलरी में सेव हो जाएगा!',
      howItWorks:
        '/ip और /inkpad दोनों एक जैसे 3-मोड वाले InkPad हैं जो लाइव WebSocket से जुड़े हैं। Settings में 5 फोटो स्लॉट हैं और हर फोटो की अपनी पेपर पोज़िशन अलग सेव रहती है। डिफ़ॉल्ट रूप से Auto Idle मोड और silent सेव ऑन है — स्पेक्टेटर के लिखना बंद करते ही बिना किसी पॉपअप के स्याही Multiply ब्लेंड के साथ फोटो के पेपर पर जुड़कर Downloads में सेव हो जाती है।',
      steps: [
        'अपने फ़ोन पर /inkpad खोलें और ऊपर सेटिंग्स आइकन पर टैप करें।',
        '5 फोटो स्लॉट में से कोई फोटो चुनें (Photo 1 पर आपकी फोटो पहले से सेट है) या नई फोटो अपलोड करें।',
        'नीले बॉक्स को ड्रैग करके सफ़ेद काग़ज़ पर सेट करें और हैंडराइटिंग स्टाइल, स्याही का रंग और नीचे वाला सिग्नेचर चेक करें।',
        'स्पेक्टेटर को /ip लिंक दें — वह अपनी मर्ज़ी से InkPad, Notepad या Calculator कुछ भी चुन सकता है।',
        'उसकी चॉइस लाइव /inkpad पर दिखती रहेगी। लिखना रुकते ही (या Done / आपके "Save to Spectator Gallery" बटन से) फोटो बैकग्राउंड में चुपचाप सेव हो जाएगी।',
      ],
      tips: [
        'मैजिशियन वाले आइकन छुपाने/दिखाने के लिए /inkpad के हेडर पर ट्रिपल-टैप करें।',
        'Silent auto-save डिफ़ॉल्ट रूप से ON है — स्पेक्टेटर की स्क्रीन पर कोई सेव पॉपअप नहीं आता। Android Chrome में फोटो चुपचाप M01_*.jpg नाम से Gallery → Downloads में सेव होती है (Chrome में "Ask where to save files" OFF रखें)।',
        'मोबाइल ब्राउज़र वेबसाइट को गैलरी में अलग से नया फ़ोल्डर बनाने या iPhone Safari में चुपचाप Photos ऐप में सेव करने की अनुमति नहीं देते। iPhone पर चाहिए तो Settings में preview वाला ऑप्शन ऑन कर सकते हैं।',
        'आप 5 अलग-अलग फोटो (अलग कपड़े/जगह) पहले से सेव करके शो के पहले एक टैप में बदल सकते हैं।',
      ],
    },
  },
};
