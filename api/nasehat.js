import { getEnv, getLiveSnapshot, timeWib, todayWib } from './_lib/telegram.js';

function formatRupiah(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return 'Rp 0';
  return 'Rp ' + Math.round(num).toLocaleString('id-ID');
}

function buildRichFallbackAdvice(ctx) {
  const jam = timeWib();
  const h = Number(jam.split(':')[0] || new Date().getHours());
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const kaloriIn = Number(ctx.kaloriIn || 0);
  const kaloriOut = Number(ctx.kaloriOut || 0);
  const air = Number(ctx.air || 0);
  const wiridan = Number(ctx.wiridan || 0);
  const shalat = Number(ctx.shalat || 0);
  const murojaah = Number(ctx.murojaah || 0);
  const hp = Number(ctx.hp || 0);
  const tugas = Number(ctx.tugas || 0);
  const kampus = Number(ctx.kampus || 0);
  const ceramah = Number(ctx.ceramah || 0);
  const menulis = Number(ctx.menulis || 0);
  const english = Number(ctx.english || 0);
  const moodStatus = String(ctx.moodStatus || 'STABIL').toUpperCase();
  const moodScore = Number(ctx.moodScore || 0);
  const saldo = Number(ctx.saldo || 0);
  const pemasukan = Number(ctx.pemasukan || 0);
  const pengeluaran = Number(ctx.pengeluaran || 0);

  const fase =
    h >= 4 && h < 10 ? 'pagi emas' :
    h >= 10 && h < 15 ? 'siang produktif' :
    h >= 15 && h < 18 ? 'sore penentu' : 'malam refleksi';

  const evalList = [
    `📊 Evaluasi (${jam} WIB): Mood ${moodStatus}${moodScore ? ` (${moodScore})` : ''} — jamaah ${shalat}/7, murojaah ${murojaah}/3, air ${air}/8 gelas, energi masuk ${kaloriIn} kcal & terbakar ${kaloriOut} kcal, HP ${hp} mnt. Terus rawat progres kecil yang konsisten karena itulah pondasi kemenangan besar.`,
    `📊 Evaluasi Hari Ini: Dengan ${kaloriOut} kcal terbakar, wiridan ${wiridan.toLocaleString('id-ID')}x, serta english ${english} mnt, ritmemu sudah punya pondasi kuat. Tinggal rapikan celah kecil${air < 8 ? ' seperti tambah air minum' : ''}${hp >= 60 ? ' dan kurangi waktu HP' : ''} agar hari ini ditutup dengan kepala tegak.`,
  ];

  const fokusList = [];
  if (tugas > 0 || kampus > 0 || ceramah > 0) {
    fokusList.push(`🎯 Arahan Fokus (${fase}): Ada ${tugas} tugas, ${kampus} agenda kampus, dan ${ceramah} jadwal ceramah menanti. Jangan dikerjakan sekaligus—pilih satu yang paling berdampak, matikan distraksi 30 menit, dan tuntaskan sampai garis finis.`);
  } else {
    fokusList.push(`🎯 Arahan Fokus (${fase}): Daftar beban utamamu relatif lapang—manfaatkan ruang ini untuk karya bernilai tinggi: menulis buku ajar, membaca referensi bermutu, atau menyiapkan gagasan besar pekan depan.`);
  }
  if (air < 6) {
    fokusList.push(`🎯 Arahan Tubuh & Energi: Hidrasimu baru ${air}/8 gelas saat jam ${jam} WIB. Isi satu gelas air sekarang—pikiran tajam dan emosi stabil lahir dari tubuh yang terawat.`);
  }

  const keuanganList = [];
  if (pemasukan > 0 || pengeluaran > 0 || saldo !== 0) {
    const rasio = pemasukan > 0 ? Math.round((pengeluaran / pemasukan) * 100) : 0;
    keuanganList.push(
      `💰 Keuangan & Rezeki: Arus kas tercatat masuk ${formatRupiah(pemasukan)}, keluar ${formatRupiah(pengeluaran)}${saldo !== 0 ? `, saldo ${formatRupiah(saldo)}` : ''}. ${rasio > 80 ? 'Pengeluaran sudah cukup ketat—tahan belanja impulsif dan sisihkan dana darurat dulu.' : 'Jaga disiplin surplus ini dengan memisahkan pos sedekah, tabungan aset produktif, dan kebutuhan inti.'}`
    );
  } else {
    keuanganList.push(
      `💰 Keuangan & Rezeki: Catat setiap pengeluaran kecil hari ini tanpa malas. Rezeki yang diberkahi bukan hanya soal besarnya angka, melainkan seberapa sadar kamu mengarahkannya ke hal yang menumbuhkan masa depan dan manfaat.`
    );
    keuanganList.push(
      `💰 Keuangan & Rezeki: Evaluasi satu kebiasaan finansial yang diam-diam menguras dompet bulan ini. Alihkan nilainya untuk tabungan, investasi ilmu, atau sedekah yang melapangkan hati.`
    );
  }

  const kerjaList = [
    `💼 Pekerjaan & Karya: ${menulis > 0 ? `Progres menulismu (${menulis}) layak diteruskan!` : 'Luangkan minimal 20 menit untuk menulis satu paragraf bermakna hari ini.'} Ilmuwan dan pemimpin besar dibentuk oleh konsistensi harian di saat orang lain menunggu mood datang.`,
    `💼 Pekerjaan & Dakwah: ${ceramah > 0 ? `Siapkan satu cerita nyata dan satu pesan inti yang menyentuh untuk ${ceramah} jadwal ceramahmu—persiapan matang melahirkan wibawa.` : 'Rapikan satu urusan kampus atau kerja yang sempat tertunda; rasa lega setelah selesai jauh lebih nikmat daripada menunda.'}`,
  ];

  const asmaraList = [
    `❤️ Asmara & Relasi: Di tengah padatnya target, jangan lupa menyapa pasangan atau orang terdekat dengan kalimat hangat tanpa bicara soal kesibukan. Hati yang merasa dihargai akan menjadi tempat pulang paling menenangkan.`,
    `❤️ Asmara & Relasi: Hubungan yang sehat tidak selalu butuh hadiah besar—kadang cukup mendengarkan dengan ponsel diletakkan, tersenyum tulus, dan mengapresiasi hal kecil yang mereka lakukan hari ini.`,
    `❤️ Asmara & Relasi: Jaga kelembutan nada bicara meski pikiran sedang lelah. Orang yang paling kamu sayangi berhak menerima versi terbaik dirimu, bukan sisa tenagamu saja.`,
  ];

  const spiritualList = [
    `🕌 Spiritual & Hati: ${murojaah >= 3 ? `MasyaAllah, murojaah ${murojaah}/3 sudah terjaga!` : `Sempatkan murojaah meski setengah halaman sekarang.`} Dan ingat, wiridan ${wiridan.toLocaleString('id-ID')}x hari ini adalah benteng ketenangan batin di tengah dunia yang bising.`,
    `🕌 Spiritual & Hati: ${shalat >= 4 ? `Jamaahmu (${shalat}/7) sudah membanggakan—tutup hari dengan menyempurnakan yang tersisa.` : `Jadikan adzan berikutnya sebagai tombol reset hati; seberat apa pun agenda, Allah selalu melapangkan waktu orang yang mendahulukan-Nya.`}`,
  ];

  return [
    pick(evalList),
    pick(fokusList),
    pick(keuanganList),
    pick(kerjaList),
    pick(asmaraList),
    pick(spiritualList),
  ];
}

async function generateGeminiAdvices(ctx) {
  const apiKey = getEnv('GEMINI_API_KEY');
  if (!apiKey) return null;

  const jam = timeWib();
  const prompt = [
    'Kamu adalah Sahabat Mentor Eksekutif pribadi untuk Mas Fuqohak (akademisi/dosen, pendakwah, penulis, pembelajar disiplin).',
    'Gaya bahasa: Bahasa Indonesia hangat, dewasa, cerdas, jujur, tajam, dan benar-benar membangkitkan semangat (DILARANG bahasa robot kaku, DILARANG ramalan/zodiak).',
    `Waktu aktual: ${todayWib()} pukul ${jam} WIB.`,
    'Data nyata hari ini:',
    `- Mood: ${ctx.moodStatus || 'STABIL'} (skor ${ctx.moodScore || 0})`,
    `- Kalori masuk: ${ctx.kaloriIn || 0} kcal | Kalori keluar: ${ctx.kaloriOut || 0} kcal`,
    `- Hidrasi: ${ctx.air || 0}/8 gelas`,
    `- Wiridan: ${ctx.wiridan || 0} kali`,
    `- Shalat Jamaah: ${ctx.shalat || 0}/7 | Murojaah: ${ctx.murojaah || 0}/3`,
    `- Pemakaian HP: ${ctx.hp || 0}/120 menit`,
    `- Menulis: ${ctx.menulis || 0} | English: ${ctx.english || 0} menit`,
    `- Tugas tertunda: ${ctx.tugas || 0} | Agenda kampus: ${ctx.kampus || 0} | Jadwal ceramah: ${ctx.ceramah || 0}`,
    `- Keuangan: pemasukan ${formatRupiah(ctx.pemasukan)}, pengeluaran ${formatRupiah(ctx.pengeluaran)}, saldo ${formatRupiah(ctx.saldo)}`,
    'Kembalikan HANYA JSON array berisi tepat 6 string (tanpa markdown fence, tanpa teks lain). Setiap string maksimal 2 kalimat tajam & bermutu dengan awalan emoji + kategori:',
    '1. "📊 Evaluasi: ..." (evaluasi jujur & membanggakan seluruh kegiatan aktual hari ini)',
    '2. "🎯 Fokus Hari Ini: ..." (arahan taktis konkret untuk jam sekarang)',
    '3. "💰 Keuangan: ..." (arahan pengelolaan arus kas, rezeki halal, investasi ilmu/aset, atau tabungan)',
    '4. "💼 Pekerjaan & Karya: ..." (strategi tugas, kampus, menulis buku, dan persiapan ceramah)',
    '5. "❤️ Asmara & Relasi: ..." (nasehat hangat soal cinta, komunikasi, keluarga, dan kedekatan emosional yang dewasa)',
    '6. "🕌 Spiritual: ..." (pengingat hati, ibadah, istighfar, dan tawakkal yang menenangkan)',
  ].join('\n');

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.92,
            maxOutputTokens: 700,
            responseMimeType: 'application/json',
          },
        }),
      }
    );
    if (!resp.ok) return null;
    const json = await resp.json();
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((s) => String(s || '').trim()).filter((s) => s.length >= 20).slice(0, 6);
    }
  } catch (err) {
    console.warn('Gemini nasehat fallback:', err?.message || err);
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();

  let ctx = {};
  if (req.method === 'POST' && req.body && typeof req.body === 'object') {
    ctx = { ...req.body };
  }

  // Lengkapi dengan snapshot live dari Google Sheet bila data client kosong
  if (!ctx.kaloriIn && !ctx.shalat && !ctx.murojaah && !ctx.moodScore) {
    try {
      const snap = await getLiveSnapshot();
      ctx = {
        ...ctx,
        moodScore: ctx.moodScore || snap.moodScore,
        moodStatus: ctx.moodStatus || snap.moodStatus,
        kaloriIn: ctx.kaloriIn || snap.kaloriMasuk,
        kaloriOut: ctx.kaloriOut || snap.kaloriKeluar,
        air: ctx.air || snap.minum,
        wiridan: ctx.wiridan || snap.wiridTotal,
        hp: ctx.hp || snap.hpMinutes,
        tugas: ctx.tugas ?? snap.tugasCount,
        kampus: ctx.kampus ?? snap.kampusCount,
        ceramah: ctx.ceramah ?? snap.ceramahCount,
      };
    } catch {}
  }

  // 1) Utamakan Gemini AI langsung di server agar benar-benar tajam & personal
  const aiList = await generateGeminiAdvices(ctx);
  if (aiList && aiList.length >= 3) {
    return res.status(200).json({
      success: true,
      source: 'gemini',
      generatedAt: timeWib(),
      nasehat: aiList,
    });
  }

  // 2) Failsafe dinamis berbasis data nyata (6 dimensi: evaluasi, fokus, keuangan, pekerjaan, asmara, spiritual)
  return res.status(200).json({
    success: true,
    source: 'contextual',
    generatedAt: timeWib(),
    nasehat: buildRichFallbackAdvice(ctx),
  });
}
