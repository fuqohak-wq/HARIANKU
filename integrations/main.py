import os
import re
import json
import shutil
import time
import difflib
import urllib.parse
import requests
import uvicorn
from fastapi import FastAPI, UploadFile, File, BackgroundTasks, Form
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

GSCRIPT_URL = os.environ.get(
    "GSCRIPT_URL",
    "https://script.google.com/macros/s/AKfycbzFmHspd31V3Kh1W3dO9x4ncQ81v-2y_04UdUpnKqttF3xLE6tBpfVx1wTI2eO5-12y/exec",
)
# Opsional: isi env var ROUTINE_SYNC_URL di Hugging Face Space ke https://<domain-vercel>/api/sync-murojaah
ROUTINE_SYNC_URL = os.environ.get("ROUTINE_SYNC_URL", "").strip()
CHUNKS_DIR = "temp_chunks"
os.makedirs(CHUNKS_DIR, exist_ok=True)

SURAH_NAMES_ID = {
    1: "Al-Fatihah", 2: "Al-Baqarah", 3: "Ali Imran", 4: "An-Nisa", 5: "Al-Maidah", 6: "Al-An'am",
    7: "Al-A'raf", 8: "Al-Anfal", 9: "At-Taubah", 10: "Yunus", 11: "Hud", 12: "Yusuf",
    13: "Ar-Ra'd", 14: "Ibrahim", 15: "Al-Hijr", 16: "An-Nahl", 17: "Al-Isra", 18: "Al-Kahfi",
    19: "Maryam", 20: "Taha", 21: "Al-Anbiya", 22: "Al-Hajj", 23: "Al-Mu'minun", 24: "An-Nur",
    25: "Al-Furqan", 26: "Asy-Syu'ara", 27: "An-Naml", 28: "Al-Qasas", 29: "Al-Ankabut", 30: "Ar-Rum",
    31: "Luqman", 32: "As-Sajdah", 33: "Al-Ahzab", 34: "Saba", 35: "Fatir", 36: "Yasin",
    37: "As-Saffat", 38: "Sad", 39: "Az-Zumar", 40: "Ghafir", 41: "Fussilat", 42: "Asy-Syura",
    43: "Az-Zukhruf", 44: "Ad-Dukhan", 45: "Al-Jasiyah", 46: "Al-Ahqaf", 47: "Muhammad", 48: "Al-Fath",
    49: "Al-Hujurat", 50: "Qaf", 51: "Az-Zariyat", 52: "At-Tur", 53: "An-Najm", 54: "Al-Qamar",
    55: "Ar-Rahman", 56: "Al-Waqi'ah", 57: "Al-Hadid", 58: "Al-Mujadilah", 59: "Al-Hasyr", 60: "Al-Mumtahanah",
    61: "As-Saff", 62: "Al-Jumu'ah", 63: "Al-Munafiqun", 64: "At-Tagabun", 65: "At-Talaq", 66: "At-Tahrim",
    67: "Al-Mulk", 68: "Al-Qalam", 69: "Al-Haqqah", 70: "Al-Ma'arij", 71: "Nuh", 72: "Al-Jinn",
    73: "Al-Muzzammil", 74: "Al-Muddassir", 75: "Al-Qiyamah", 76: "Al-Insan", 77: "Al-Mursalat", 78: "An-Naba",
    79: "An-Nazi'at", 80: "Abasa", 81: "At-Takwir", 82: "Al-Infitar", 83: "Al-Mutaffifin", 84: "Al-Insyiqaq",
    85: "Al-Buruj", 86: "At-Tariq", 87: "Al-A'la", 88: "Al-Gasyiyah", 89: "Al-Fajr", 90: "Al-Balad",
    91: "Asy-Syams", 92: "Al-Lail", 93: "Ad-Duha", 94: "Asy-Syarh", 95: "At-Tin", 96: "Al-Alaq",
    97: "Al-Qadr", 98: "Al-Bayyinah", 99: "Az-Zalzalah", 100: "Al-Adiyat", 101: "Al-Qari'ah", 102: "At-Takasur",
    103: "Al-Asr", 104: "Al-Humazah", 105: "Al-Fil", 106: "Quraisy", 107: "Al-Ma'un", 108: "Al-Kausar",
    109: "Al-Kafirun", 110: "An-Nasr", 111: "Al-Lahab", 112: "Al-Ikhlas", 113: "Al-Falaq", 114: "An-Nas",
}

_AYAH_CACHE = {}

SYSTEM_INSTRUCTION = (
    "Anda adalah Guru Tahfidz Al-Qur'an (Muqri) senior yang sangat teliti, objektif, dan ANTI-HALUSINASI.\n"
    "Tugas Anda: Memverifikasi akurasi hafalan audio pengguna terhadap Mushaf Utsmani (Riwayat Hafs 'an 'Asim) "
    "dari DETIK PERTAMA hingga DETIK TERAKHIR rekaman.\n\n"
    "ATURAN ANTI-HALUSINASI & PRESISI CAKUPAN (WAJIB):\n"
    "1. JANGAN MENEBAK / MENGARANG! Dengarkan dulu kata demi kata di 20 detik PERTAMA dan 20 detik TERAKHIR audio.\n"
    "2. Tulis transkrip mentah apa adanya dari 8-14 kata pertama di detik 00:00-00:20 (`transkrip_awal_arab`), beberapa kata "
    "di tengah (`transkrip_tengah_arab`), dan 1 ayat terakhir di akhir rekaman (`transkrip_akhir_arab`) SEBELUM menentukan surah/ayat.\n"
    "3. Nama surah & nomor ayat AWAL (`mulai_surah_nomor`, `mulai_ayat`) dan AKHIR (`akhir_surah_nomor`, `akhir_ayat`) "
    "WAJIB 100% cocok secara berurutan dengan Mushaf (urutan awal TIDAK BOLEH melampaui akhir, dan dalam satu rekaman "
    "tidak mungkin melompat lebih dari 3 surah!).\n"
    "4. Sertakan `mulai_ayat_arab_mushaf` dan `akhir_ayat_arab_mushaf` secara utuh sesuai Mushaf Utsmani.\n"
    "5. Jika di awal atau akhir ada sedikit suara kurang jelas tetapi sebagian besar bacaan Al-Qur'an jelas terdengar, tetap isi `audio_clear: true` dengan rentang ayat yang paling yakin dan periksa SEMUA koreksian dari awal sampai akhir. Hanya isi `audio_clear: false` jika benar-benar hening atau tidak ada bacaan Al-Qur'an.\n\n"
    "PRINSIP PENILAIAN HAFALAN:\n"
    "1. FILTER CERDAS NON-AL-QUR'AN (WAJIB!): Rekaman ini direkam sambil beraktivitas sehari-hari. ABAIKAN TOTAL semua suara di luar bacaan Al-Qur'an: "
    "obrolan/percakapan pengguna dengan orang lain (Bahasa Indonesia/Jawa/Inggris/dll.), sapaan, menjawab telepon, tertawa, batuk, suara anak/keluarga, "
    "suara TV/kendaraan/lingkungan, atau jeda panjang. JANGAN PERNAH memasukkan ucapan non-Al-Qur'an ke `koreksi`, dan JANGAN menandai `audio_clear: false` "
    "hanya karena ada obrolan/aktivitas di sela bacaan — tetap saring dan nilai bagian bacaan Al-Qur'annya saja!\n"
    "2. SELF-CORRECTION (ISLAH): Jika pembaca salah ucap/ragu lalu mengulang dan pengulangannya BENAR, abaikan.\n"
    "3. TAKRIR & NAFAS: Jika mengulang potongan benar untuk menguatkan hafalan atau mengambil nafas, abaikan.\n"
    "4. YANG MASUK `koreksi` (HANYA KESALAHAN MURNI SAAT MEMBACA AL-QUR'AN YANG TIDAK DIPERBAIKI):\n"
    "   - Salah ucap kata/lafaz Al-Qur'an lalu lanjut tanpa membenarkan.\n"
    "   - Mengurangi/menambah kata atau huruf Al-Qur'an dan tidak diperbaiki.\n"
    "   - Melompati ayat/bagian ayat lalu langsung lanjut tanpa kembali.\n"
    "   - Salah menyambung ujung ayat (mutasyabihat) lalu lanjut tanpa sadar.\n"
    "5. ABAIKAN: Kesalahan tajwid, mad, harakat ringan (jika tidak mengubah kata), makhraj, tasbih ayat sajdah.\n\n"
    "WAJIB BALAS HANYA DALAM FORMAT JSON VALID (TANPA MARKDOWN):\n"
    "{\n"
    '  "audio_clear": true,\n'
    '  "alasan_tidak_jelas": "",\n'
    '  "transkrip_awal_arab": "6-12 kata pertama yang benar-benar terdengar",\n'
    '  "transkrip_tengah_arab": "potongan kata di pertengahan audio",\n'
    '  "transkrip_akhir_arab": "1 ayat terakhir yang benar-benar terdengar",\n'
    '  "mulai_surah_nomor": 7,\n'
    '  "mulai_surah_nama": "Al-A\'raf",\n'
    '  "mulai_ayat": 151,\n'
    '  "mulai_ayat_arab_mushaf": "teks lengkap ayat awal sesuai Mushaf Utsmani",\n'
    '  "akhir_surah_nomor": 7,\n'
    '  "akhir_surah_nama": "Al-A\'raf",\n'
    '  "akhir_ayat": 163,\n'
    '  "akhir_ayat_arab_mushaf": "teks lengkap ayat akhir sesuai Mushaf Utsmani",\n'
    '  "koreksi": [\n'
    "    {\n"
    '      "surah_nomor": 7,\n'
    '      "surah_nama": "Al-A\'raf",\n'
    '      "ayat": 155,\n'
    '      "menit": "03:19",\n'
    '      "jenis": "salah_kata",\n'
    '      "potongan_salah_arab": "hanya potongan kata yang salah & tidak diperbaiki",\n'
    '      "ayat_benar_mushaf_arab": "teks Arab satu ayat utuh lengkap sesuai Mushaf Utsmani"\n'
    "    }\n"
    "  ]\n"
    "}\n"
)


def normalisasi_arab(teks: str) -> str:
    if not teks:
        return ""
    teks = re.sub(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u06DD\u06DE\u06E9\u08D3-\u08FF]', '', teks)
    teks = re.sub(r'[إأآاٱ]', 'ا', teks)
    teks = re.sub(r'[ىيئ]', 'ي', teks)
    teks = re.sub(r'[ؤ]', 'و', teks)
    teks = teks.replace('ة', 'ه')
    teks = re.sub(r'[^\u0621-\u063A\u0641-\u064A\s]', ' ', teks)
    return " ".join(teks.split()).strip()


def buang_bismillah_awal(teks_norm: str) -> str:
    bismillah = "بسم الله الرحمن الرحيم"
    if teks_norm.startswith(bismillah):
        return teks_norm[len(bismillah):].strip()
    return teks_norm


def kemiripan_teks_arab(a: str, b: str) -> float:
    na = buang_bismillah_awal(normalisasi_arab(a))
    nb = buang_bismillah_awal(normalisasi_arab(b))
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    if (len(na) >= 8 and na in nb) or (len(nb) >= 8 and nb in na):
        return 1.0
    rasio_seq = difflib.SequenceMatcher(None, na, nb).ratio()
    kata_a = set(na.split())
    kata_b = set(nb.split())
    if not kata_a or not kata_b:
        return rasio_seq
    pendek = kata_a if len(kata_a) <= len(kata_b) else kata_b
    panjang = kata_b if len(kata_a) <= len(kata_b) else kata_a
    if len(pendek) >= 2:
        irisan = len(pendek & panjang) / len(pendek)
        return max(rasio_seq, irisan * 0.92)
    return rasio_seq


def ambil_ayat_mushaf(surah_no: int, ayah_no: int):
    try:
        s = int(surah_no)
        a = int(ayah_no)
    except (TypeError, ValueError):
        return None
    if s < 1 or s > 114 or a < 1:
        return False

    key = f"{s}:{a}"
    if key in _AYAH_CACHE:
        return _AYAH_CACHE[key]

    try:
        url = f"https://api.alquran.cloud/v1/ayah/{s}:{a}/editions/quran-uthmani,quran-simple-clean"
        resp = requests.get(url, timeout=8)
        if resp.status_code == 404:
            _AYAH_CACHE[key] = False
            return False
        if resp.status_code != 200:
            return None
        payload = resp.json()
        data_list = payload.get("data") or []
        if not isinstance(data_list, list) or len(data_list) < 1:
            return None
        uthmani = data_list[0].get("text", "").strip()
        simple_clean = data_list[1].get("text", uthmani).strip() if len(data_list) >= 2 else uthmani
        surah_info = data_list[0].get("surah") or {}
        if a > int(surah_info.get("numberOfAyahs", 999)):
            _AYAH_CACHE[key] = False
            return False
        info = {
            "surah_no": s,
            "ayah_no": a,
            "surah_name": SURAH_NAMES_ID.get(s, surah_info.get("englishName", f"Surah {s}")),
            "uthmani": uthmani,
            "simple_clean": simple_clean,
        }
        _AYAH_CACHE[key] = info
        return info
    except Exception as e:
        print(f"⚠️ Gagal verifikasi Mushaf {key}: {e}")
        return None


def is_rentang_mushaf_valid(m_s: int, m_a: int, a_s: int, a_a: int, max_surah_jump: int = 3) -> bool:
    """Pastikan urutan (mulai -> akhir) benar dan tidak melompat surah secara tidak masuk akal."""
    try:
        ms, ma, as_, aa = int(m_s), int(m_a), int(a_s), int(a_a)
    except (TypeError, ValueError):
        return False
    if ms < 1 or ms > 114 or as_ < 1 or as_ > 114 or ma < 1 or aa < 1:
        return False
    if ms > as_:
        return False
    if ms == as_ and ma > aa:
        return False
    if (as_ - ms) > max_surah_jump:
        return False
    return True


def kemiripan_pencarian_ketat(query_norm: str, ayah_text: str) -> float:
    """Skor ketat anti-mutasyabihat: cegah ayat panjang surah lain lolos hanya karena 3-4 kata mirip."""
    nq = buang_bismillah_awal(normalisasi_arab(query_norm))
    na = buang_bismillah_awal(normalisasi_arab(ayah_text))
    if not nq or not na:
        return 0.0
    if nq == na:
        return 1.0
    q_words = nq.split()
    a_words = na.split()
    if not q_words or not a_words:
        return 0.0
    # Jika frasa berurutan panjang (>= 24 karakter & >= 4 kata) muncul utuh di ayat
    if len(nq) >= 24 and len(q_words) >= 4 and nq in na:
        return 0.96
    seq_ratio = difflib.SequenceMatcher(None, nq, na).ratio()
    # Hitung irisan token terhadap kedua sisi (mencegah frasa pendek menang di ayat raksasa)
    q_set = set(q_words)
    a_set = set(a_words)
    common = len(q_set & a_set)
    prec = common / len(q_set)
    rec = common / len(a_set)
    # Jika panjang mirip, SequenceMatcher + F1; jika ayat jauh lebih panjang, tuntut prec tinggi
    f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    if len(a_words) > len(q_words) * 2.5:
        return min(0.88, prec * 0.72 + seq_ratio * 0.28)
    return max(seq_ratio, f1 * 0.95)


def cari_ayat_dari_transkrip(
    transkrip_arab: str,
    target_surah_hint: int = None,
    min_surah: int = None,
    max_surah: int = None,
    max_ayah_in_max_surah: int = None,
):
    """
    Mencari posisi surah & ayat asli dari transkrip Arab mentah lewat api.alquran.cloud/v1/search.
    Dibatasi rentang surah [min_surah .. max_surah] & urutan ayat agar TIDAK PERNAH lompat
    ke surah mutasyabihat yang salah (seperti Al-Qasas 43 s/d An-Nahl 64).
    """
    norm = buang_bismillah_awal(normalisasi_arab(transkrip_arab))
    words = norm.split()
    if len(words) < 4:
        return None

    queries = []
    if len(words) >= 7:
        queries.append(" ".join(words[:7]))
    if len(words) >= 5:
        queries.append(" ".join(words[:5]))
        queries.append(" ".join(words[-5:]))
    if len(words) >= 4 and len(queries) == 0:
        queries.append(" ".join(words[:4]))

    # Hanya izinkan scope "all" jika memang tidak ada batas rentang sama sekali (mis. mencari ayat akhir pertama kali)
    if target_surah_hint and 1 <= int(target_surah_hint) <= 114:
        surah_scope = str(int(target_surah_hint))
    elif min_surah is not None or max_surah is not None:
        return None
    else:
        surah_scope = "all"

    best = None
    best_score = 0.0
    min_req = 0.64 if surah_scope != "all" else 0.78

    for q in queries:
        try:
            enc = urllib.parse.quote(q)
            url = f"https://api.alquran.cloud/v1/search/{enc}/{surah_scope}/quran-simple-clean"
            resp = requests.get(url, timeout=8)
            if resp.status_code != 200:
                continue
            matches = (resp.json().get("data") or {}).get("matches") or []
            for m in matches[:10]:
                s = (m.get("surah") or {}).get("number")
                a = m.get("numberInSurah")
                txt = m.get("text", "")
                if not s or not a:
                    continue
                si, ai = int(s), int(a)
                if min_surah is not None and si < int(min_surah):
                    continue
                if max_surah is not None and si > int(max_surah):
                    continue
                if max_surah is not None and max_ayah_in_max_surah is not None and si == int(max_surah) and ai > int(max_ayah_in_max_surah):
                    continue
                sc = kemiripan_pencarian_ketat(norm, txt)
                if sc > best_score:
                    best_score = sc
                    best = (si, ai, sc)
            if best_score >= 0.85:
                break
        except Exception as e:
            print(f"⚠️ Gagal cari Mushaf '{q}': {e}")

    if best and best[2] >= min_req:
        return ambil_ayat_mushaf(best[0], best[1])
    return None


def parse_json_gemini(raw_text: str):
    cleaned = (raw_text or "").strip()
    cleaned = re.sub(r'^```(?:json)?\s*', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\s*```$', '', cleaned)
    try:
        return json.loads(cleaned)
    except Exception:
        match = re.search(r'\{[\s\S]*\}', cleaned)
        if match:
            try:
                return json.loads(match.group(0))
            except Exception:
                return None
    return None


def verifikasi_dan_format_hasil(data: dict):
    """
    Memvalidasi klaim AI untuk AYAT AWAL, AYAT AKHIR, URUTAN SURAH, dan SETIAP KOREKSI
    terhadap Mushaf Utsmani asli. Dilengkapi auto-koreksi via pencarian teks Arab.
    """
    if not isinstance(data, dict):
        return None, True, "Respon AI tidak berbentuk JSON valid."

    if not data.get("audio_clear", True):
        alasan = data.get("alasan_tidak_jelas") or "Audio terlalu bising, pendek, atau bacaan kurang jelas."
        teks = (
            "🏁 AYAT TERAKHIR YANG BENAR-BENAR DIBACA DAN JANGAN NGARANG: Perlu Verifikasi Audio\n"
            f"({alasan})\n\n"
            "=========================================\n"
            "📖 CAKUPAN BACAAN:\n"
            "Tidak teridentifikasi secara pasti\n\n"
            "=========================================\n"
            "⚠️ DETAIL KOREKSI (TEKS ARAB):\n"
            "=========================================\n"
            "Belum dapat dipastikan - silakan rekam ulang di tempat lebih jelas"
        )
        return teks, False, ""

    transkrip_awal = (data.get("transkrip_awal_arab") or "").strip()
    transkrip_akhir = (data.get("transkrip_akhir_arab") or "").strip()

    mulai_no = data.get("mulai_surah_nomor")
    mulai_ayat = data.get("mulai_ayat")
    mulai_nama = (data.get("mulai_surah_nama") or "").strip()
    mulai_arab_ai = (data.get("mulai_ayat_arab_mushaf") or "").strip()

    akhir_no = data.get("akhir_surah_nomor")
    akhir_ayat = data.get("akhir_ayat")
    akhir_nama = (data.get("akhir_surah_nama") or "").strip()
    akhir_arab_ai = (data.get("akhir_ayat_arab_mushaf") or "").strip()

    # 1. VERIFIKASI KETAT AYAT AKHIR (+ auto-cari jika meleset)
    mushaf_akhir = ambil_ayat_mushaf(akhir_no, akhir_ayat)
    if mushaf_akhir:
        skor_ai = kemiripan_teks_arab(akhir_arab_ai, mushaf_akhir["simple_clean"]) if akhir_arab_ai else 0.0
        skor_audio = kemiripan_teks_arab(transkrip_akhir, mushaf_akhir["simple_clean"]) if transkrip_akhir else 0.0
        if skor_ai < 0.55 or (len(normalisasi_arab(transkrip_akhir)) >= 10 and skor_audio < 0.45):
            # Coba auto-rescue dari transkrip akhir audio
            rescued_end = cari_ayat_dari_transkrip(transkrip_akhir)
            if rescued_end:
                print(f"🔧 Auto-koreksi akhir: {akhir_no}:{akhir_ayat} -> {rescued_end['surah_no']}:{rescued_end['ayah_no']}")
                mushaf_akhir = rescued_end
                akhir_no = rescued_end["surah_no"]
                akhir_ayat = rescued_end["ayah_no"]
            else:
                return (
                    None,
                    True,
                    (
                        f"Klaim akhir {mushaf_akhir['surah_name']} Ayat {akhir_ayat} TIDAK cocok dengan Mushaf "
                        f"(skor_ai={skor_ai:.2f}, skor_audio={skor_audio:.2f})."
                    ),
                )
    elif mushaf_akhir is False:
        rescued_end = cari_ayat_dari_transkrip(transkrip_akhir)
        if rescued_end:
            mushaf_akhir = rescued_end
            akhir_no = rescued_end["surah_no"]
            akhir_ayat = rescued_end["ayah_no"]
        else:
            return None, True, f"Nomor surat/ayat akhir ({akhir_no}:{akhir_ayat}) tidak ada di Al-Qur'an."

    if mushaf_akhir:
        akhir_nama = mushaf_akhir["surah_name"]
        akhir_arab_final = mushaf_akhir["uthmani"]
        akhir_no = mushaf_akhir["surah_no"]
        akhir_ayat = mushaf_akhir["ayah_no"]
    else:
        try:
            akhir_nama = SURAH_NAMES_ID.get(int(akhir_no), akhir_nama)
        except Exception:
            pass
        akhir_arab_final = akhir_arab_ai or transkrip_akhir

    # 2. VERIFIKASI KETAT AYAT AWAL (WAJIB <= akhir & selisih <= 3 surah!)
    transkrip_tengah = (data.get("transkrip_tengah_arab") or "").strip()
    mushaf_mulai = ambil_ayat_mushaf(mulai_no, mulai_ayat)
    perlu_cari_awal = False
    if mushaf_mulai is False:
        perlu_cari_awal = True
    elif mushaf_mulai:
        skor_mulai_ai = kemiripan_teks_arab(mulai_arab_ai, mushaf_mulai["simple_clean"]) if mulai_arab_ai else 0.70
        skor_mulai_audio = kemiripan_teks_arab(transkrip_awal, mushaf_mulai["simple_clean"]) if transkrip_awal else 0.70
        rentang_ok = (
            is_rentang_mushaf_valid(mushaf_mulai["surah_no"], mushaf_mulai["ayah_no"], mushaf_akhir["surah_no"], mushaf_akhir["ayah_no"], max_surah_jump=3)
            if mushaf_akhir
            else True
        )
        if not rentang_ok or skor_mulai_ai < 0.50 or (len(normalisasi_arab(transkrip_awal)) >= 10 and skor_mulai_audio < 0.40):
            perlu_cari_awal = True
    elif mushaf_akhir and not is_rentang_mushaf_valid(mulai_no, mulai_ayat, mushaf_akhir["surah_no"], mushaf_akhir["ayah_no"], max_surah_jump=3):
        perlu_cari_awal = True

    start_partial_only = False
    if perlu_cari_awal:
        rescued_start = None
        if mushaf_akhir:
            akhir_s = mushaf_akhir["surah_no"]
            akhir_a = mushaf_akhir["ayah_no"]
            min_s = max(1, akhir_s - 3)
            for q_awal in [transkrip_awal, transkrip_tengah]:
                if not q_awal or len(normalisasi_arab(q_awal).split()) < 4:
                    continue
                for cand_s in range(akhir_s, min_s - 1, -1):
                    rescued_start = cari_ayat_dari_transkrip(
                        q_awal,
                        target_surah_hint=cand_s,
                        min_surah=min_s,
                        max_surah=akhir_s,
                        max_ayah_in_max_surah=akhir_a,
                    )
                    if rescued_start:
                        break
                if rescued_start:
                    break
        if rescued_start and (
            not mushaf_akhir
            or is_rentang_mushaf_valid(rescued_start["surah_no"], rescued_start["ayah_no"], mushaf_akhir["surah_no"], mushaf_akhir["ayah_no"], max_surah_jump=3)
        ):
            print(f"🔧 Auto-koreksi awal: {mulai_no}:{mulai_ayat} -> {rescued_start['surah_no']}:{rescued_start['ayah_no']}")
            mushaf_mulai = rescued_start
            mulai_no = rescued_start["surah_no"]
            mulai_ayat = rescued_start["ayah_no"]
        elif mushaf_akhir:
            # Jangan buang seluruh segmen jika ayat akhir SUDAH terverifikasi ke Mushaf!
            start_partial_only = True
            mulai_no = mushaf_akhir["surah_no"]
            mulai_ayat = max(1, mushaf_akhir["ayah_no"])
            mulai_nama = mushaf_akhir["surah_name"]
        else:
            return (
                None,
                True,
                (
                    f"Klaim awal ({mulai_no}:{mulai_ayat}) tidak valid atau terbalik terhadap akhir "
                    f"({akhir_nama} Ayat {akhir_ayat}). Dengarkan ulang detik 00:00-00:20."
                ),
            )

    if not start_partial_only and mushaf_mulai:
        mulai_nama = mushaf_mulai["surah_name"]
        mulai_no = mushaf_mulai["surah_no"]
        mulai_ayat = mushaf_mulai["ayah_no"]
    elif not start_partial_only:
        try:
            mulai_nama = SURAH_NAMES_ID.get(int(mulai_no), mulai_nama or akhir_nama)
        except Exception:
            mulai_nama = mulai_nama or akhir_nama

    # 2b. HARD INVARIANT TERAKHIR: dilarang keras mengeluarkan rentang terbalik / lompat >3 surah!
    if start_partial_only:
        cakupan_label = f"Awal perlu dicek s/d {akhir_nama} Ayat {akhir_ayat}"
        rentang_terverifikasi = False
    else:
        cakupan_label = f"{mulai_nama} Ayat {mulai_ayat} s/d {akhir_nama} Ayat {akhir_ayat}"
        rentang_terverifikasi = is_rentang_mushaf_valid(mulai_no, mulai_ayat, akhir_no, akhir_ayat, max_surah_jump=3)
        if not rentang_terverifikasi:
            return (
                None,
                True,
                f"Rentang {cakupan_label} tidak valid (urutan surah/ayat terbalik atau lompat >3 surah).",
            )

    # 3. VALIDASI SETIAP ITEM KOREKSI TERHADAP MUSHAF & RENTANG CAKUPAN
    item_koreksi_valid = []
    for item in (data.get("koreksi") or []):
        if not isinstance(item, dict):
            continue
        k_s = item.get("surah_nomor")
        k_a = item.get("ayat")
        k_nama = (item.get("surah_nama") or "").strip()
        k_menit = (item.get("menit") or "00:00").strip()
        k_jenis = (item.get("jenis") or "").strip().lower()
        k_salah = (item.get("potongan_salah_arab") or "").strip()
        k_benar_ai = (item.get("ayat_benar_mushaf_arab") or "").strip()

        if not k_salah:
            continue

        mushaf_k = ambil_ayat_mushaf(k_s, k_a)
        if mushaf_k is False:
            continue

        # Buang koreksi nyasar yang surah/ayatnya di luar cakupan [mulai - 2 .. akhir + 2]
        if rentang_terverifikasi:
            try:
                ks_i, ka_i = int(mushaf_k["surah_no"] if mushaf_k else k_s), int(mushaf_k["ayah_no"] if mushaf_k else k_a)
                ms_i, ma_i, as_i, aa_i = int(mulai_no), int(mulai_ayat), int(akhir_no), int(akhir_ayat)
                before_start = ks_i < ms_i or (ks_i == ms_i and ka_i < max(1, ma_i - 2))
                after_end = ks_i > as_i or (ks_i == as_i and ka_i > aa_i + 2)
                if before_start or after_end:
                    print(f"🚫 Koreksi di luar cakupan dibuang: {ks_i}:{ka_i} (rentang {ms_i}:{ma_i}-{as_i}:{aa_i})")
                    continue
            except Exception:
                pass

        if mushaf_k:
            if k_benar_ai and kemiripan_teks_arab(k_benar_ai, mushaf_k["simple_clean"]) < 0.55:
                continue
            k_nama = mushaf_k["surah_name"]
            k_benar_final = mushaf_k["uthmani"]
            norm_salah = buang_bismillah_awal(normalisasi_arab(k_salah))
            norm_benar = buang_bismillah_awal(normalisasi_arab(mushaf_k["simple_clean"]))
        else:
            try:
                k_nama = SURAH_NAMES_ID.get(int(k_s), k_nama)
            except Exception:
                pass
            k_benar_final = k_benar_ai
            norm_salah = buang_bismillah_awal(normalisasi_arab(k_salah))
            norm_benar = buang_bismillah_awal(normalisasi_arab(k_benar_final))

        if not k_benar_final:
            continue

        is_lompat = "lompat" in k_jenis or "melompati" in k_salah.lower() or "kurang" in k_jenis
        if norm_salah == norm_benar:
            continue
        if not is_lompat and len(norm_salah) > 6 and norm_salah in norm_benar:
            continue

        item_koreksi_valid.append(
            f"● {k_nama} Ayat {k_a} (Menit {k_menit})\n{k_salah} --- {k_benar_final}"
        )

    blok_koreksi = "\n\n".join(item_koreksi_valid) if item_koreksi_valid else "Lancar Sempurna"
    hasil_final = (
        f"🏁 AYAT TERAKHIR YANG BENAR-BENAR DIBACA DAN JANGAN NGARANG: {akhir_nama} Ayat {akhir_ayat}\n"
        f"{akhir_arab_final}\n\n"
        "=========================================\n"
        "📖 CAKUPAN BACAAN:\n"
        f"{cakupan_label}\n\n"
        "=========================================\n"
        "⚠️ DETAIL KOREKSI (TEKS ARAB):\n"
        "=========================================\n"
        f"{blok_koreksi}"
    )
    return hasil_final, False, ""


def sync_murojaah_ke_rutinitas(summary_text: str):
    """Beri tahu server agar menandai HANYA 1 slot MUROJAAH berikutnya di sheet RUTINITAS."""
    if not ROUTINE_SYNC_URL:
        return
    try:
        requests.post(
            ROUTINE_SYNC_URL,
            json={"action": "sync_murojaah", "mode": "next_row", "source": "main.py", "summary": summary_text[:200]},
            timeout=10,
        )
    except Exception as e:
        print(f"⚠️ Gagal sinkron rutinitas: {e}")


@app.get("/")
def read_root():
    return {"status": "ok", "message": "Backend Murojaah Presisi v2 Aktif!"}


def proses_audio_gemini(file_path: str, surah_hint: str = None):
    keys_to_try = [
        "GEMINI_API_KEY",
        "GEMINI_API_KEY1",
        "GEMINI_API_KEY2",
        "GEMINI_API_KEY3",
        "GEMINI_API_KEY4",
        "GEMINI_API_KEY5",
    ]
    models_to_try = ["gemini-2.5-flash"]

    if not os.path.exists(file_path) or os.path.getsize(file_path) < 2048:
        if os.path.exists(file_path):
            try:
                os.remove(file_path)
            except Exception:
                pass
        return

    berhasil = False
    last_error = None

    for key_name in keys_to_try:
        if berhasil:
            break
        api_key = os.environ.get(key_name, "").strip()
        if not api_key:
            continue

        try:
            client = genai.Client(api_key=api_key)
        except Exception as e:
            print(f"Gagal inisialisasi Client pada {key_name}: {e}")
            continue

        for model_name in models_to_try:
            if berhasil:
                break
            uploaded_file = None
            try:
                uploaded_file = client.files.upload(file=file_path)
                while uploaded_file.state.name == "PROCESSING":
                    time.sleep(2)
                    uploaded_file = client.files.get(name=uploaded_file.name)

                if uploaded_file.state.name == "FAILED":
                    raise ValueError("Gagal memproses unggahan file audio di server Gemini.")

                konteks_surah = f"\n🎯 Acuan Opsional Pengguna: {surah_hint}" if surah_hint else ""
                prompt_dasar = (
                    "Simak rekaman audio ini dari detik pertama hingga detik terakhir secara sangat teliti. "
                    "Transkripsikan dulu bunyi Arab mentah di awal, tengah, dan akhir rekaman sebelum menamai surah/ayat. "
                    "Pastikan mulai_surah_nomor & mulai_ayat sesuai dengan suara pertama di audio, bukan tebakan. "
                    "Jika tidak yakin atau audio tidak jelas, set audio_clear ke false."
                    f"{konteks_surah}"
                )

                hasil_akhir = None
                alasan_gagal_verif = ""

                for percobaan in range(1, 4):
                    prompt_kirim = prompt_dasar
                    if percobaan == 2:
                        prompt_kirim += (
                            f"\n\nPERINGATAN VERIFIKASI: Jawabanmu sebelumnya ditolak karena: {alasan_gagal_verif} "
                            "Dengarkan ulang bagian awal dan akhir audio secara lebih teliti. Pastikan urutan awal-akhir "
                            "benar dan cocok dengan Mushaf Utsmani."
                        )
                    elif percobaan == 3:
                        prompt_kirim += (
                            f"\n\nPERCOBAAN TERAKHIR ({alasan_gagal_verif}): Fokus transkripsikan kata Arab mentah "
                            "di 20 detik pertama, pertengahan, dan 20 detik terakhir audio secara jujur apa adanya. "
                            "Jangan kosongkan `transkrip_awal_arab` maupun `transkrip_akhir_arab`, dan sertakan semua koreksi murni bacaan Al-Qur'an."
                        )

                    response = client.models.generate_content(
                        model=model_name,
                        contents=[uploaded_file, prompt_kirim],
                        config=types.GenerateContentConfig(
                            system_instruction=SYSTEM_INSTRUCTION,
                            temperature=0.0,
                            response_mime_type="application/json",
                            max_output_tokens=4096,
                        ),
                    )

                    data_json = parse_json_gemini(response.text)
                    teks_valid, butuh_retry, alasan_retry = verifikasi_dan_format_hasil(data_json)
                    if not butuh_retry and teks_valid:
                        hasil_akhir = teks_valid
                        break
                    alasan_gagal_verif = alasan_retry

                if not hasil_akhir:
                    hasil_akhir = (
                        "🏁 AYAT TERAKHIR YANG BENAR-BENAR DIBACA DAN JANGAN NGARANG: Perlu Verifikasi Manual\n"
                        f"(Sistem menolak hasil AI karena tidak cocok dengan Mushaf: {alasan_gagal_verif})\n\n"
                        "=========================================\n"
                        "📖 CAKUPAN BACAAN:\n"
                        "Tidak terverifikasi otomatis\n\n"
                        "=========================================\n"
                        "⚠️ DETAIL KOREKSI (TEKS ARAB):\n"
                        "=========================================\n"
                        "Silakan cek ulang rekaman atau ulangi pengiriman"
                    )

                requests.post(
                    GSCRIPT_URL,
                    json={"menit": "Sesi Murojaah Lengkap", "bacaan_saya": hasil_akhir},
                    timeout=20,
                )
                sync_murojaah_ke_rutinitas(hasil_akhir)
                berhasil = True

            except Exception as e:
                last_error = e
                err_str = str(e)
                print(f"⚠️ Gangguan pada {key_name} [{model_name}]: {err_str}")
                if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str:
                    break
            finally:
                if uploaded_file is not None:
                    try:
                        client.files.delete(name=uploaded_file.name)
                    except Exception:
                        pass

    if not berhasil:
        error_msg = f"Seluruh API Key & Model habis kuota / gagal diakses. Detail galat terakhir: {str(last_error)}"
        try:
            requests.post(
                GSCRIPT_URL,
                json={"menit": "ERROR SYSTEM", "bacaan_saya": error_msg},
                timeout=20,
            )
        except Exception as e:
            print(f"Gagal mengirim log galat ke Sheets: {e}")

    if os.path.exists(file_path):
        try:
            os.remove(file_path)
        except Exception:
            pass


@app.post("/upload")
async def upload_audio(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    filename: str = Form(None),
    chunk_index: int = Form(None),
    total_chunks: int = Form(None),
    surah_hint: str = Form(None),
):
    if chunk_index is not None and total_chunks is not None and filename is not None:
        safe_filename = "".join([c for c in filename if c.isalnum() or c in "._-"])
        chunk_dir = os.path.join(CHUNKS_DIR, safe_filename)
        os.makedirs(chunk_dir, exist_ok=True)

        chunk_file_path = os.path.join(chunk_dir, f"chunk_{chunk_index}")
        with open(chunk_file_path, "wb") as f:
            shutil.copyfileobj(file.file, f)

        all_ready = all(
            os.path.exists(os.path.join(chunk_dir, f"chunk_{i}"))
            for i in range(total_chunks)
        )
        if all_ready:
            merged_file_path = f"master_{int(time.time())}_{safe_filename}"
            try:
                with open(merged_file_path, "wb") as merged_file:
                    for i in range(total_chunks):
                        part_path = os.path.join(chunk_dir, f"chunk_{i}")
                        with open(part_path, "rb") as part_file:
                            shutil.copyfileobj(part_file, merged_file)
            except Exception:
                return {"status": "error", "message": "Gagal merekonstruksi potongan berkas audio."}
            finally:
                try:
                    shutil.rmtree(chunk_dir)
                except Exception:
                    pass

            background_tasks.add_task(proses_audio_gemini, merged_file_path, surah_hint)
            return {"status": "success", "message": "Semua bagian berhasil diterima dan digabungkan. Proses analisis dimulai."}
        else:
            return {"status": "success", "message": f"Bagian {chunk_index + 1}/{total_chunks} berhasil disimpan."}
    else:
        ext = os.path.splitext(file.filename)[1] or ".mp3"
        file_location = f"master_{int(time.time())}{ext}"
        with open(file_location, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        background_tasks.add_task(proses_audio_gemini, file_location, surah_hint)
        return {"status": "success", "message": "Berkas audio utuh berhasil diterima."}


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=7860)
