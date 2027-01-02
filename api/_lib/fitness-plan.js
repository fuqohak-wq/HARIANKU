// Program latihan 7 hari FOKUS KELOMPOK OTOT + Rotasi 4 Minggu (Anti Bosan)
// Disesuaikan dengan alat Home Gym ONETWOFIT di rumah:
// Bench Press (Flat/Incline) + Barbel, High Pulley (Lat Pulldown),
// Low Pulley (Cable Row), Leg Developer (Extension/Curl), Preacher Pad, Dumbbell, Dip Bar, & Mini Stepper.
// Ramah sendi, fokus kolesterol & hidrasi (asam urat), dilengkapi kalkulasi kalori (MET) & manfaat/motivasi.

export const DEFAULT_WEIGHT_KG = 70;

export const MUSCLE_GROUPS = [
  { key: 'all', label: 'Semua' },
  { key: 'dada', label: 'Dada' },
  { key: 'punggung', label: 'Punggung' },
  { key: 'kaki', label: 'Kaki & Bokong' },
  { key: 'bahu', label: 'Bahu' },
  { key: 'bisep', label: 'Bisep' },
  { key: 'trisep', label: 'Trisep' },
  { key: 'perut', label: 'Perut / Core' },
  { key: 'kardio', label: 'Kardio' },
  { key: 'mobilitas', label: 'Pendinginan' },
];

export const WEEK_CYCLES = [
  {
    idx: 0,
    code: 'A',
    name: 'Minggu A — Fondasi & Teknik',
    shortName: 'Minggu A',
    theme: 'Gerakan bersih, kontrol stabil, dan membangun ritme konsisten',
    setsDelta: 0,
    repsNote: 'Standar 10–12 repetisi',
    restDelta: 0,
    metFactor: 1.0,
    tempoCue: 'Turun 2 dtk • Dorong/Tarik 1 dtk',
  },
  {
    idx: 1,
    code: 'B',
    name: 'Minggu B — Volume & Bakar Lemak',
    shortName: 'Minggu B',
    theme: 'Repetisi lebih padat & jeda singkat untuk metabolisme & kolesterol',
    setsDelta: 0,
    repsNote: 'Volume 12–15 repetisi (beban sedikit lebih ringan)',
    restDelta: -15,
    metFactor: 1.12,
    tempoCue: 'Ritme stabil • Jeda lebih singkat',
  },
  {
    idx: 2,
    code: 'C',
    name: 'Minggu C — Kekuatan & Tempo Lambat',
    shortName: 'Minggu C',
    theme: 'Fokus beban terkontrol & fase turun lambat untuk kekuatan otot',
    setsDelta: 1,
    repsNote: 'Kekuatan 8–10 repetisi (fokus teknik)',
    restDelta: 15,
    metFactor: 1.06,
    tempoCue: 'Turun 3 dtk • Tahan 1 dtk • Naik mantap',
  },
  {
    idx: 3,
    code: 'D',
    name: 'Minggu D — Variasi & Definisi',
    shortName: 'Minggu D',
    theme: 'Variasi sudut & gerakan alternatif agar otot tetap segar dan tidak bosan',
    setsDelta: 0,
    repsNote: 'Definisi 10–14 repetisi (fokus rasakan otot)',
    restDelta: -10,
    metFactor: 1.1,
    tempoCue: 'Kontraksi penuh 1–2 dtk di puncak',
  },
];

// Katalog lengkap seluruh latihan khusus ONETWOFIT & alat di rumah
export const EXERCISE_CATALOG = [
  // KARDIO & PEMANASAN
  {
    id: 'cat_step_warm',
    phase: 'Pemanasan',
    muscleGroup: 'kardio',
    name: 'Mini Stepper Warm-Up',
    station: 'Mini Stepper',
    image: '/fitness-assets/stepper_warmup.jpg',
    durationMin: 10,
    sets: 1,
    reps: '8 mnt stepper + 2 mnt putar sendi',
    restSec: 45,
    met: 5.5,
    muscles: 'Jantung, Kaki, Sendi Utama',
    setup: 'Letakkan mini stepper di permukaan rata. Pakai sepatu olahraga agar telapak & sendi aman.',
    steps: [
      'Melangkah santai bergantian kiri-kanan hingga tubuh hangat dan mulai berkeringat tipis.',
      'Akhiri dengan 2 menit putar bahu, siku, pinggul, dan pergelangan kaki.',
    ],
    breath: 'Tarik napas 2 langkah, hembuskan 2 langkah.',
    safetyTip: 'Jangan mengunci lutut di posisi paling bawah.',
  },
  {
    id: 'cat_step_interval',
    phase: 'Inti',
    muscleGroup: 'kardio',
    name: 'Interval Mini Stepper (Bakar Lemak)',
    station: 'Mini Stepper',
    image: '/fitness-assets/stepper_warmup.jpg',
    durationMin: 16,
    sets: 4,
    reps: '3 mnt cepat + 1 mnt santai',
    restSec: 45,
    met: 7.2,
    muscles: 'Jantung, Paha, Betis, Pembakaran Lemak',
    setup: 'Siapkan botol air putih tepat di samping stepper.',
    steps: [
      'Melangkah tempo agak cepat 3 menit sampai napas hangat tapi tetap terkendali.',
      'Turunkan ke 1 menit tempo lambat untuk pemulihan aktif.',
      'Ulangi 4 putaran penuh dan teguk air sedikit tiap jeda.',
    ],
    breath: 'Tarik lewat hidung, hembuskan lewat mulut.',
    safetyTip: 'Kurangi kecepatan jika sendi kaki terasa nyeri tajam.',
  },
  {
    id: 'cat_step_steady',
    phase: 'Inti',
    muscleGroup: 'kardio',
    name: 'Mini Stepper Tempo Stabil (Zone 2)',
    station: 'Mini Stepper',
    image: '/fitness-assets/stepper_warmup.jpg',
    durationMin: 18,
    sets: 1,
    reps: '18 menit ritme konstan sedang',
    restSec: 45,
    met: 6.0,
    muscles: 'Jantung, Kolesterol Burn, Stamina',
    setup: 'Nyalakan murottal atau audio favorit agar waktu terasa cepat.',
    steps: [
      'Pertahankan ritme konsisten sedang (masih sanggup bicara kalimat pendek).',
      'Jaga badan tegak dan bahu rileks sepanjang sesi.',
    ],
    breath: 'Ritme tenang dan stabil.',
    safetyTip: 'Pastikan lantai kering dari keringat.',
  },

  // DADA (CHEST)
  {
    id: 'cat_flat_barbell',
    phase: 'Inti',
    muscleGroup: 'dada',
    name: 'Flat Barbell Bench Press',
    station: 'Bench Datar + Barbel',
    image: '/fitness-assets/bench_press.jpg',
    durationMin: 14,
    sets: 4,
    reps: '8–12 repetisi',
    restSec: 90,
    met: 5.8,
    muscles: 'Dada Tengah, Bahu Depan, Trisep',
    setup: 'Atur sandaran bangku datar. Kunci kedua penjepit merah (red collar) dengan rapat!',
    steps: [
      'Berbaring dengan mata tepat di bawah palang barbel, kaki menapak mantap di lantai.',
      'Genggam sedikit lebih lebar dari bahu, siku membentuk sudut ~45°.',
      'Turunkan barbel perlahan ke dada tengah lalu dorong mantap ke atas.',
    ],
    breath: 'Tarik napas saat turun, hembuskan saat mendorong naik.',
    safetyTip: 'Jangan memantulkan barbel di dada.',
  },
  {
    id: 'cat_incline_barbell',
    phase: 'Inti',
    muscleGroup: 'dada',
    name: 'Incline Barbell Press (Dada Atas)',
    station: 'Bench Miring + Barbel',
    image: '/fitness-assets/bench_press.jpg',
    durationMin: 12,
    sets: 3,
    reps: '10–12 repetisi',
    restSec: 75,
    met: 5.6,
    muscles: 'Dada Atas, Bahu Depan',
    setup: 'Naikkan sandaran bangku ke sudut ±30°. Gunakan beban sedikit lebih ringan dari flat press.',
    steps: [
      'Duduk mantap dengan punggung rapat di bantalan.',
      'Turunkan barbel terkontrol ke dada atas (bawah tulang selangka).',
      'Dorong naik lurus stabil tanpa mengangkat pinggul.',
    ],
    breath: 'Tarik saat turun, hembuskan saat mendorong.',
    safetyTip: 'Jika bahu terasa tidak nyaman, kurangi sudut kemiringan bangku.',
  },
  {
    id: 'cat_db_chest_press',
    phase: 'Inti',
    muscleGroup: 'dada',
    name: 'Dumbbell Chest Press (Flat / Incline)',
    station: 'Bench + Dumbbell',
    image: '/fitness-assets/bench_press.jpg',
    durationMin: 11,
    sets: 3,
    reps: '10–12 repetisi',
    restSec: 75,
    met: 5.5,
    muscles: 'Dada Tengah/Atas, Stabilisasi Bahu',
    setup: 'Ambil sepasang dumbbell, duduk di ujung bangku lalu rebahkan badan perlahan.',
    steps: [
      'Pegang dumbbell di sisi dada dengan siku sudut ~45°.',
      'Dorong naik ke atas dada hingga kedua dumbbell hampir bertemu (jangan beradu keras).',
      'Turunkan perlahan sampai terasa regangan nyaman di dada.',
    ],
    breath: 'Hembuskan saat mendorong naik.',
    safetyTip: 'Bagus untuk menyeimbangkan kekuatan dada kiri dan kanan.',
  },
  {
    id: 'cat_db_fly',
    phase: 'Inti',
    muscleGroup: 'dada',
    name: 'Dumbbell Chest Fly (Pembentukan Dada)',
    station: 'Bench Datar + Dumbbell',
    image: '/fitness-assets/bench_press.jpg',
    durationMin: 10,
    sets: 3,
    reps: '12–15 repetisi beban ringan',
    restSec: 60,
    met: 4.8,
    muscles: 'Dada Bagian Dalam & Luar',
    setup: 'Pakai beban ringan agar bahu tetap aman dan fokus pada regangan dada.',
    steps: [
      'Rentangkan lengan ke samping dengan siku sedikit menekuk (seperti memeluk pohon besar).',
      'Buka perlahan sampai dada terasa meregang nyaman.',
      'Tarik kembali ke atas dada sambil meremas otot dada 1 detik.',
    ],
    breath: 'Tarik saat membuka, hembuskan saat merapatkan.',
    safetyTip: 'Jangan menurunkan tangan terlalu jauh di bawah garis bahu.',
  },

  // TRISEP (TRICEPS)
  {
    id: 'cat_tri_pushdown',
    phase: 'Inti',
    muscleGroup: 'trisep',
    name: 'High Pulley Tricep Pushdown',
    station: 'High Pulley',
    image: '/fitness-assets/tricep_pushdown.jpg',
    durationMin: 10,
    sets: 4,
    reps: '12–15 repetisi',
    restSec: 60,
    met: 4.6,
    muscles: 'Trisep (Lengan Belakang)',
    setup: 'Berdiri menghadap katrol atas, genggam palang atau tali.',
    steps: [
      'Tempelkan kedua siku rapat di sisi tubuh tanpa mengayun.',
      'Tekan pegangan lurus ke bawah hingga lengan lurus & trisep menegang.',
      'Tahan 1 detik di bawah lalu naikkan pelan hingga siku ~90°.',
    ],
    breath: 'Hembuskan saat menekan ke bawah.',
    safetyTip: 'Gunakan beban sedang agar siku tidak tersentak.',
  },
  {
    id: 'cat_tri_overhead',
    phase: 'Inti',
    muscleGroup: 'trisep',
    name: 'Overhead Dumbbell Tricep Extension',
    station: 'Bench + Dumbbell',
    image: '/fitness-assets/tricep_pushdown.jpg',
    durationMin: 9,
    sets: 3,
    reps: '12 repetisi',
    restSec: 60,
    met: 4.5,
    muscles: 'Trisep Kepala Panjang',
    setup: 'Duduk tegak di bangku memegang 1 dumbbell dengan kedua tangan.',
    steps: [
      'Angkat dumbbell di atas kepala dengan siku menghadap ke depan.',
      'Tekuk siku menurunkan beban terkontrol ke belakang kepala.',
      'Luruskan kembali ke atas sambil mengencangkan trisep.',
    ],
    breath: 'Tarik saat turun, hembuskan saat mendorong ke atas.',
    safetyTip: 'Jaga perut tetap kencang agar pinggang tidak melengkung.',
  },
  {
    id: 'cat_bench_dip',
    phase: 'Inti',
    muscleGroup: 'trisep',
    name: 'Bench Dip / Dip Bar Ringan',
    station: 'Bangku / Dip Bar',
    image: '/fitness-assets/tricep_pushdown.jpg',
    durationMin: 8,
    sets: 3,
    reps: '10–12 repetisi',
    restSec: 60,
    met: 5.0,
    muscles: 'Trisep, Dada Bawah, Bahu Depan',
    setup: 'Pegang tepi bangku/dip bar kuat-kuat; lutut ditekuk agar ramah sendi.',
    steps: [
      'Turunkan badan perlahan hingga siku menekuk ~90°.',
      'Dorong kembali ke atas hingga lengan hampir lurus.',
    ],
    breath: 'Hembuskan saat mendorong naik.',
    safetyTip: 'Hentikan jika bahu depan terasa tertarik tidak nyaman.',
  },

  // PUNGGUNG (BACK)
  {
    id: 'cat_lat_wide',
    phase: 'Inti',
    muscleGroup: 'punggung',
    name: 'Wide-Grip Lat Pulldown',
    station: 'High Pulley',
    image: '/fitness-assets/lat_pulldown.jpg',
    durationMin: 13,
    sets: 4,
    reps: '10–12 repetisi',
    restSec: 75,
    met: 5.3,
    muscles: 'Punggung Lebar (Lats), Bisep',
    setup: 'Duduk tegak menghadap tiang katrol atas.',
    steps: [
      'Genggam palang atas sedikit lebih lebar dari bahu.',
      'Busungkan dada sedikit, tarik palang ke dada atas sambil menjepit belikat.',
      'Tahan 1 detik lalu kembalikan ke atas perlahan.',
    ],
    breath: 'Hembuskan saat menarik turun.',
    safetyTip: 'Jangan menarik ke belakang leher.',
  },
  {
    id: 'cat_lat_reverse',
    phase: 'Inti',
    muscleGroup: 'punggung',
    name: 'Reverse-Grip Pulldown (Fokus Lats Bawah)',
    station: 'High Pulley',
    image: '/fitness-assets/lat_pulldown.jpg',
    durationMin: 11,
    sets: 3,
    reps: '10–12 repetisi',
    restSec: 75,
    met: 5.2,
    muscles: 'Punggung Bawah/Samping, Bisep',
    setup: 'Genggam palang selebar bahu dengan telapak tangan menghadap ke wajah.',
    steps: [
      'Tarik siku lurus turun rapat ke sisi rusuk.',
      'Remas punggung dan bisep di bawah 1 detik, lalu lepas pelan ke atas.',
    ],
    breath: 'Hembuskan saat menarik.',
    safetyTip: 'Jaga badan tegak tanpa mengayun ke belakang.',
  },
  {
    id: 'cat_cable_row',
    phase: 'Inti',
    muscleGroup: 'punggung',
    name: 'Seated Low Pulley Cable Row',
    station: 'Low Pulley',
    image: '/fitness-assets/cable_row.jpg',
    durationMin: 12,
    sets: 4,
    reps: '10–12 repetisi',
    restSec: 75,
    met: 5.4,
    muscles: 'Punggung Tengah (Rhomboid), Postur',
    setup: 'Pasang pegangan di katrol bawah, duduk tegak dengan lutut sedikit menekuk.',
    steps: [
      'Tarik pegangan lurus ke arah pusar.',
      'Rapatkan siku ke sisi badan dan jepit belikat 1 detik.',
      'Kembalikan terkontrol ke depan tanpa membungkukkan punggung.',
    ],
    breath: 'Hembuskan saat menarik ke perut.',
    safetyTip: 'Punggung harus selalu netral dan dada terbuka.',
  },
  {
    id: 'cat_db_row',
    phase: 'Inti',
    muscleGroup: 'punggung',
    name: 'One-Arm Dumbbell Row (Tumpuan Bangku)',
    station: 'Bangku + Dumbbell',
    image: '/fitness-assets/cable_row.jpg',
    durationMin: 12,
    sets: 3,
    reps: '10–12 repetisi / sisi',
    restSec: 60,
    met: 5.3,
    muscles: 'Lats, Punggung Tengah, Core',
    setup: 'Letakkan satu lutut & satu tangan di bangku datar sebagai tumpuan stabil.',
    steps: [
      'Tarik dumbbell lurus ke arah pinggul (bukan ke bahu).',
      'Tahan sejenak di atas lalu turunkan perlahan.',
      'Selesaikan satu sisi lalu ganti sisi lainnya.',
    ],
    breath: 'Hembuskan saat menarik naik.',
    safetyTip: 'Sangat baik memperbaiki ketidakseimbangan kiri-kanan punggung.',
  },

  // BISEP (BICEPS)
  {
    id: 'cat_preacher_curl',
    phase: 'Inti',
    muscleGroup: 'bisep',
    name: 'Preacher Pad Bicep Curl',
    station: 'Preacher Pad + Dumbbell',
    image: '/fitness-assets/preacher_curl.jpg',
    durationMin: 10,
    sets: 3,
    reps: '10–12 repetisi / lengan',
    restSec: 60,
    met: 4.5,
    muscles: 'Bisep (Puncak Lengan Depan)',
    setup: 'Tempelkan belakang lengan atas mantap di bantalan kecil preacher pad.',
    steps: [
      'Tekuk siku menarik beban naik hingga dekat bahu tanpa mengangkat ketiak dari bantalan.',
      'Turunkan perlahan 2–3 detik untuk regangan maksimal.',
    ],
    breath: 'Hembuskan saat mengangkat beban.',
    safetyTip: 'Jangan menjatuhkan beban lurus mendadak di bawah.',
  },
  {
    id: 'cat_hammer_curl',
    phase: 'Inti',
    muscleGroup: 'bisep',
    name: 'Standing Dumbbell Hammer Curl',
    station: 'Dumbbell',
    image: '/fitness-assets/preacher_curl.jpg',
    durationMin: 9,
    sets: 3,
    reps: '12 repetisi',
    restSec: 60,
    met: 4.6,
    muscles: 'Bisep Luar & Lengan Bawah',
    setup: 'Berdiri tegak memegang kedua dumbbell dengan telapak tangan saling berhadapan.',
    steps: [
      'Angkat dumbbell sambil menjaga siku menempel di samping badan.',
      'Remas 1 detik di atas lalu turunkan perlahan.',
    ],
    breath: 'Hembuskan saat naik.',
    safetyTip: 'Jaga pergelangan tangan tetap lurus.',
  },
  {
    id: 'cat_cable_curl',
    phase: 'Inti',
    muscleGroup: 'bisep',
    name: 'Low Pulley Cable Bicep Curl',
    station: 'Low Pulley',
    image: '/fitness-assets/preacher_curl.jpg',
    durationMin: 9,
    sets: 3,
    reps: '12–15 repetisi',
    restSec: 60,
    met: 4.5,
    muscles: 'Bisep (Tegangan Konstan)',
    setup: 'Pasang palang pendek/pegangan di katrol bawah, berdiri menghadap tiang.',
    steps: [
      'Kunci siku di samping tubuh lalu tarik palang naik ke depan dada.',
      'Turunkan perlahan tanpa melepas ketegangan kabel.',
    ],
    breath: 'Hembuskan saat menarik naik.',
    safetyTip: 'Jangan mengayunkan punggung bawah untuk membantu mengangkat.',
  },

  // KAKI & BOKONG (LEGS & GLUTES)
  {
    id: 'cat_leg_ext',
    phase: 'Inti',
    muscleGroup: 'kaki',
    name: 'Seated Leg Extension (Paha Depan)',
    station: 'Leg Developer Bangku',
    image: '/fitness-assets/leg_extension.jpg',
    durationMin: 12,
    sets: 4,
    reps: '12–15 repetisi',
    restSec: 75,
    met: 5.2,
    muscles: 'Paha Depan (Quadriceps)',
    setup: 'Duduk tegak, selipkan tulang kering di belakang bantalan busa depan.',
    steps: [
      'Luruskan kedua kaki ke depan dengan mulus tanpa menyentak.',
      'Tahan 1 detik penuh saat paha depan terasa mengencang.',
      'Turunkan beban kembali perlahan (2–3 detik).',
    ],
    breath: 'Hembuskan saat meluruskan kaki.',
    safetyTip: 'Berhenti jika muncul nyeri tajam di tempurung lutut.',
  },
  {
    id: 'cat_leg_curl',
    phase: 'Inti',
    muscleGroup: 'kaki',
    name: 'Lying Leg Curl (Paha Belakang)',
    station: 'Leg Developer Bangku',
    image: '/fitness-assets/leg_curl.jpg',
    durationMin: 12,
    sets: 4,
    reps: '12–15 repetisi',
    restSec: 75,
    met: 5.1,
    muscles: 'Paha Belakang (Hamstring) & Bokong',
    setup: 'Tengkurap nyaman di bangku dengan lutut di tepi bantalan, tumit di bawah busa.',
    steps: [
      'Pegang rangka bawah bangku agar pinggul tetap menempel.',
      'Tekuk lutut menarik tumit ke arah bokong secara mantap.',
      'Turunkan perlahan hingga hampir lurus.',
    ],
    breath: 'Hembuskan saat menekuk lutut.',
    safetyTip: 'Hindari mengangkat pinggul saat beban terasa berat.',
  },
  {
    id: 'cat_goblet_squat',
    phase: 'Inti',
    muscleGroup: 'kaki',
    name: 'Dumbbell Goblet Box Squat',
    station: 'Bangku + Dumbbell',
    image: '/fitness-assets/dumbbell_shoulder.jpg',
    durationMin: 12,
    sets: 3,
    reps: '10–12 repetisi',
    restSec: 75,
    met: 6.2,
    muscles: 'Paha, Bokong, Core',
    setup: 'Pegang 1 dumbbell vertikal di depan dada, berdiri tepat di depan ujung bangku.',
    steps: [
      'Buka kaki selebar bahu, jari kaki sedikit keluar.',
      'Turunkan bokong terkontrol sampai menyentuh ringan ujung bangku.',
      'Dorong lewat tumit untuk berdiri tegap.',
    ],
    breath: 'Tarik napas saat turun, hembuskan saat berdiri.',
    safetyTip: 'Bangku menjaga kedalaman aman untuk lutut & pinggang.',
  },
  {
    id: 'cat_calf_raise',
    phase: 'Inti',
    muscleGroup: 'kaki',
    name: 'Dumbbell Standing Calf Raise',
    station: 'Lantai / Pegangan Tiang',
    image: '/fitness-assets/stepper_warmup.jpg',
    durationMin: 8,
    sets: 3,
    reps: '15–20 repetisi',
    restSec: 45,
    met: 4.3,
    muscles: 'Betis & Stabilitas Pergelangan Kaki',
    setup: 'Berdiri dekat tiang/bangku untuk keseimbangan, pegang dumbbell ringan.',
    steps: [
      'Angkat tumit tinggi-tinggi ke atas bola kaki.',
      'Tahan 1 detik di puncak lalu turunkan perlahan.',
    ],
    breath: 'Teratur.',
    safetyTip: 'Bantu lancarkan aliran darah balik dari kaki bagian bawah.',
  },
  {
    id: 'cat_rdl_db',
    phase: 'Inti',
    muscleGroup: 'kaki',
    name: 'Dumbbell Romanian Deadlift (RDL)',
    station: 'Dumbbell',
    image: '/fitness-assets/leg_curl.jpg',
    durationMin: 10,
    sets: 3,
    reps: '10–12 repetisi',
    restSec: 75,
    met: 5.5,
    muscles: 'Hamstring, Bokong, Punggung Bawah',
    setup: 'Berdiri tegak memegang 2 dumbbell di depan paha.',
    steps: [
      'Tekuk lutut sedikit, dorong pinggul ke belakang sambil meluncurkan dumbbell dekat tulang kering.',
      'Hentikan di bawah lutut saat paha belakang terasa meregang, lalu dorong pinggul ke depan untuk berdiri.',
    ],
    breath: 'Tarik saat turun, hembuskan saat berdiri.',
    safetyTip: 'Punggung wajib tetap lurus — jangan membungkuk bulat.',
  },

  // BAHU (SHOULDERS)
  {
    id: 'cat_sh_press',
    phase: 'Inti',
    muscleGroup: 'bahu',
    name: 'Seated Dumbbell Shoulder Press',
    station: 'Bench + Dumbbell',
    image: '/fitness-assets/dumbbell_shoulder.jpg',
    durationMin: 12,
    sets: 4,
    reps: '10–12 repetisi',
    restSec: 75,
    met: 5.2,
    muscles: 'Bahu Depan & Tengah, Trisep',
    setup: 'Duduk tegak bersandar nyaman dengan sepasang dumbbell.',
    steps: [
      'Angkat dumbbell sejajar telinga, telapak menghadap depan.',
      'Dorong naik simetris ke atas kepala lalu turunkan terkontrol.',
    ],
    breath: 'Hembuskan saat mendorong naik.',
    safetyTip: 'Hindari melengkungkan punggung bawah berlebihan.',
  },
  {
    id: 'cat_lat_raise',
    phase: 'Inti',
    muscleGroup: 'bahu',
    name: 'Dumbbell Lateral Raise (Bahu Samping)',
    station: 'Dumbbell Ringan',
    image: '/fitness-assets/dumbbell_shoulder.jpg',
    durationMin: 10,
    sets: 3,
    reps: '12–15 repetisi beban ringan',
    restSec: 60,
    met: 4.5,
    muscles: 'Bahu Samping (Lateral Deltoid)',
    setup: 'Gunakan beban ringan agar bahu bekerja murni tanpa mengayun badan.',
    steps: [
      'Angkat kedua lengan ke samping hingga sejajar bahu (siku sedikit menekuk).',
      'Tahan 1 detik di atas lalu turunkan lambat 2 detik.',
    ],
    breath: 'Hembuskan saat mengangkat.',
    safetyTip: 'Jangan mengangkat lebih tinggi dari bahu bila sendi terasa sempit.',
  },
  {
    id: 'cat_face_pull',
    phase: 'Inti',
    muscleGroup: 'bahu',
    name: 'High Pulley Face Pull (Postur & Bahu Belakang)',
    station: 'High Pulley',
    image: '/fitness-assets/cable_row.jpg',
    durationMin: 10,
    sets: 3,
    reps: '15 repetisi ringan',
    restSec: 60,
    met: 4.4,
    muscles: 'Bahu Belakang, Belikat, Anti-Bungkuk',
    setup: 'Pasang pegangan tali/palang pendek di katrol atas setinggi wajah.',
    steps: [
      'Tarik pegangan ke arah kening/telinga sambil membuka siku keluar.',
      'Remas otot belikat & bahu belakang 1 detik lalu kembalikan pelan.',
    ],
    breath: 'Hembuskan saat menarik.',
    safetyTip: 'Sangat bagus untuk memperbaiki postur akibat sering mengetik atau menunduk.',
  },

  // PERUT / CORE
  {
    id: 'cat_plank',
    phase: 'Inti',
    muscleGroup: 'perut',
    name: 'Forearm Plank / Incline Bench Plank',
    station: 'Matras / Bangku',
    image: '/fitness-assets/cooldown_stretch.jpg',
    durationMin: 8,
    sets: 3,
    reps: '30–45 detik tahan / set',
    restSec: 45,
    met: 4.2,
    muscles: 'Perut Dalam (Core), Punggung Bawah',
    setup: 'Letakkan lengan bawah di matras (atau di tepi bangku jika ingin lebih ramah pinggang).',
    steps: [
      'Luruskan tubuh dari kepala sampai tumit seperti papan datar.',
      'Kencangkan perut dan bokong, bernapas pendek teratur.',
    ],
    breath: 'Jangan menahan napas selama plank!',
    safetyTip: 'Berhenti set jika pinggang mulai melengkung turun.',
  },
  {
    id: 'cat_cable_crunch',
    phase: 'Inti',
    muscleGroup: 'perut',
    name: 'Seated Bench Knee-Tuck / Dead Bug',
    station: 'Bangku / Matras',
    image: '/fitness-assets/cooldown_stretch.jpg',
    durationMin: 9,
    sets: 3,
    reps: '12–15 repetisi terkontrol',
    restSec: 45,
    met: 4.4,
    muscles: 'Perut Bawah & Atas, Stabilitas Pinggang',
    setup: 'Duduk di ujung bangku memegang rangka samping kuat-kuat.',
    steps: [
      'Condongkan punggung sedikit ke belakang sambil mengencangkan perut.',
      'Angkat kedua lutut ke arah dada secara mulus lalu luruskan pelan.',
    ],
    breath: 'Hembuskan saat menarik lutut ke dada.',
    safetyTip: 'Gerakan lambat agar tidak mengandalkan ayunan kaki.',
  },

  // PENDINGINAN & MOBILITAS
  {
    id: 'cat_cooldown',
    phase: 'Pendinginan',
    muscleGroup: 'mobilitas',
    name: 'Peregangan Fokus & Napas Dalam',
    station: 'Matras / Bangku',
    image: '/fitness-assets/cooldown_stretch.jpg',
    durationMin: 10,
    sets: 1,
    reps: '10 menit (tahan 30 dtk/gerakan)',
    restSec: 0,
    met: 2.5,
    muscles: 'Pemulihan Otot & Kelenturan Sendi',
    setup: 'Minum 1 gelas air putih sebelum meregangkan otot.',
    steps: [
      'Regangkan kelompok otot utama yang baru dilatih hari ini (30 detik per sisi).',
      'Tutup dengan 2 menit napas dalam: tarik 4 dtk, tahan 2 dtk, hembus 6 dtk.',
    ],
    breath: 'Dalam, pelan, dan rileks.',
    safetyTip: 'Tarik regangan secukupnya sampai nyaman, jangan sampai nyeri.',
  },
];

// Index cepat katalog berdasarkan ID
const CATALOG_MAP = new Map(EXERCISE_CATALOG.map((e) => [e.id, e]));

function buildFromCatalog(catalogId, override = {}) {
  const base = CATALOG_MAP.get(catalogId);
  if (!base) return null;
  return {
    ...base,
    ...override,
    catalogId: base.id,
    id: override.id || base.id,
  };
}

// Definisi 7 hari FOKUS KELOMPOK OTOT + variasi latihan antar minggu (Minggu A..D)
const BASE_WEEKLY_SPLIT = [
  {
    dayIdx: 0,
    dayName: 'Ahad',
    code: 'RECOVERY',
    title: 'Pemulihan Aktif & Mobilitas',
    primaryMuscles: ['Jantung Ringan', 'Sendi', 'Mobilitas'],
    avoidMuscles: ['Beban Berat (Istirahat Total)'],
    focus: 'Sirkulasi darah, bakar kolesterol ringan & pemulihan sendi',
    benefit: 'Membantu membuang sisa asam laktat & purin, melancarkan aliran darah ke otot yang baru bekerja sepekan, serta menjaga fleksibilitas sendi tanpa membuat tubuh kelelahan.',
    motivation: 'Istirahat aktif adalah bagian dari latihan juara. Beri tubuh waktu pulih hari ini supaya besok masuk minggu baru dengan tenaga penuh!',
    equipment: ['Mini Stepper', 'Low Pulley (ringan)', 'Matras / Bangku'],
    coachNote: 'Jaga intensitas tetap santai (bisa sambil mengobrol) dan minum air putih tiap jeda.',
    weekExerciseIds: [
      ['cat_step_warm', 'cat_step_steady', 'cat_face_pull', 'cat_plank', 'cat_cooldown'],
      ['cat_step_warm', 'cat_step_interval', 'cat_cable_row', 'cat_cable_crunch', 'cat_cooldown'],
      ['cat_step_warm', 'cat_step_steady', 'cat_lat_wide', 'cat_plank', 'cat_cooldown'],
      ['cat_step_warm', 'cat_step_interval', 'cat_face_pull', 'cat_calf_raise', 'cat_cooldown'],
    ],
  },
  {
    dayIdx: 1,
    dayName: 'Senin',
    code: 'DADA+TRI',
    title: 'Fokus Dada & Trisep',
    primaryMuscles: ['Dada Tengah & Atas', 'Trisep'],
    avoidMuscles: ['Kaki', 'Punggung'],
    focus: 'Membentuk kekuatan dorong tubuh atas, dada bidang & lengan belakang kencang',
    benefit: 'Melatih dada & trisep meningkatkan kekuatan gerak mendorong sehari-hari, memperbaiki postur dada terbuka, serta memacu pembakaran kalori tubuh atas tanpa membebani kaki.',
    motivation: 'Jangan tunggu semangat baru mulai — mulai saja pemanasan 5 menit pertama. Senin yang kuat membentuk konsistensi seminggu penuh!',
    equipment: ['Mini Stepper', 'Bench + Barbel', 'Dumbbell', 'High Pulley'],
    coachNote: 'Fokus kontrol saat menurunkan beban ke dada dan pastikan red collar barbel terkunci rapat.',
    weekExerciseIds: [
      ['cat_step_warm', 'cat_flat_barbell', 'cat_incline_barbell', 'cat_db_fly', 'cat_tri_pushdown', 'cat_cooldown'],
      ['cat_step_warm', 'cat_db_chest_press', 'cat_incline_barbell', 'cat_db_fly', 'cat_tri_overhead', 'cat_cooldown'],
      ['cat_step_warm', 'cat_flat_barbell', 'cat_db_chest_press', 'cat_tri_pushdown', 'cat_bench_dip', 'cat_cooldown'],
      ['cat_step_warm', 'cat_incline_barbell', 'cat_db_fly', 'cat_bench_dip', 'cat_tri_overhead', 'cat_cooldown'],
    ],
  },
  {
    dayIdx: 2,
    dayName: 'Selasa',
    code: 'PUNGGUNG',
    title: 'Fokus Punggung & Bisep',
    primaryMuscles: ['Punggung Lebar (Lats)', 'Punggung Tengah', 'Bisep'],
    avoidMuscles: ['Dada', 'Trisep', 'Kaki'],
    focus: 'Menegakkan postur anti-bungkuk, memperkuat punggung & lengan depan',
    benefit: 'Melatih punggung menyeimbangkan tarikan otot dada supaya bahu tidak membungkuk saat duduk/bekerja lama, sekaligus menguatkan genggaman dan lengan depan.',
    motivation: 'Dada dan trisepmu sedang istirahat membangun otot hari ini — giliran punggung yang bersinar. Tarik dengan siku, rasakan badan makin tegap!',
    equipment: ['Mini Stepper', 'High Pulley', 'Low Pulley', 'Preacher Pad + Dumbbell'],
    coachNote: 'Bayangkan menarik menggunakan siku (bukan cuma jari tangan) agar otot punggung bekerja maksimal.',
    weekExerciseIds: [
      ['cat_step_warm', 'cat_lat_wide', 'cat_cable_row', 'cat_preacher_curl', 'cat_hammer_curl', 'cat_cooldown'],
      ['cat_step_warm', 'cat_lat_reverse', 'cat_db_row', 'cat_cable_curl', 'cat_hammer_curl', 'cat_cooldown'],
      ['cat_step_warm', 'cat_lat_wide', 'cat_db_row', 'cat_preacher_curl', 'cat_cable_curl', 'cat_cooldown'],
      ['cat_step_warm', 'cat_lat_reverse', 'cat_cable_row', 'cat_face_pull', 'cat_preacher_curl', 'cat_cooldown'],
    ],
  },
  {
    dayIdx: 3,
    dayName: 'Rabu',
    code: 'KAKI',
    title: 'Fokus Kaki & Bokong',
    primaryMuscles: ['Paha Depan', 'Paha Belakang', 'Bokong', 'Betis'],
    avoidMuscles: ['Dada', 'Punggung', 'Lengan'],
    focus: 'Otot terbesar tubuh: pembakaran kalori & pengendali kolesterol paling efektif',
    benefit: 'Otot kaki menyimpan jaringan otot terbesar di tubuh — melatihnya langsung meningkatkan sensitivitas insulin, menekan kolesterol jahat, dan melindungi sendi lutut jangka panjang.',
    motivation: 'Hari kaki memang terasa paling menantang, tapi justru di sinilah kalori terbakar paling besar. Selesaikan pelan-pelan, setiap repetisi sangat bernilai!',
    equipment: ['Mini Stepper', 'Leg Developer', 'Bangku + Dumbbell'],
    coachNote: 'Pastikan lutut & engkel sudah hangat dulu. Jika terasa kaku, kurangi beban dan fokus gerakan mulus.',
    weekExerciseIds: [
      ['cat_step_warm', 'cat_leg_ext', 'cat_leg_curl', 'cat_goblet_squat', 'cat_calf_raise', 'cat_cooldown'],
      ['cat_step_warm', 'cat_goblet_squat', 'cat_leg_ext', 'cat_rdl_db', 'cat_calf_raise', 'cat_cooldown'],
      ['cat_step_warm', 'cat_leg_ext', 'cat_leg_curl', 'cat_rdl_db', 'cat_goblet_squat', 'cat_cooldown'],
      ['cat_step_warm', 'cat_leg_curl', 'cat_leg_ext', 'cat_goblet_squat', 'cat_calf_raise', 'cat_cooldown'],
    ],
  },
  {
    dayIdx: 4,
    dayName: 'Kamis',
    code: 'BAHU+CORE',
    title: 'Fokus Bahu & Perut (Core)',
    primaryMuscles: ['Bahu Depan/Samping/Belakang', 'Perut / Core'],
    avoidMuscles: ['Kaki', 'Dada Berat'],
    focus: 'Bahu bidang proporsional, perut stabil & tulang belakang terlindungi',
    benefit: 'Bahu kuat membuat postur tampak gagah dan bebas pegal di leher, sementara perut/core yang kokoh menjadi sabuk alami pelindung pinggang saat beraktivitas.',
    motivation: 'Sudah separuh pekan berlalu! Konsistensi tidak butuh sempurna — cukup hadir hari ini, selesaikan satu set demi satu set.',
    equipment: ['Mini Stepper', 'Bench + Dumbbell', 'High Pulley', 'Matras'],
    coachNote: 'Gunakan beban sedang-ringan untuk bahu samping dan jangan menahan napas saat plank.',
    weekExerciseIds: [
      ['cat_step_warm', 'cat_sh_press', 'cat_lat_raise', 'cat_face_pull', 'cat_plank', 'cat_cooldown'],
      ['cat_step_warm', 'cat_sh_press', 'cat_face_pull', 'cat_lat_raise', 'cat_cable_crunch', 'cat_cooldown'],
      ['cat_step_warm', 'cat_sh_press', 'cat_lat_raise', 'cat_plank', 'cat_cable_crunch', 'cat_cooldown'],
      ['cat_step_warm', 'cat_face_pull', 'cat_sh_press', 'cat_lat_raise', 'cat_plank', 'cat_cooldown'],
    ],
  },
  {
    dayIdx: 5,
    dayName: 'Jumat',
    code: 'KARDIO+ARM',
    title: 'Fokus Kardio Bakar Lemak & Lengan',
    primaryMuscles: ['Jantung & Paru', 'Bisep', 'Trisep'],
    avoidMuscles: ['Dada Berat', 'Kaki Berat'],
    focus: 'Menurunkan kolesterol & gula darah sekaligus mengencangkan lengan',
    benefit: 'Kombinasi kardio mini stepper terukur dan latihan isolasi lengan membantu membakar lemak darah (kolesterol/trigliserida) serta memberi rasa segar tanpa mengganggu pemulihan otot besar.',
    motivation: 'Jumat berkah! Investasikan 1 jam merawat badan sebagai wujud syukur atas kesehatan. Rasakan badan lebih ringan dan pikiran lebih jernih.',
    equipment: ['Mini Stepper', 'High Pulley', 'Preacher Pad + Dumbbell'],
    coachNote: 'Minum 1–2 gelas air putih selama dan sesudah sesi agar ginjal & kadar asam urat tetap terjaga.',
    weekExerciseIds: [
      ['cat_step_warm', 'cat_step_interval', 'cat_preacher_curl', 'cat_tri_pushdown', 'cat_cooldown'],
      ['cat_step_warm', 'cat_step_steady', 'cat_hammer_curl', 'cat_tri_overhead', 'cat_cooldown'],
      ['cat_step_warm', 'cat_step_interval', 'cat_cable_curl', 'cat_bench_dip', 'cat_cooldown'],
      ['cat_step_warm', 'cat_step_steady', 'cat_preacher_curl', 'cat_tri_pushdown', 'cat_cooldown'],
    ],
  },
  {
    dayIdx: 6,
    dayName: 'Sabtu',
    code: 'ATAS',
    title: 'Fokus Tubuh Atas & Core (Definisi)',
    primaryMuscles: ['Dada Atas', 'Punggung', 'Bahu', 'Core'],
    avoidMuscles: ['Kaki Berat (Pemulihan)'],
    focus: 'Menyempurnakan otot atas yang sudah pulih sejak awal minggu',
    benefit: 'Dada, punggung, dan bahu yang sudah beristirahat 2–4 hari siap menerima rangsangan ringan-sedang tambahan untuk hasil kekuatan dan bentuk tubuh yang lebih seimbang.',
    motivation: 'Akhiri pekan kerja dengan kemenangan! Kamu yang rutin bergerak hari ini akan berterima kasih pada diri sendiri sebulan ke depan.',
    equipment: ['Mini Stepper', 'Bench + Dumbbell', 'High Pulley', 'Low Pulley'],
    coachNote: 'Pilih variasi gerakan yang terasa paling nyaman di sendi dan utamakan teknik rapi.',
    weekExerciseIds: [
      ['cat_step_warm', 'cat_db_chest_press', 'cat_lat_wide', 'cat_cable_row', 'cat_cable_crunch', 'cat_cooldown'],
      ['cat_step_warm', 'cat_incline_barbell', 'cat_db_row', 'cat_face_pull', 'cat_plank', 'cat_cooldown'],
      ['cat_step_warm', 'cat_flat_barbell', 'cat_lat_reverse', 'cat_sh_press', 'cat_cable_crunch', 'cat_cooldown'],
      ['cat_step_warm', 'cat_db_fly', 'cat_cable_row', 'cat_lat_raise', 'cat_plank', 'cat_cooldown'],
    ],
  },
];

export function getWibDayIndex(dateObj = new Date()) {
  const wd = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
  }).format(dateObj);
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[wd] ?? 1;
}

export function getWibWeekNumber(dateObj = new Date()) {
  // Format tanggal WIB ke YYYY-MM-DD lalu hitung ISO week number
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dateObj).split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

export function getCurrentCycleIndex(dateObj = new Date()) {
  const weekNum = getWibWeekNumber(dateObj);
  return Math.abs(weekNum - 1) % WEEK_CYCLES.length;
}

export function calculateExerciseCalories(ex, weightKg = DEFAULT_WEIGHT_KG, metFactor = 1.0) {
  const w = Math.max(35, Math.min(200, Number(weightKg) || DEFAULT_WEIGHT_KG));
  const dur = Math.max(1, Number(ex?.durationMin) || 5);
  const met = Math.max(1.8, Math.min(12, Number(ex?.met) || 4.8)) * (Number(metFactor) || 1.0);
  // Rumus ilmiah: Kalori = MET × 3.5 × BB(kg) / 200 × durasi(menit)
  return Math.max(1, Math.round((met * 3.5 * w / 200) * dur));
}

export function calculatePlanCalories(exercises, weightKg = DEFAULT_WEIGHT_KG, metFactor = 1.0) {
  const list = Array.isArray(exercises) ? exercises : [];
  return list.reduce((sum, ex) => sum + calculateExerciseCalories(ex, weightKg, metFactor), 0);
}

function applyCycleToExercise(ex, cycle, dayIdx) {
  if (!ex || ex.phase === 'Pemanasan' || ex.phase === 'Pendinginan') {
    return { ...ex, id: `${dayIdx}_${cycle.code}_${ex.id}` };
  }
  const sets = Math.max(1, (Number(ex.sets) || 3) + cycle.setsDelta);
  const restSec = ex.restSec > 0 ? Math.max(30, Number(ex.restSec) + cycle.restDelta) : 0;
  return {
    ...ex,
    id: `${dayIdx}_${cycle.code}_${ex.id}`,
    sets,
    restSec,
    reps: cycle.idx === 0 ? ex.reps : `${ex.reps} • ${cycle.tempoCue}`,
  };
}

export function buildDefaultPlan(dayIdx, cycleIdx = getCurrentCycleIndex(), weightKg = DEFAULT_WEIGHT_KG) {
  const normDay = Number.isFinite(Number(dayIdx)) && Number(dayIdx) >= 0 && Number(dayIdx) <= 6
    ? Number(dayIdx)
    : getWibDayIndex();
  const normCycle = Number.isFinite(Number(cycleIdx)) && Number(cycleIdx) >= 0 && Number(cycleIdx) < WEEK_CYCLES.length
    ? Number(cycleIdx)
    : getCurrentCycleIndex();
  const base = BASE_WEEKLY_SPLIT.find((p) => p.dayIdx === normDay) || BASE_WEEKLY_SPLIT[1];
  const cycle = WEEK_CYCLES[normCycle] || WEEK_CYCLES[0];
  const rawIds = base.weekExerciseIds[normCycle] || base.weekExerciseIds[0];

  const exercises = rawIds
    .map((catId) => buildFromCatalog(catId))
    .filter(Boolean)
    .map((ex) => applyCycleToExercise(ex, cycle, normDay));

  const totalMinutes = exercises.reduce((s, e) => s + (Number(e.durationMin) || 0), 0);
  const estCalories = calculatePlanCalories(exercises, weightKg, cycle.metFactor);

  return {
    dayIdx: base.dayIdx,
    dayName: base.dayName,
    code: base.code,
    title: base.title,
    primaryMuscles: base.primaryMuscles,
    avoidMuscles: base.avoidMuscles,
    focus: base.focus,
    benefit: base.benefit,
    motivation: base.motivation,
    equipment: base.equipment,
    coachNote: base.coachNote,
    cycleIdx: cycle.idx,
    cycleCode: cycle.code,
    cycleName: cycle.name,
    cycleShort: cycle.shortName,
    cycleTheme: cycle.theme,
    tempoCue: cycle.tempoCue,
    metFactor: cycle.metFactor,
    weightKg: Math.max(35, Math.min(200, Number(weightKg) || DEFAULT_WEIGHT_KG)),
    totalMinutes,
    estCalories,
    exercises,
  };
}

// Normalisasi config kustom pengguna (aman untuk validasi server & client)
export function sanitizeFitnessConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const weightKg = Math.max(35, Math.min(200, Math.round(Number(src.weightKg) || DEFAULT_WEIGHT_KG)));
  const weekOverrideRaw = src.weekOverride;
  const weekOverride = (weekOverrideRaw === 'auto' || weekOverrideRaw === undefined || weekOverrideRaw === null || weekOverrideRaw === '')
    ? 'auto'
    : Math.max(0, Math.min(WEEK_CYCLES.length - 1, parseInt(weekOverrideRaw, 10) || 0));

  const disabledIds = Array.isArray(src.disabledIds)
    ? [...new Set(src.disabledIds.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 100)
    : [];

  const customExercises = Array.isArray(src.customExercises)
    ? src.customExercises.slice(0, 60).map((ex, i) => ({
        id: String(ex?.id || `custom_${Date.now()}_${i}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) || `custom_${i}`,
        catalogId: String(ex?.catalogId || ex?.id || '').slice(0, 60),
        phase: ['Pemanasan', 'Inti', 'Pendinginan'].includes(ex?.phase) ? ex.phase : 'Inti',
        muscleGroup: MUSCLE_GROUPS.some((g) => g.key === ex?.muscleGroup) ? ex.muscleGroup : 'dada',
        name: String(ex?.name || 'Latihan Kustom').trim().slice(0, 80),
        station: String(ex?.station || 'Home Gym').trim().slice(0, 60),
        image: String(ex?.image || '/fitness-assets/bench_press.jpg').startsWith('/fitness-assets/')
          ? String(ex.image)
          : '/fitness-assets/bench_press.jpg',
        durationMin: Math.max(2, Math.min(45, Math.round(Number(ex?.durationMin) || 10))),
        sets: Math.max(1, Math.min(10, Math.round(Number(ex?.sets) || 3))),
        reps: String(ex?.reps || '10–12 repetisi').trim().slice(0, 80),
        restSec: Math.max(0, Math.min(240, Math.round(Number(ex?.restSec) || 60))),
        met: Math.max(2.0, Math.min(12.0, Number(ex?.met) || 5.0)),
        muscles: String(ex?.muscles || 'Otot Target').trim().slice(0, 80),
        setup: String(ex?.setup || 'Atur posisi alat dengan aman sebelum memulai.').trim().slice(0, 220),
        steps: Array.isArray(ex?.steps) && ex.steps.length
          ? ex.steps.slice(0, 6).map((s) => String(s || '').trim().slice(0, 200)).filter(Boolean)
          : ['Lakukan gerakan terkontrol sesuai teknik yang aman.'],
        breath: String(ex?.breath || 'Hembuskan saat mengeluarkan tenaga.').trim().slice(0, 120),
        safetyTip: String(ex?.safetyTip || 'Utamakan teknik rapi dibanding beban berat.').trim().slice(0, 180),
        isCustom: true,
      }))
    : [];

  // Override per hari: array ID latihan (urutan kustom untuk hari tsb)
  const dayExerciseOrders = {};
  if (src.dayExerciseOrders && typeof src.dayExerciseOrders === 'object') {
    for (let d = 0; d <= 6; d++) {
      const k = String(d);
      if (Array.isArray(src.dayExerciseOrders[k])) {
        dayExerciseOrders[k] = [...new Set(src.dayExerciseOrders[k].map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 20);
      }
    }
  }

  // Override field untuk latihan katalog (misal user koreksi durasi/sets/reps/rest/nama)
  const exerciseEdits = {};
  if (src.exerciseEdits && typeof src.exerciseEdits === 'object') {
    Object.keys(src.exerciseEdits).slice(0, 100).forEach((id) => {
      const ed = src.exerciseEdits[id];
      if (!ed || typeof ed !== 'object') return;
      const cleanId = String(id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
      if (!cleanId) return;
      const patch = {};
      if (ed.name !== undefined) patch.name = String(ed.name).trim().slice(0, 80);
      if (ed.station !== undefined) patch.station = String(ed.station).trim().slice(0, 60);
      if (ed.reps !== undefined) patch.reps = String(ed.reps).trim().slice(0, 80);
      if (ed.durationMin !== undefined) patch.durationMin = Math.max(2, Math.min(45, Math.round(Number(ed.durationMin) || 10)));
      if (ed.sets !== undefined) patch.sets = Math.max(1, Math.min(10, Math.round(Number(ed.sets) || 3)));
      if (ed.restSec !== undefined) patch.restSec = Math.max(0, Math.min(240, Math.round(Number(ed.restSec) || 60)));
      if (ed.met !== undefined) patch.met = Math.max(2.0, Math.min(12.0, Number(ed.met) || 5.0));
      if (ed.setup !== undefined) patch.setup = String(ed.setup).trim().slice(0, 220);
      if (ed.safetyTip !== undefined) patch.safetyTip = String(ed.safetyTip).trim().slice(0, 180);
      if (Array.isArray(ed.steps) && ed.steps.length) {
        patch.steps = ed.steps.slice(0, 6).map((s) => String(s || '').trim().slice(0, 200)).filter(Boolean);
      }
      exerciseEdits[cleanId] = patch;
    });
  }

  return {
    weightKg,
    weekOverride,
    disabledIds,
    customExercises,
    dayExerciseOrders,
    exerciseEdits,
    updatedAt: Number(src.updatedAt) || Date.now(),
  };
}

// Resolve plan efektif berdasarkan hari + siklus minggu + kustomisasi user
export function resolveEffectiveFitnessPlan({ dayIdx, cycleIdx, config } = {}) {
  const cfg = sanitizeFitnessConfig(config);
  const effCycleIdx = cycleIdx !== undefined && cycleIdx !== null
    ? Math.max(0, Math.min(WEEK_CYCLES.length - 1, Number(cycleIdx) || 0))
    : (cfg.weekOverride === 'auto' ? getCurrentCycleIndex() : cfg.weekOverride);

  const plan = buildDefaultPlan(dayIdx, effCycleIdx, cfg.weightKg);
  const cycle = WEEK_CYCLES[effCycleIdx] || WEEK_CYCLES[0];
  const disabledSet = new Set(cfg.disabledIds);
  const customMap = new Map(cfg.customExercises.map((e) => [e.id, e]));

  const lookupExerciseByCatalogOrCustomId = (anyId) => {
    if (customMap.has(anyId)) {
      const ex = customMap.get(anyId);
      const edit = cfg.exerciseEdits[anyId] || {};
      return { ...ex, ...edit, catalogId: ex.id, id: `${plan.dayIdx}_${cycle.code}_${ex.id}` };
    }
    const base = CATALOG_MAP.get(anyId);
    if (!base) return null;
    const edit = cfg.exerciseEdits[anyId] || {};
    const merged = { ...base, ...edit };
    return applyCycleToExercise({ ...merged, catalogId: base.id }, cycle, plan.dayIdx);
  };

  // Jika user sudah menyusun daftar/urutan kustom untuk hari ini
  const orderIds = cfg.dayExerciseOrders[String(plan.dayIdx)];
  let resolvedList;
  if (Array.isArray(orderIds) && orderIds.length > 0) {
    resolvedList = orderIds.map(lookupExerciseByCatalogOrCustomId).filter(Boolean);
  } else {
    resolvedList = plan.exercises.map((ex) => {
      const catId = ex.catalogId || ex.id;
      const edit = cfg.exerciseEdits[catId] || {};
      return { ...ex, ...edit };
    });
  }

  // Tandai mana yang di-nonaktifkan / dianggap tidak cocok
  const allDayExercises = resolvedList.map((ex) => {
    const catId = ex.catalogId || ex.id;
    const disabled = disabledSet.has(catId);
    const estCalories = calculateExerciseCalories(ex, cfg.weightKg, cycle.metFactor);
    return { ...ex, catalogId: catId, disabled, estCalories };
  });

  const activeExercises = allDayExercises.filter((ex) => !ex.disabled);
  const finalExercises = activeExercises.length > 0 ? activeExercises : allDayExercises;
  const totalMinutes = finalExercises.reduce((s, e) => s + (Number(e.durationMin) || 0), 0);
  const estCalories = finalExercises.reduce((s, e) => s + (Number(e.estCalories) || 0), 0);

  return {
    ...plan,
    exercises: finalExercises,
    allDayExercises,
    totalMinutes,
    estCalories,
    isCustomized: Boolean(
      (Array.isArray(orderIds) && orderIds.length > 0) ||
      cfg.disabledIds.length > 0 ||
      Object.keys(cfg.exerciseEdits).length > 0 ||
      cfg.customExercises.length > 0
    ),
  };
}

// Daftar ringkasan 7 hari untuk kompatibilitas backward & switcher
export const FITNESS_PLANS = BASE_WEEKLY_SPLIT.map((b) => buildDefaultPlan(b.dayIdx, 0, DEFAULT_WEIGHT_KG));

export function getFitnessPlanByDay(dayIdx, config = null, cycleIdx = undefined) {
  if (config) {
    return resolveEffectiveFitnessPlan({ dayIdx, cycleIdx, config });
  }
  return buildDefaultPlan(dayIdx, cycleIdx, DEFAULT_WEIGHT_KG);
}

export function formatFitnessGuideTelegram(plan, appUrl = '') {
  const lines = [
    `🏋️ *JADWAL FITNESS ${plan.dayName.toUpperCase()} — ${plan.cycleShort || 'Minggu A'}*`,
    `━━━━━━━━━━━━━━━━━━`,
    `🔥 *${plan.title}*`,
    `💪 Otot Fokus: *${(plan.primaryMuscles || []).join(', ')}*`,
    `🛑 Otot Istirahat: _${(plan.avoidMuscles || []).join(', ')}_`,
    `⏱️ Durasi: *${plan.totalMinutes} menit*  •  Estimasi *~${plan.estCalories} kkal keluar*`,
    `🔄 Rotasi: _${plan.cycleName || 'Minggu A — Fondasi & Teknik'}_`,
    ``,
    `✨ *Manfaat Hari Ini:*`,
    `${plan.benefit || plan.focus}`,
    ``,
    `🔥 *Motivasi:* _"${plan.motivation || plan.coachNote}"_`,
    ``,
    `📋 *URUTAN LATIHAN & PANDUAN:*`,
  ];

  plan.exercises.forEach((ex, i) => {
    lines.push(
      `${i + 1}. *${ex.name}* _(${ex.durationMin} mnt • ~${ex.estCalories || calculateExerciseCalories(ex, plan.weightKg, plan.metFactor)} kkal)_`,
      `   ↳ ${ex.sets} set × ${ex.reps}${ex.restSec ? ` • Istirahat ${ex.restSec} dtk` : ''}`,
      `   ↳ _Alat: ${ex.station} | ${ex.steps[0]}_`
    );
  });

  lines.push(
    ``,
    `💧 *Catatan Pelatih:* ${plan.coachNote}`,
    `━━━━━━━━━━━━━━━━━━`,
    `📲 Selesai latihan nanti kalori otomatis dihitung & dikirim ke *KALORI KELUAR* di Google Sheet!`
  );

  if (appUrl) {
    lines.push(`🔗 Timer Suara Headset & Atur Latihan: ${appUrl.replace(/\/+$/, '')}/fitness.html?day=${plan.dayIdx}`);
  }
  return lines.join('\n');
}
