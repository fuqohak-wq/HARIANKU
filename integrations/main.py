import os
import re
import json
import shutil
import subprocess
import time
import base64
import difflib
import mimetypes
from collections import Counter, defaultdict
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
ROUTINE_SYNC_URL = os.environ.get("ROUTINE_SYNC_URL", "").strip()
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "").strip()

CHUNKS_DIR = "temp_chunks"
MUSHAF_CACHE_PATH = "mushaf_cache_v3.json"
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

# Prompt MURNI TRANSKRIPSI ARAB (TIDAK meminta AI menebak nomor surah/ayat!)
TRANSCRIBE_SYSTEM_PROMPT = (
    "Anda adalah mesin transkripsi (speech-to-text) khusus bacaan Al-Qur'an.\n"
    "Tugas SATU-SATUNYA: ketik ulang SEMUA kata Arab yang BENAR-BENAR diucapkan pembaca secara KRONOLOGIS & APA ADANYA "
    "(verbatim, mulai dari detik pertama sampai detik terakhir, termasuk saat pembaca mengulang kata/ayat untuk mengingat hafalan).\n"
    "ATURAN KETAT:\n"
    "1. JANGAN PERNAH memperbaiki bacaan pembaca ke versi Mushaf jika ia memang salah ucap — tulis persis apa yang terdengar!\n"
    "2. JANGAN meringkas, JANGAN melewati ayat, dan JANGAN menghapus pengulangan — ketik seluruh pengulangan secara berurutan agar sistem dapat memeriksa apakah hasil akhir bacaannya sudah benar.\n"
    "3. JANGAN menulis nomor surah, nomor ayat, penjelasan, atau teks Latin/Indonesia/terjemahan.\n"
    "4. ABAIKAN obrolan harian (Bahasa Indonesia/Jawa/Inggris), sapaan, batuk, tertawa, TV, atau suara orang lain di latar.\n"
    "5. Gunakan penanda waktu kasar per ~20-30 detik dengan format baris: `[MM:SS] teks arab yang terdengar`.\n"
    "6. Jika benar-benar tidak ada bacaan Al-Qur'an sama sekali di potongan audio ini, balas persis: KOSONG"
)

_MUSHAF_VERSES = []         # list of dicts: {idx, surah, ayah, name, uthmani, clean, norm, words}
_TRIGRAM_INDEX = None       # dict: "w1 w2 w3" -> list of verse idx
_BIGRAM_INDEX = None        # dict: "w1 w2" -> list of verse idx
_LAST_VERSE_IDX = None      # anchor posisi bacaan terakhir untuk kontinuitas antar segmen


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


def load_full_mushaf():
    """Muat & indeks seluruh 6.236 ayat Al-Qur'an secara deterministik (cache lokal JSON)."""
    global _MUSHAF_VERSES, _TRIGRAM_INDEX, _BIGRAM_INDEX
    if _MUSHAF_VERSES and _TRIGRAM_INDEX is not None:
        return True

    raw_data = None
    if os.path.exists(MUSHAF_CACHE_PATH):
        try:
            with open(MUSHAF_CACHE_PATH, "r", encoding="utf-8") as f:
                raw_data = json.load(f)
        except Exception:
            raw_data = None

    if not raw_data:
        try:
            print("📥 Mengunduh Mushaf lengkap (6.236 ayat) untuk indeks deterministik...")
            r_clean = requests.get("https://api.alquran.cloud/v1/quran/quran-simple-clean", timeout=30)
            r_uth = requests.get("https://api.alquran.cloud/v1/quran/quran-uthmani", timeout=30)
            r_clean.raise_for_status()
            r_uth.raise_for_status()
            surahs_clean = r_clean.json()["data"]["surahs"]
            surahs_uth = r_uth.json()["data"]["surahs"]
            raw_data = []
            for sc, su in zip(surahs_clean, surahs_uth):
                s_no = int(sc["number"])
                s_name = SURAH_NAMES_ID.get(s_no, sc.get("englishName", f"Surah {s_no}"))
                for ac, au in zip(sc["ayahs"], su["ayahs"]):
                    a_no = int(ac["numberInSurah"])
                    clean_txt = ac["text"].strip()
                    uth_txt = au["text"].strip()
                    norm_txt = normalisasi_arab(clean_txt)
                    # Buang basmalah dari awal ayat pertama selain Al-Fatihah agar tidak mengganggu pencarian
                    if s_no not in (1, 9) and a_no == 1:
                        norm_txt = buang_bismillah_awal(norm_txt)
                    raw_data.append({
                        "s": s_no,
                        "a": a_no,
                        "name": s_name,
                        "u": uth_txt,
                        "c": clean_txt,
                        "n": norm_txt,
                    })
            with open(MUSHAF_CACHE_PATH, "w", encoding="utf-8") as f:
                json.dump(raw_data, f, ensure_ascii=False)
            print(f"✅ Cache Mushaf tersimpan ({len(raw_data)} ayat).")
        except Exception as e:
            print(f"⚠️ Gagal mengunduh Mushaf lengkap: {e}")
            return False

    verses = []
    tri = defaultdict(list)
    bi = defaultdict(list)
    for idx, item in enumerate(raw_data):
        words = item["n"].split()
        verses.append({
            "idx": idx,
            "surah": item["s"],
            "ayah": item["a"],
            "name": item["name"],
            "uthmani": item["u"],
            "clean": item["c"],
            "norm": item["n"],
            "words": words,
        })
        seen_t = set()
        for i in range(len(words) - 2):
            g = f"{words[i]} {words[i+1]} {words[i+2]}"
            if g not in seen_t:
                tri[g].append(idx)
                seen_t.add(g)
        seen_b = set()
        for i in range(len(words) - 1):
            g = f"{words[i]} {words[i+1]}"
            if g not in seen_b:
                bi[g].append(idx)
                seen_b.add(g)

    _MUSHAF_VERSES = verses
    _TRIGRAM_INDEX = tri
    _BIGRAM_INDEX = bi
    return True


def parse_surah_hint_numbers(surah_hint: str):
    if not surah_hint:
        return set()
    low = surah_hint.lower()
    hits = set()
    for no, nm in SURAH_NAMES_ID.items():
        if nm.lower() in low or re.search(rf"\b{no}\b", low):
            hits.add(no)
    return hits


def format_mmss(total_sec: float) -> str:
    s = max(0, int(round(total_sec)))
    return f"{s // 60:02d}:{s % 60:02d}"


def detect_silence_midpoints(file_path: str, noise_db: str = "-32dB", min_dur: float = 0.45):
    """Deteksi titik tengah jeda napas / waqaf via ffmpeg silencedetect agar TIDAK memotong tengah kata!"""
    if not shutil.which("ffmpeg"):
        return []
    try:
        res = subprocess.run(
            [
                "ffmpeg", "-i", file_path, "-vn",
                "-af", f"silencedetect=noise={noise_db}:d={min_dur}",
                "-f", "null", "-",
            ],
            capture_output=True, text=True, timeout=180,
        )
        log = res.stderr or ""
        starts = []
        midpoints = []
        for line in log.splitlines():
            ms = re.search(r"silence_start:\s*([0-9.]+)", line)
            if ms:
                starts.append(float(ms.group(1)))
                continue
            me = re.search(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)", line)
            if me:
                end_t = float(me.group(1))
                dur_t = float(me.group(2))
                start_t = starts.pop() if starts else max(0.0, end_t - dur_t)
                midpoints.append((start_t + end_t) / 2.0)
        return sorted(midpoints)
    except Exception as e:
        print(f"⚠️ silencedetect gagal: {e}")
        return []


def split_audio_ffmpeg(file_path: str, chunk_sec: int = 3000, overlap_sec: int = 8):
    """
    Utamakan 1 FILE UTUH tanpa dipotong untuk rekaman hingga ~58 menit!
    (Pada 32kbps mono 16kHz MP3, rekaman 42 menit hanya ~10 MB dan 55 menit hanya ~13,2 MB —
    masuk dalam 1 panggilan AI utuh sehingga tidak ada ayat terpotong atau timestamp meloncat!)
    Hanya potong (silence-aware di jeda waqaf) jika durasi > ~58 menit.
    """
    if not shutil.which("ffmpeg"):
        return [(file_path, 0, False)]

    out_dir = f"{file_path}_parts"
    os.makedirs(out_dir, exist_ok=True)
    dur_sec = 0.0
    if shutil.which("ffprobe"):
        try:
            res = subprocess.run(
                [
                    "ffprobe", "-v", "error", "-show_entries", "format=duration",
                    "-of", "default=noprint_wrappers=1:nokey=1", file_path,
                ],
                capture_output=True, text=True, timeout=15,
            )
            dur_sec = float((res.stdout or "0").strip())
        except Exception:
            dur_sec = 0.0

    # Audio <= 58 menit TIDAK dipotong sama sekali (cukup kompres jika > 10 MB agar muat 1 panggilan inline!)
    if dur_sec > 0 and dur_sec <= chunk_sec + 480:
        if os.path.getsize(file_path) > 10 * 1024 * 1024:
            comp_p = os.path.join(out_dir, "part_000.mp3")
            try:
                subprocess.run(
                    [
                        "ffmpeg", "-y", "-i", file_path, "-vn", "-ac", "1", "-ar", "16000",
                        "-b:a", "32k", comp_p,
                    ],
                    capture_output=True, timeout=120, check=True,
                )
                if os.path.exists(comp_p) and os.path.getsize(comp_p) > 1024:
                    return [(comp_p, 0, True)]
            except Exception as e:
                print(f"⚠️ Kompresi file utuh gagal, pakai asli: {e}")
        return [(file_path, 0, False)]

    # Jika durasi tidak terbaca, fallback segment muxer
    if dur_sec <= 0:
        pattern = os.path.join(out_dir, "part_%03d.mp3")
        try:
            subprocess.run(
                [
                    "ffmpeg", "-y", "-i", file_path, "-vn", "-ac", "1", "-ar", "16000",
                    "-b:a", "32k", "-f", "segment", "-segment_time", str(chunk_sec),
                    pattern,
                ],
                capture_output=True, timeout=120, check=True,
            )
            files = sorted(f for f in os.listdir(out_dir) if f.startswith("part_") and f.endswith(".mp3"))
            if files:
                return [(os.path.join(out_dir, f), i * chunk_sec, True) for i, f in enumerate(files)]
        except Exception as e:
            print(f"⚠️ ffmpeg segment gagal, pakai file utuh: {e}")
        return [(file_path, 0, False)]

    # Cari titik hening alami (waqaf/napas) — bila sepi pakai ambang lebih halus (-28dB, 0.3s)
    silences = detect_silence_midpoints(file_path, noise_db="-32dB", min_dur=0.45)
    if len(silences) < max(1, int(dur_sec // chunk_sec) - 1):
        silences = detect_silence_midpoints(file_path, noise_db="-28dB", min_dur=0.30)

    # Susun titik potong di jeda napas terdekat dari target chunk_sec (±60 detik)
    cut_points = [0.0]
    cur = 0.0
    while cur + chunk_sec + 60 < dur_sec:
        target = cur + chunk_sec
        candidates = [s for s in silences if (target - 60) <= s <= (target + 60) and s > cur + 120]
        if candidates:
            chosen = min(candidates, key=lambda s: abs(s - target))
        else:
            chosen = target
        cut_points.append(chosen)
        cur = chosen
    cut_points.append(dur_sec)

    parts = []
    for idx in range(len(cut_points) - 1):
        raw_start = cut_points[idx]
        raw_end = cut_points[idx + 1]
        # Overlap tipis 4 detik hanya pada batas antar potongan agar kalimat tepi utuh di kedua sisi
        start = max(0.0, raw_start - (overlap_sec if idx > 0 else 0.0))
        end = min(dur_sec, raw_end + (overlap_sec if idx < len(cut_points) - 2 else 0.0))
        length = end - start
        if length < 3:
            continue
        out_p = os.path.join(out_dir, f"part_{idx:03d}.mp3")
        try:
            subprocess.run(
                [
                    "ffmpeg", "-y", "-ss", f"{start:.2f}", "-t", f"{length:.2f}", "-i", file_path,
                    "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", out_p,
                ],
                capture_output=True, timeout=90, check=True,
            )
            if os.path.exists(out_p) and os.path.getsize(out_p) > 1024:
                parts.append((out_p, start, True))
        except Exception as e:
            print(f"⚠️ Gagal potong bagian {idx}: {e}")

    return parts if parts else [(file_path, 0, False)]


def transcribe_with_groq(audio_path: str):
    """Opsional super-cepat & akurat bila GROQ_API_KEY diisi di Hugging Face Secrets."""
    groq_key = _clean_secret(GROQ_API_KEY)
    if not groq_key:
        return None
    try:
        with open(audio_path, "rb") as f:
            resp = requests.post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {groq_key}"},
                files={"file": (os.path.basename(audio_path), f)},
                data={
                    "model": "whisper-large-v3-turbo",
                    "language": "ar",
                    "response_format": "verbose_json",
                    "temperature": "0",
                },
                timeout=90,
            )
        if resp.status_code != 200:
            print(f"⚠️ Groq Whisper HTTP {resp.status_code}: {resp.text[:200]}")
            return None
        segs = resp.json().get("segments") or []
        out = []
        for sg in segs:
            txt = (sg.get("text") or "").strip()
            sec = float(sg.get("start") or 0)
            if txt:
                out.append((sec, txt))
        if not out:
            raw_t = (resp.json().get("text") or "").strip()
            if raw_t:
                out.append((0.0, raw_t))
        return out
    except Exception as e:
        print(f"⚠️ Gangguan Groq Whisper: {e}")
        return None


def parse_timestamped_lines(raw_text: str, offset_sec: float):
    cleaned = (raw_text or "").strip()
    if not cleaned or cleaned.upper() == "KOSONG":
        return []
    entries = []
    for line in cleaned.splitlines():
        ln = line.strip()
        if not ln or ln.upper() == "KOSONG":
            continue
        m = re.match(r"^\[?(\d{1,2}):(\d{2})\]?\s*[-:]?\s*(.+)$", ln)
        if m:
            sec = offset_sec + int(m.group(1)) * 60 + int(m.group(2))
            txt = m.group(3).strip()
        else:
            sec = offset_sec
            txt = ln
        if len(normalisasi_arab(txt)) >= 2:
            entries.append((sec, txt))
    return entries


INLINE_AUDIO_MAX_BYTES = 14 * 1024 * 1024  # 14 MB (aman di bawah batas 20 MB generate_content)

GEMINI_KEY_NAMES = (
    "GEMINI_API_KEY",
    "GEMINI_API_KEY1",
    "GEMINI_API_KEY2",
    "GEMINI_API_KEY3",
    "GEMINI_API_KEY4",
    "GEMINI_API_KEY5",
    "GOOGLE_API_KEY",
)


def _clean_secret(val: str) -> str:
    """Bersihkan spasi, newline, dan tanda kutip yang tidak sengaja ikut ter-paste di Secrets."""
    if not val:
        return ""
    s = str(val).strip()
    if len(s) >= 2 and ((s[0] == '"' and s[-1] == '"') or (s[0] == "'" and s[-1] == "'")):
        s = s[1:-1].strip()
    return s.replace("\r", "").replace("\n", "").strip()


def _classify_key_type(api_key: str) -> str:
    """Klasifikasi aman jenis kunci tanpa pernah membocorkan isi kunci."""
    if api_key.startswith("AIza"):
        return "AIza"
    if api_key.startswith("AQ."):
        return "AQ"
    return "non-AIza"


GEMINI_MODELS_PRIORITY = (
    "gemini-3.5-transcribe",
    "gemini-helium",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
)

_SKIP_MODEL_TOKENS = (
    "image", "tts", "embedding", "live", "omni", "lyria", "genie",
    "decision", "veo", "imagen", "aqa", "robotics", "computer-use",
    "gemini-1.5", "gemini-2.0", "gemini-pro",
)


def _rank_model_name(name: str) -> tuple:
    if name in GEMINI_MODELS_PRIORITY:
        return (0, GEMINI_MODELS_PRIORITY.index(name), name)
    if "transcribe" in name:
        return (1, 0, name)
    if "flash-lite" in name:
        return (1, 1, name)
    if "helium" in name:
        return (1, 2, name)
    if "flash" in name:
        return (1, 3, name)
    return (2, 0, name)


def _discover_available_models(api_key: str) -> list:
    """Tanya langsung ke /v1beta/models model Flash/Transcribe apa yang benar-benar AKTIF pada kunci ini."""
    try:
        r = requests.get(
            "https://generativelanguage.googleapis.com/v1beta/models",
            headers={"x-goog-api-key": api_key},
            timeout=15,
        )
        if r.status_code != 200:
            return []
        items = r.json().get("models") or []
        found = []
        for it in items:
            methods = it.get("supportedGenerationMethods") or []
            if "generateContent" not in methods:
                continue
            raw_name = (it.get("name") or "").replace("models/", "").strip()
            low = raw_name.lower()
            if not raw_name or any(tok in low for tok in _SKIP_MODEL_TOKENS):
                continue
            if ("flash" in low) or ("transcribe" in low) or ("helium" in low):
                found.append(raw_name)
        found = sorted(set(found), key=_rank_model_name)
        return found[:8]
    except Exception:
        return []


def _is_daily_quota_error(msg: str) -> bool:
    low = (msg or "").lower()
    return ("perday" in low) or ("per day" in low) or ("daily" in low) or ("requestsperday" in low) or ("limit: 0" in low)


def _extract_retry_delay_sec(msg: str) -> float:
    m = re.search(r'"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"', msg or "")
    if m:
        try:
            return min(25.0, max(2.0, float(m.group(1))))
        except Exception:
            pass
    m2 = re.search(r"retry in (\d+(?:\.\d+)?)s", msg or "", re.IGNORECASE)
    if m2:
        try:
            return min(25.0, max(2.0, float(m2.group(1))))
        except Exception:
            pass
    return 10.0


def _summarize_api_error(err: Exception) -> str:
    msg = str(err)
    if "ACCESS_TOKEN_TYPE_UNSUPPORTED" in msg:
        return "401 ACCESS_TOKEN_TYPE_UNSUPPORTED (kunci AQ./token ditolak endpoint atau dibatasi selain Generative Language API)"
    if "API_KEY_INVALID" in msg or "API key not valid" in msg:
        return "401 API key tidak valid / dicabut / salah copy"
    if "PERMISSION_DENIED" in msg or "403" in msg:
        return "403 izin ditolak (cek pembatasan Generative Language API di Google Cloud)"
    if "RESOURCE_EXHAUSTED" in msg or "429" in msg:
        if "limit: 0" in msg.lower():
            return "429 limit: 0 (kuota model ini 0 di project gratis ini)"
        if _is_daily_quota_error(msg):
            return "429 kuota HARIAN habis (reset 15:00 WIB / 00:00 PT)"
        return "429 rate limit sementara (per menit / TPM)"
    if "404" in msg or "NOT_FOUND" in msg:
        return "404 model tidak tersedia di project ini"
    return msg[:140].replace("\n", " ")


def _guess_audio_mime(audio_path: str) -> str:
    ext = os.path.splitext(audio_path or "")[1].lower()
    mapping = {
        ".mp3": "audio/mpeg",
        ".webm": "audio/webm",
        ".ogg": "audio/ogg",
        ".opus": "audio/ogg",
        ".m4a": "audio/mp4",
        ".mp4": "audio/mp4",
        ".wav": "audio/wav",
        ".aac": "audio/aac",
        ".flac": "audio/flac",
    }
    if ext in mapping:
        return mapping[ext]
    guessed, _ = mimetypes.guess_type(audio_path)
    if guessed and guessed.startswith("audio/"):
        return guessed
    return "audio/mpeg"


def _collect_gemini_keys():
    """Ambil daftar kunci Gemini unik (sudah dibersihkan) dari environment."""
    out = []
    seen = set()
    for key_name in GEMINI_KEY_NAMES:
        val = _clean_secret(os.environ.get(key_name, ""))
        if not val or val in seen:
            continue
        seen.add(val)
        out.append((key_name, val, _classify_key_type(val)))
    return out


def transcribe_chunk_gemini_rest(
    api_key: str,
    audio_bytes: bytes,
    mime_type: str,
    prompt_txt: str,
    offset_sec: float,
    model_name: str = "gemini-2.5-flash",
):
    """
    Panggilan REST resmi dengan header `x-goog-api-key` + `inline_data` base64.
    Kompatibel penuh dengan format kunci BARU Google AI Studio (`AQ.`) maupun lama (`AIza`),
    dan sepenuhnya melewati `FileService.CreateFile` serta bug SDK lama.
    """
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
    gen_config = {
        "temperature": 0.0,
        "maxOutputTokens": 32768,
    }
    if model_name == "gemini-2.5-flash":
        gen_config["thinkingConfig"] = {"thinkingBudget": 0}

    payload = {
        "system_instruction": {"parts": [{"text": TRANSCRIBE_SYSTEM_PROMPT}]},
        "contents": [
            {
                "parts": [
                    {
                        "inline_data": {
                            "mime_type": mime_type,
                            "data": base64.b64encode(audio_bytes).decode("ascii"),
                        }
                    },
                    {"text": prompt_txt},
                ]
            }
        ],
        "generationConfig": gen_config,
    }
    resp = requests.post(
        url,
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        json=payload,
        timeout=300,
    )
    # Fallback aman bila model menolak maxOutputTokens > 8192
    if resp.status_code == 400 and "maxOutputTokens" in (resp.text or ""):
        payload["generationConfig"]["maxOutputTokens"] = 8192
        resp = requests.post(
            url,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            json=payload,
            timeout=300,
        )
    if resp.status_code != 200:
        raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:500]}")
    data = resp.json()
    candidates = data.get("candidates") or []
    if candidates and candidates[0].get("finishReason") == "MAX_TOKENS":
        print(f"⚠️ Peringatan: transkripsi {model_name} menyentuh batas MAX_TOKENS!")
    parts = (candidates[0].get("content") or {}).get("parts") or [] if candidates else []
    text_out = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
    return parse_timestamped_lines(text_out, offset_sec)


def transcribe_chunk_gemini(
    client,
    audio_path: str,
    offset_sec: float,
    api_key: str = "",
    model_name: str = "gemini-2.5-flash",
):
    """
    Transkripsi audio chunk dengan model Gemini pilihan.
    Prioritas 1: REST langsung pakai header `x-goog-api-key` + inline bytes (<= 14 MB) — aman untuk kunci `AQ.` & `AIza`.
    Prioritas 2: google-genai SDK inline bytes (<= 14 MB).
    Prioritas 3: client.files.upload() hanya untuk file besar (> 14 MB).
    """
    file_size = os.path.getsize(audio_path)
    mime_type = _guess_audio_mime(audio_path)
    prompt_txt = (
        "Transkripsikan secara verbatim seluruh bacaan Al-Qur'an dalam audio ini ke teks Arab "
        "apa adanya dengan format [MM:SS] teks arab. Abaikan obrolan non-Al-Qur'an."
    )
    gen_cfg = types.GenerateContentConfig(
        system_instruction=TRANSCRIBE_SYSTEM_PROMPT,
        temperature=0.0,
        max_output_tokens=32768,
    )

    if file_size <= INLINE_AUDIO_MAX_BYTES:
        with open(audio_path, "rb") as f:
            audio_bytes = f.read()

        if api_key:
            return transcribe_chunk_gemini_rest(
                api_key, audio_bytes, mime_type, prompt_txt, offset_sec, model_name=model_name
            )

        audio_part = types.Part.from_bytes(data=audio_bytes, mime_type=mime_type)
        resp = client.models.generate_content(
            model=model_name,
            contents=[audio_part, prompt_txt],
            config=gen_cfg,
        )
        return parse_timestamped_lines(resp.text or "", offset_sec)

    uploaded_file = None
    try:
        uploaded_file = client.files.upload(file=audio_path)
        while uploaded_file.state.name == "PROCESSING":
            time.sleep(1.5)
            uploaded_file = client.files.get(name=uploaded_file.name)
        if uploaded_file.state.name == "FAILED":
            raise ValueError("Upload audio gagal di server Gemini.")

        resp = client.models.generate_content(
            model=model_name,
            contents=[uploaded_file, prompt_txt],
            config=gen_cfg,
        )
        return parse_timestamped_lines(resp.text or "", offset_sec)
    finally:
        if uploaded_file is not None:
            try:
                client.files.delete(name=uploaded_file.name)
            except Exception:
                pass


def build_word_timeline(entries):
    """Ubah list (sec, teks) menjadi list token (norm_word, sec) dengan deduplikasi overlap antar potongan besar."""
    tokens = []
    for sec, txt in entries:
        words = normalisasi_arab(txt).split()
        if not words:
            continue
        # Buang overlap 4-24 kata yang sama persis dengan ujung potongan sebelumnya (hanya jika transisi overlap)
        if len(tokens) >= 5 and len(words) >= 5:
            prev_tail = [t[0] for t in tokens[-32:]]
            matched_ov = 0
            max_k = min(24, len(prev_tail), len(words))
            for k in range(max_k, 3, -1):
                if prev_tail[-k:] == words[:k]:
                    matched_ov = k
                    break
            if matched_ov > 0:
                words = words[matched_ov:]
        for w in words:
            tokens.append((w, sec))
    return tokens


def score_verse_candidates(words, anchor_idx=None, hint_surahs=None):
    """Cari seluruh kandidat ayat dari n-gram 3-kata & 2-kata + bonus kontinuitas."""
    votes = Counter()
    for i in range(len(words) - 2):
        g3 = f"{words[i]} {words[i+1]} {words[i+2]}"
        hits = _TRIGRAM_INDEX.get(g3)
        if hits and len(hits) <= 25:
            weight = 3.2 if len(hits) <= 3 else 1.8
            for v_idx in hits:
                votes[v_idx] += weight

    if not votes:
        for i in range(len(words) - 1):
            g2 = f"{words[i]} {words[i+1]}"
            hits = _BIGRAM_INDEX.get(g2)
            if hits and len(hits) <= 15:
                for v_idx in hits:
                    votes[v_idx] += 0.9

    if not votes:
        return []

    scored = []
    for v_idx, base in votes.items():
        bonus = 0.0
        v = _MUSHAF_VERSES[v_idx]
        if anchor_idx is not None:
            dist = v_idx - anchor_idx
            if 0 <= dist <= 120:
                bonus += 4.0
            elif -15 <= dist < 0:
                bonus += 1.5
        if hint_surahs and v["surah"] in hint_surahs:
            bonus += 3.5
        scored.append((base + bonus, base, v_idx))
    scored.sort(reverse=True)
    return scored


def strip_arabic_prefix(w: str) -> str:
    """Buang awalan ringan Arab (ال، و، ف، ب، ل، ك) agar 'رسل' cocok dengan 'الرسل'."""
    if not w:
        return ""
    s = w
    if s.startswith("وال") and len(s) > 4:
        return s[3:]
    if s.startswith("فال") and len(s) > 4:
        return s[3:]
    if s.startswith("بال") and len(s) > 4:
        return s[3:]
    if s.startswith("كال") and len(s) > 4:
        return s[3:]
    if s.startswith("ال") and len(s) > 3:
        return s[2:]
    if s[0] in ("و", "ف", "ب", "ل", "ك") and len(s) > 3:
        return s[1:]
    return s


def word_is_close(w_exp: str, w_spk: str) -> bool:
    """Toleransi tinggi untuk beda ejaan / tangkapan mikrofon Arab (mis. رسل vs الرسل, الصوء vs السوء)."""
    if not w_exp or not w_spk:
        return False
    if w_exp == w_spk:
        return True
    pe = strip_arabic_prefix(w_exp)
    ps = strip_arabic_prefix(w_spk)
    if pe == ps or pe == w_spk or w_exp == ps:
        return True
    if len(pe) >= 3 and len(ps) >= 3 and (pe in ps or ps in pe):
        return True
    if difflib.SequenceMatcher(None, pe, ps).ratio() >= 0.65:
        return True
    if difflib.SequenceMatcher(None, w_exp, w_spk).ratio() >= 0.68:
        return True
    return False


def phrase_recovered_in_window(expected_words, spoken_window) -> bool:
    """
    Cek apakah bacaan yang sempat ragu/diulang sebenarnya AKHIRNYA BENAR
    di sekitar jendela pengucapan (proses call memory / takrir / islah).
    """
    if not expected_words or not spoken_window:
        return False
    hits = 0
    for ew in expected_words:
        if any(word_is_close(ew, sw) for sw in spoken_window):
            hits += 1
    return (hits / max(1, len(expected_words))) >= 0.65


_BASMALAH_WORDS = {"بسم", "الله", "الرحمن", "الرحيم"}
_ISTIADZAH_WORDS = {"اعوذ", "بالله", "من", "الشيطان", "الرجيم"}


def _get_mushaf_word_prefix():
    """Prefix sum panjang kata per ayat Mushaf untuk estimasi jarak token O(1)."""
    prefix = [0]
    for v in _MUSHAF_VERSES:
        prefix.append(prefix[-1] + len(v["words"]))
    return prefix


def _expected_word_span(prefix, v_a: int, v_b: int) -> int:
    if v_b <= v_a:
        return 0
    return prefix[min(len(prefix) - 1, v_b)] - prefix[max(0, v_a)]


def _collect_global_anchor_clusters(words, hint_surahs=None):
    """
    Kumpulkan seluruh kecocokan n-gram langka (terutama trigram) di SELURUH transkrip,
    lalu kelompokkan menjadi cluster kemunculan (v_idx, tok_start, tok_end, tok_mid, weight).
    - Setiap n-gram diberi bobot berbanding terbalik dengan frekuensi di Mushaf (IDF).
    - N-gram yang diulang di dalam satu cluster hanya dihitung sekali agar takrir tidak membiaskan skor.
    - Al-Fatihah 1 (Basmalah) diabaikan jika ayat Al-Fatihah 2-7 tidak pernah muncul di transkrip.
    """
    n_tok = len(words)
    hits_by_v = defaultdict(list)

    # 1) Trigram langka (<= 12 ayat di seluruh Mushaf)
    for i in range(n_tok - 2):
        g3 = f"{words[i]} {words[i+1]} {words[i+2]}"
        hits = _TRIGRAM_INDEX.get(g3)
        if not hits or len(hits) > 12:
            continue
        cnt = len(hits)
        if cnt == 1:
            w = 4.0
        elif cnt == 2:
            w = 2.6
        elif cnt <= 4:
            w = 1.6
        elif cnt <= 8:
            w = 0.9
        else:
            w = 0.5
        for v_idx in hits:
            hits_by_v[v_idx].append((i, g3, w, 3))

    # 2) Bigram langka hanya untuk ayat pendek (<= 7 kata) atau jika temuan trigram sangat minim
    use_bigrams_all = len(hits_by_v) < 3
    for i in range(n_tok - 1):
        g2 = f"{words[i]} {words[i+1]}"
        hits = _BIGRAM_INDEX.get(g2)
        if not hits or len(hits) > 3:
            continue
        w = 0.9 if len(hits) == 1 else 0.45
        for v_idx in hits:
            if use_bigrams_all or len(_MUSHAF_VERSES[v_idx]["words"]) <= 7:
                hits_by_v[v_idx].append((i, g2, w, 2))

    if not hits_by_v:
        return []

    # Cegah Basmalah pembuka surah lain ("بسم الله الرحمن الرحيم") memicu Al-Fatihah 1 atau 3
    # jika inti Al-Fatihah (ayat 2, 4, 5, 6, 7) tidak benar-benar dibaca
    has_fatihah_body = any(
        _MUSHAF_VERSES[vi]["surah"] == 1 and _MUSHAF_VERSES[vi]["ayah"] in (2, 4, 5, 6, 7)
        for vi in hits_by_v
    )
    if not has_fatihah_body:
        hits_by_v = {
            vi: hl for vi, hl in hits_by_v.items()
            if not (_MUSHAF_VERSES[vi]["surah"] == 1 and _MUSHAF_VERSES[vi]["ayah"] in (1, 3))
        }

    clusters = []
    for v_idx, hit_list in hits_by_v.items():
        v = _MUSHAF_VERSES[v_idx]
        v_words = v["words"]
        v_len = len(v_words)
        content_set = {w for w in v_words if _is_content_word(w)} or set(v_words)
        gap_limit = max(28, min(110, v_len * 2 + 12))

        hit_list.sort(key=lambda x: x[0])
        groups = [[hit_list[0]]]
        for item in hit_list[1:]:
            if item[0] - groups[-1][-1][0] <= gap_limit:
                groups[-1].append(item)
            else:
                groups.append([item])

        hint_bonus = 1.2 if (hint_surahs and v["surah"] in hint_surahs) else 0.0
        for grp in groups:
            uniq_grams = {}
            matched_content = set()
            w_pos_sum = 0.0
            w_sum = 0.0
            for tok_i, gram, wt, span_len in grp:
                if gram not in uniq_grams or wt > uniq_grams[gram]:
                    uniq_grams[gram] = wt
                for gw in gram.split():
                    if gw in content_set:
                        matched_content.add(gw)
                pos_c = tok_i + span_len * 0.5
                w_pos_sum += pos_c * wt
                w_sum += wt

            base_weight = sum(uniq_grams.values())
            cov = len(matched_content) / max(1, len(content_set))
            tok_start = grp[0][0]
            tok_end = min(n_tok, max(t[0] + t[3] for t in grp))
            tok_mid = w_pos_sum / max(1e-6, w_sum)
            total_weight = base_weight + 1.2 * min(1.0, cov) + hint_bonus

            clusters.append({
                "v_idx": v_idx,
                "tok_start": tok_start,
                "tok_end": tok_end,
                "tok_mid": tok_mid,
                "weight": total_weight,
                "base_weight": base_weight,
                "uniq_n": len(uniq_grams),
                "cov": cov,
            })

    clusters.sort(key=lambda c: (c["tok_mid"], c["tok_start"], c["v_idx"]))
    return clusters


def _extract_anchor_chain(tokens, hint_surahs=None):
    """
    Bangun rantai anchor monotonik GLOBAL dengan Weighted Monotonic Dynamic Programming (DP).
    Keunggulan utama:
    1. Mutasyabihat (mis. Al-Baqarah 1-5 vs Luqman 1-5) diselesaikan otomatis oleh kontinuitas global:
       melompat dari Al-Baqarah 5 ke Luqman 6 kena penalti besar (~57), sedangkan Luqman 1-5 -> 6 = 0 penalti.
    2. Tidak ada lagi greedy cursor yang bisa melompat tak terkendali ke surah belakang.
    3. Mengembalikan daftar blok kontinu (b_start, b_end, anchors_dict) yang sudah tersaring dari outlier.
    """
    words = [t[0] for t in tokens]
    n_tok = len(words)
    clusters = _collect_global_anchor_clusters(words, hint_surahs=hint_surahs)
    if not clusters:
        return []

    word_prefix = _get_mushaf_word_prefix()
    k = len(clusters)
    dp = [c["weight"] for c in clusters]
    parent = [-1] * k
    lookback = 180

    for j in range(k):
        cj = clusters[j]
        vj = cj["v_idx"]
        best_prev_score = 0.0  # boleh mulai rantai baru di node j
        best_prev_idx = -1
        start_i = max(0, j - lookback)

        for i in range(start_i, j):
            ci = clusters[i]
            # Waktu baca harus maju (izinkan overlap kecil antar ayat berurutan)
            if cj["tok_mid"] < ci["tok_mid"] - 6:
                continue
            dv = vj - ci["v_idx"]
            dtok = max(0.0, cj["tok_mid"] - ci["tok_mid"])

            if dv == 0:
                # Ulangan ayat yang sama (takrir) hanya jika masih berdekatan
                if cj["tok_start"] > ci["tok_end"] + 90:
                    continue
                penalty = 0.2
            elif dv == 1:
                exp_w = _expected_word_span(word_prefix, ci["v_idx"], vj)
                slack = max(120, exp_w * 4 + 80)
                time_pen = min(10.0, (dtok - slack) / 100.0) if dtok > slack else 0.0
                penalty = -0.6 + time_pen  # bonus ringan untuk urutan persis +1
            elif 2 <= dv <= 3:
                exp_w = _expected_word_span(word_prefix, ci["v_idx"], vj)
                slack = max(140, exp_w * 4 + 90)
                time_pen = min(10.0, (dtok - slack) / 100.0) if dtok > slack else 0.0
                penalty = 0.0 + time_pen
            elif 4 <= dv <= 15:
                penalty = 0.6 * (dv - 3)
            elif 16 <= dv <= 60:
                penalty = 8.0 + 0.5 * (dv - 15)
            elif dv > 60:
                # Lompatan antar surah: hanya dipilih jika blok baru benar-benar kuat (bukan mutasyabihat!)
                penalty = 40.0 + min(40.0, dv / 200.0)
            elif -3 <= dv < 0:
                # Takrir mundur pendek 1-3 ayat
                if dtok > 120:
                    continue
                penalty = 2.0 + abs(dv) * 1.0
            else:
                continue

            cand = dp[i] - penalty
            if cand > best_prev_score:
                best_prev_score = cand
                best_prev_idx = i

        if best_prev_idx != -1:
            dp[j] = cj["weight"] + best_prev_score
            parent[j] = best_prev_idx

    # Backtrack dari node dengan skor DP tertinggi global
    end_idx = max(range(k), key=lambda idx: dp[idx])
    chain = []
    cur = end_idx
    while cur != -1:
        chain.append(clusters[cur])
        cur = parent[cur]
    chain.reverse()

    if not chain:
        return []

    # Kelompokkan rantai menjadi blok bacaan kontinu (lompatan <= 18 ayat tetap satu blok)
    raw_blocks = [[chain[0]]]
    for c in chain[1:]:
        prev_max_v = max(x["v_idx"] for x in raw_blocks[-1])
        if c["v_idx"] - prev_max_v <= 18 and c["v_idx"] >= prev_max_v - 3:
            raw_blocks[-1].append(c)
        else:
            raw_blocks.append([c])

    # Saring blok mikro-outlier yang terpisah jauh dari blok dominan (mis. sisa mutasyabihat 1-3 ayat)
    def block_weight(blk):
        return sum(x["weight"] for x in blk)

    dom_weight = max(block_weight(b) for b in raw_blocks)
    kept_blocks = []
    for blk in raw_blocks:
        bw = block_weight(blk)
        uniq_v = {x["v_idx"] for x in blk}
        if len(raw_blocks) > 1 and bw < max(12.0, dom_weight * 0.15) and len(uniq_v) <= 3:
            continue
        kept_blocks.append(blk)
    if not kept_blocks:
        kept_blocks = [max(raw_blocks, key=block_weight)]

    # Bangun peta anchor monotonik ketat per blok
    final_blocks = []
    for blk in kept_blocks:
        by_v = {}
        for c in blk:
            vi = c["v_idx"]
            if vi not in by_v:
                by_v[vi] = dict(c)
            else:
                prev = by_v[vi]
                # Gabungkan pengulangan dekat dari ayat yang sama; jika jauh ambil yang lebih kuat/akhir
                if c["tok_start"] <= prev["tok_end"] + 120:
                    prev["tok_start"] = min(prev["tok_start"], c["tok_start"])
                    prev["tok_end"] = max(prev["tok_end"], c["tok_end"])
                    prev["tok_mid"] = (prev["tok_start"] + prev["tok_end"]) * 0.5
                    prev["weight"] = max(prev["weight"], c["weight"])
                elif c["weight"] >= prev["weight"] * 0.9:
                    by_v[vi] = dict(c)

        # Pastikan urutan token non-decreasing seiring v_idx naik
        sorted_vs = sorted(by_v.keys())
        mono_anchors = {}
        last_start = -1
        for vi in sorted_vs:
            anc = by_v[vi]
            if anc["tok_end"] < last_start - 8:
                continue
            if anc["tok_start"] < last_start:
                anc["tok_start"] = last_start
            if anc["tok_end"] < anc["tok_start"] + 1:
                anc["tok_end"] = min(n_tok, anc["tok_start"] + 1)
            mono_anchors[vi] = anc
            last_start = anc["tok_start"]

        if not mono_anchors:
            continue
        b_start = min(mono_anchors.keys())
        b_end = max(mono_anchors.keys())
        final_blocks.append((b_start, b_end, mono_anchors))

    return final_blocks


_COMMON_AR_STOPWORDS = {
    "من", "في", "الي", "علي", "عن", "مع", "ان", "لا", "ما", "هو", "هي",
    "هم", "هن", "كم", "كن", "نا", "يا", "او", "ام", "بل", "قد", "ثم",
    "لم", "لن", "اذ", "اذا", "كل", "له", "لها", "لهم", "به", "بها", "بهم",
    "منه", "منها", "منهم", "فيه", "فيها", "فيهم", "عليه", "عليها", "عليهم",
    "الذي", "الذين", "التي", "هذا", "هذه", "ذلك", "تلك", "كان", "كانوا",
    "والله", "الله", "قال", "قالوا", "وما", "ولا", "وان", "ومن", "فان", "ولا",
}


def _is_content_word(w: str) -> bool:
    return bool(w) and len(w) >= 3 and w not in _COMMON_AR_STOPWORDS


def _find_best_verse_alignment(v_words, local_words, local_offset, tokens_len):
    """
    Cari KEMUNCULAN TERBAIK / TERAKHIR (final attempt) untuk SATU ayat di dalam jendela kronologisnya.
    Jika pembaca mengulang ayat/kalimat berkali-kali (recall memory), yang dinilai HANYA hasil akhirnya!
    """
    if not v_words or not local_words:
        return None

    m = len(v_words)
    lw = len(local_words)

    # Seed cluster HANYA dari kata konten (hindari false-match akibat kata umum هم/من/في/لهم dari ayat sebelah!)
    seed_v_words = [w for w in v_words if _is_content_word(w)]
    if not seed_v_words:
        seed_v_words = v_words

    matched_pos = []
    for j, sw in enumerate(local_words):
        if any(word_is_close(ew, sw) for ew in seed_v_words):
            matched_pos.append(j)
    if not matched_pos:
        return None

    # Kelompokkan posisi cocok menjadi kandidat percobaan (attempts)
    gap_limit = max(12, min(40, m + 6))
    clusters = [[matched_pos[0]]]
    for p in matched_pos[1:]:
        if p - clusters[-1][-1] <= gap_limit:
            clusters[-1].append(p)
        else:
            clusters.append([p])

    best_info = None
    best_score = -1.0
    for c_idx, c_pos in enumerate(clusters):
        c_start = max(0, c_pos[0] - 3)
        c_end = min(lw, c_pos[-1] + 4)
        span = local_words[c_start:c_end]
        sm = difflib.SequenceMatcher(None, v_words, span, autojunk=False)
        cov = 0
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == "equal":
                cov += (i2 - i1)
            elif tag == "replace" and (i2 - i1) == (j2 - j1):
                cov += sum(1 for e, s in zip(v_words[i1:i2], span[j1:j2]) if word_is_close(e, s))
        ratio = cov / max(1, m)
        # Tie-breaker ringan ke percobaan TERAKHIR (hasil ending yang sudah diperbaiki!)
        recency_bonus = 0.03 * (c_idx / max(1, len(clusters)))
        score = ratio + recency_bonus
        if score > best_score:
            best_score = score
            best_info = (c_start, c_end, ratio, cov, sm)

    if best_info is None:
        return None

    c_start, c_end, ratio, cov, sm = best_info
    abs_start = local_offset + c_start
    abs_end = min(tokens_len, local_offset + c_end)
    return {
        "c_start": c_start,
        "c_end": c_end,
        "abs_start": abs_start,
        "abs_end": abs_end,
        "ratio": ratio,
        "cov": cov,
        "span": local_words[c_start:c_end],
        "sm": sm,
    }


def _neighbor_word_pool(v_idx, back=2, fwd=1):
    """Kumpulkan kata dari ayat sekitar + basmalah/istiadzah agar takrir transisi antar surah/ayat tidak dianggap salah."""
    pool = list(_BASMALAH_WORDS) + list(_ISTIADZAH_WORDS)
    lo = max(0, v_idx - back)
    hi = min(len(_MUSHAF_VERSES) - 1, v_idx + fwd)
    for idx in range(lo, hi + 1):
        pool.extend(_MUSHAF_VERSES[idx]["words"])
    return pool


def _in_word_pool(w, pool):
    return any(word_is_close(w, pw) for pw in pool)


def _extend_block_edges(words, b_start, b_end, mono_anchors, prev_block_end_tok=0, next_block_start_tok=None):
    """
    Perluas tepi awal/akhir blok hingga maksimal 4 ayat pendek/muqatta'at (seperti 'الم' pada Luqman 1 / As-Sajdah 1)
    yang tidak memiliki trigram, HANYA jika benar-benar terdengar di dekat anchor tepi blok.
    """
    n_tok = len(words)
    if next_block_start_tok is None:
        next_block_start_tok = n_tok

    # Perluas mundur (awal blok)
    cur_start = b_start
    first_tok = mono_anchors[b_start]["tok_start"]
    cur_tok_hi = first_tok
    for _ in range(4):
        cand_v = cur_start - 1
        if cand_v < 0:
            break
        v = _MUSHAF_VERSES[cand_v]
        vw = v["words"]
        m = len(vw)
        if m == 0:
            break
        # Jangan mundur melintasi batas surah sebelumnya kecuali kecocokannya sangat tinggi
        cross_surah = (v["surah"] != _MUSHAF_VERSES[cur_start]["surah"])
        lo = max(prev_block_end_tok, cur_tok_hi - max(14, m * 4 + 12))
        hi = min(n_tok, cur_tok_hi + 4)
        if hi <= lo:
            break
        local = words[lo:hi]
        if m == 1:
            hit_pos = [j for j, sw in enumerate(local) if sw == vw[0]]
            if not hit_pos or cross_surah:
                break
            p = lo + hit_pos[-1]
            mono_anchors[cand_v] = {
                "v_idx": cand_v, "tok_start": p, "tok_end": min(n_tok, p + 1),
                "tok_mid": p + 0.5, "weight": 1.0,
            }
            cur_start = cand_v
            cur_tok_hi = p
        else:
            best = _find_best_verse_alignment(vw, local, lo, n_tok)
            min_ratio = 0.72 if cross_surah else 0.55
            if best and best["ratio"] >= min_ratio:
                mono_anchors[cand_v] = {
                    "v_idx": cand_v, "tok_start": best["abs_start"], "tok_end": best["abs_end"],
                    "tok_mid": (best["abs_start"] + best["abs_end"]) * 0.5, "weight": 1.5,
                }
                cur_start = cand_v
                cur_tok_hi = best["abs_start"]
            else:
                break

    # Perluas maju (akhir blok)
    cur_end = b_end
    last_tok = mono_anchors[b_end]["tok_end"]
    cur_tok_lo = last_tok
    for _ in range(4):
        cand_v = cur_end + 1
        if cand_v >= len(_MUSHAF_VERSES):
            break
        v = _MUSHAF_VERSES[cand_v]
        vw = v["words"]
        m = len(vw)
        if m == 0:
            break
        cross_surah = (v["surah"] != _MUSHAF_VERSES[cur_end]["surah"])
        lo = max(0, cur_tok_lo - 4)
        hi = min(next_block_start_tok, cur_tok_lo + max(18, m * 4 + 16))
        if hi <= lo:
            break
        local = words[lo:hi]
        if m == 1:
            hit_pos = [j for j, sw in enumerate(local) if sw == vw[0]]
            if not hit_pos or cross_surah:
                break
            p = lo + hit_pos[0]
            mono_anchors[cand_v] = {
                "v_idx": cand_v, "tok_start": p, "tok_end": min(n_tok, p + 1),
                "tok_mid": p + 0.5, "weight": 1.0,
            }
            cur_end = cand_v
            cur_tok_lo = p + 1
        else:
            best = _find_best_verse_alignment(vw, local, lo, n_tok)
            min_ratio = 0.72 if cross_surah else 0.55
            if best and best["ratio"] >= min_ratio:
                mono_anchors[cand_v] = {
                    "v_idx": cand_v, "tok_start": best["abs_start"], "tok_end": best["abs_end"],
                    "tok_mid": (best["abs_start"] + best["abs_end"]) * 0.5, "weight": 1.5,
                }
                cur_end = cand_v
                cur_tok_lo = best["abs_end"]
            else:
                break

    return cur_start, cur_end, mono_anchors


def align_transcript_to_mushaf(tokens, hint_surahs=None):
    """
    Inti v7 — FULL UTUH, GLOBAL MONOTONIK DP, TERKUNCI ANCHOR & RAMAH PEMULA (CALL MEMORY / TAKRIR):
    1. Menyelaraskan SELURUH transkrip dengan Weighted Monotonic DP sehingga mutasyabihat
       (mis. Al-Fatihah/Al-Baqarah 1-5 vs Luqman 1-5) terselesaikan otomatis oleh kontinuitas global.
    2. Mengunci jendela pencarian SETIAP ayat di antara anchor kiri dan anchor kanan hasil DP —
       mustahil terjadi domino snowball drift ke ayat/surah yang lebih belakang!
    3. MENGABAIKAN pengulangan kata / kalimat / ayat (takrir / proses recall memory) & basmalah transisi
       selama hasil akhirnya benar.
    4. HANYA melaporkan kesalahan besar:
       - Ayat terlewat (tidak terbaca sama sekali di dalam rentang anchor-nya)
       - Melompati / mengurangi >= 3 kata penting berurutan dalam satu ayat (belum diperbaiki di ending)
       - Menambahi >= 3 kata asing berurutan (bukan takrir ayat ini / ayat sekitar / basmalah)
       - Salah baca frasa >= 2 kata / ganti kalimat yang belum dibetulkan sampai akhir percobaan
    """
    global _LAST_VERSE_IDX
    if len(tokens) < 4:
        return None

    words = [t[0] for t in tokens]
    n_tok = len(tokens)

    dp_blocks = _extract_anchor_chain(tokens, hint_surahs=hint_surahs)
    if not dp_blocks:
        return None

    # Perluas tepi awal/akhir tiap blok secara hati-hati (mis. Luqman 1 'الم' atau ayat penutup pendek)
    extended_blocks = []
    for idx, (b_start, b_end, mono_anchors) in enumerate(dp_blocks):
        prev_tok = dp_blocks[idx - 1][2][dp_blocks[idx - 1][1]]["tok_end"] if idx > 0 else 0
        next_tok = dp_blocks[idx + 1][2][dp_blocks[idx + 1][0]]["tok_start"] if idx + 1 < len(dp_blocks) else n_tok
        eb_start, eb_end, eb_anchors = _extend_block_edges(
            words, b_start, b_end, mono_anchors,
            prev_block_end_tok=prev_tok,
            next_block_start_tok=next_tok,
        )
        extended_blocks.append((eb_start, eb_end, eb_anchors))

    all_koreksi = {}
    range_blocks = []

    for b_idx, (b_start, b_end, mono_anchors) in enumerate(extended_blocks):
        range_blocks.append((b_start, b_end))
        anchor_keys = sorted(mono_anchors.keys())
        block_tok_lo = mono_anchors[anchor_keys[0]]["tok_start"]
        block_tok_hi = mono_anchors[anchor_keys[-1]]["tok_end"]
        prev_block_tok_hi = extended_blocks[b_idx - 1][2][extended_blocks[b_idx - 1][1]]["tok_end"] if b_idx > 0 else 0
        next_block_tok_lo = extended_blocks[b_idx + 1][2][extended_blocks[b_idx + 1][0]]["tok_start"] if b_idx + 1 < len(extended_blocks) else n_tok

        def neighbor_anchors(v_idx):
            left_a = None
            right_a = None
            for ak in anchor_keys:
                if ak < v_idx:
                    left_a = mono_anchors[ak]
                elif ak > v_idx and right_a is None:
                    right_a = mono_anchors[ak]
                    break
            return left_a, right_a

        def estimate_tok_pos(v_idx):
            if v_idx in mono_anchors:
                return int(mono_anchors[v_idx]["tok_mid"])
            left_a, right_a = neighbor_anchors(v_idx)
            if left_a and right_a:
                frac = (v_idx - left_a["v_idx"]) / max(1, right_a["v_idx"] - left_a["v_idx"])
                return int(left_a["tok_mid"] + frac * (right_a["tok_mid"] - left_a["tok_mid"]))
            if left_a:
                return min(n_tok - 1, int(left_a["tok_end"]) + (v_idx - left_a["v_idx"]) * 10)
            if right_a:
                return max(0, int(right_a["tok_start"]) - (right_a["v_idx"] - v_idx) * 10)
            return block_tok_lo

        last_tok_cursor = max(prev_block_tok_hi, block_tok_lo - 10)

        for v_idx in range(b_start, b_end + 1):
            v = _MUSHAF_VERSES[v_idx]
            v_words = v["words"]
            m = len(v_words)
            if m == 0:
                continue

            left_a, right_a = neighbor_anchors(v_idx)
            est_pos = estimate_tok_pos(v_idx)

            # KUNCI KERAS batas pencarian di antara anchor kiri & anchor kanan!
            is_adj_right = bool(right_a and right_a["v_idx"] == v_idx + 1)
            right_slack = 2 if is_adj_right else 14
            hard_lo = max(prev_block_tok_hi, left_a["tok_start"] - 6) if left_a else max(prev_block_tok_hi, block_tok_lo - 20)
            hard_hi = min(next_block_tok_lo, right_a["tok_start"] + right_slack) if right_a else min(next_block_tok_lo, block_tok_hi + max(25, m * 2))

            if v_idx in mono_anchors:
                anc = mono_anchors[v_idx]
                pad_lo = max(10, min(32, m * 2))
                pad_hi = max(10, min(35, m * 2))
                win_lo = max(hard_lo, anc["tok_start"] - pad_lo)
                right_cap = min(next_block_tok_lo, right_a["tok_start"] + right_slack) if right_a else n_tok
                win_hi = min(right_cap, max(hard_hi, anc["tok_end"] + pad_hi))
                if win_hi <= win_lo:
                    win_lo = max(0, anc["tok_start"] - 4)
                    win_hi = min(n_tok, anc["tok_end"] + 4)
            else:
                # Ayat non-anchor (di antara dua anchor): terjebak ketat di dalam celahnya sendiri!
                win_lo = max(hard_lo, min(last_tok_cursor - 8, max(hard_lo, hard_hi - max(10, m))))
                win_hi = max(win_lo, hard_hi)

            if win_hi <= win_lo:
                if v_idx not in mono_anchors and m >= 3:
                    est_sec = tokens[min(n_tok - 1, max(0, est_pos))][1]
                    all_koreksi[v_idx] = (est_sec, "Ayat terlewat (tidak terbaca)", "ayat_terlewat")
                continue

            local_words = words[win_lo:win_hi]
            best = _find_best_verse_alignment(v_words, local_words, win_lo, n_tok)

            # Hitung cakupan kata konten kumulatif (abaikan stopword agar tidak ketipu هم/من/في dari ayat sebelah!)
            content_v = [w for w in v_words if _is_content_word(w)] or v_words
            cumulative_content = sum(
                1 for ew in content_v if any(word_is_close(ew, sw) for sw in local_words)
            ) / max(1, len(content_v))

            # 1) DETEKSI AYAT TERLEWAT PENUH (pencarian ulang TETAP dikunci di antara anchor kiri & kanan!)
            if (best is None or best["ratio"] < 0.40) and cumulative_content < 0.45:
                wide_lo = max(prev_block_tok_hi, left_a["tok_start"] - 10) if left_a else max(prev_block_tok_hi, block_tok_lo - 25)
                wide_hi = min(next_block_tok_lo, right_a["tok_end"] + 10) if right_a else min(next_block_tok_lo, block_tok_hi + 25)
                wide_words = words[wide_lo:wide_hi] if wide_hi > wide_lo else local_words
                wide_cov = sum(
                    1 for ew in content_v if any(word_is_close(ew, sw) for sw in wide_words)
                ) / max(1, len(content_v))
                if wide_cov < 0.45 and m >= 3 and v_idx not in mono_anchors:
                    est_sec = tokens[min(n_tok - 1, max(0, est_pos))][1]
                    all_koreksi[v_idx] = (est_sec, "Ayat terlewat (tidak terbaca)", "ayat_terlewat")
                continue

            if best is None:
                continue

            # Geser cursor maju HANYA di dalam batas hard_hi (mustahil snowball ke surah belakang!)
            next_cursor = max(best["abs_start"], best["abs_end"] - 4)
            cap_cursor = right_a["tok_start"] + right_slack if right_a else n_tok
            last_tok_cursor = max(last_tok_cursor, min(cap_cursor, next_cursor))

            # 2) Evaluasi detail HANYA di dalam batas ayat v ini (bukan ayat sebelah!)
            span = best["span"]
            sm = best["sm"]
            opcodes = sm.get_opcodes()
            high_coverage = best["ratio"] >= 0.90
            neighbor_pool = _neighbor_word_pool(v_idx, back=3, fwd=1)

            # Pool pemulihan: kumpulkan token non-equal (takrir/perbaikan di tengah ayat) + ekor singkat pasca-ayat
            # agar kata yang SUDAH terpakai di bagian `equal` tidak menutupi klausa lain yang benar-benar terlewat!
            tail_hi = min(n_tok, best["abs_end"] + max(18, min(35, m)))
            if right_a:
                tail_hi = min(tail_hi, max(best["abs_end"], right_a["tok_start"] + (4 if is_adj_right else 12)))
            recovery_pool = []
            for tag, _i1, _i2, j1, j2 in opcodes:
                if tag in ("insert", "replace"):
                    recovery_pool.extend(span[j1:j2])
            recovery_pool.extend(words[best["abs_end"]:tail_hi])

            real_issues = []
            for tag, i1, i2, j1, j2 in opcodes:
                if tag == "equal":
                    continue

                exp_slice = v_words[i1:i2]
                spk_slice = span[j1:j2]

                # A) Tambahan kata asing di tengah bacaan (abaikan tepi awal/akhir ayat, takrir/recall, & basmalah!)
                # Jika ayat secara keseluruhan sudah >= 90% benar, hanya laporkan sisipan asing yang benar-benar besar (>= 4 kata).
                if tag == "insert":
                    if i1 == 0 or i1 == m:
                        continue
                    min_foreign = 4 if high_coverage else 3
                    if len(spk_slice) < min_foreign:
                        continue
                    foreign = [sw for sw in spk_slice if not _in_word_pool(sw, neighbor_pool)]
                    if len(foreign) >= min_foreign:
                        real_issues.append((
                            best["abs_start"] + j1,
                            "Tambahan kata: " + " ".join(foreign[:8]),
                            "tambah_kata",
                            len(foreign),
                        ))
                    continue

                if high_coverage:
                    continue

                # B) Kata / kalimat terlewat di dalam ayat ini
                if tag == "delete":
                    if len(exp_slice) < 3:
                        continue
                    truly_missing = [
                        ew for ew in exp_slice
                        if not any(word_is_close(ew, sw) for sw in recovery_pool)
                    ]
                    if len(truly_missing) < 3:
                        continue
                    if len(truly_missing) == 3 and (i1 == 0 or i2 == m):
                        continue
                    real_issues.append((
                        best["abs_start"] + j1,
                        "Terlewat: " + " ".join(truly_missing[:8]),
                        "kurang_kata",
                        len(truly_missing),
                    ))
                    continue

                # C) Salah baca / ganti kalimat (replace) — abaikan salah ucap yg diperbaiki & abaikan takrir!
                if tag == "replace":
                    exp_join = "".join(exp_slice)
                    spk_join = "".join(spk_slice)
                    if word_is_close(exp_join, spk_join) or difflib.SequenceMatcher(None, exp_join, spk_join).ratio() >= 0.68:
                        continue
                    if len(exp_slice) == len(spk_slice) and all(word_is_close(e, s) for e, s in zip(exp_slice, spk_slice)):
                        continue
                    exp_txt = " ".join(exp_slice)
                    spk_txt = " ".join(spk_slice)
                    if difflib.SequenceMatcher(None, exp_txt, spk_txt).ratio() >= 0.60:
                        continue
                    if spk_slice and all(_in_word_pool(sw, neighbor_pool) for sw in spk_slice):
                        unrecovered = [ew for ew in exp_slice if not any(word_is_close(ew, sw) for sw in recovery_pool)]
                        if len(unrecovered) < 3:
                            continue
                    if phrase_recovered_in_window(exp_slice, recovery_pool):
                        continue
                    if len(exp_slice) < 2 and len(spk_slice) < 2:
                        continue
                    real_issues.append((
                        best["abs_start"] + j1,
                        "Salah baca / tertukar: " + spk_txt[:110],
                        "salah_kata",
                        max(len(exp_slice), len(spk_slice)),
                    ))

            if real_issues:
                prio = {"kurang_kata": 3, "salah_kata": 2, "tambah_kata": 1}
                real_issues.sort(key=lambda x: (prio.get(x[2], 0), x[3]), reverse=True)
                tok_pos, note, jenis, _sev = real_issues[0]
                sec = tokens[min(n_tok - 1, max(0, tok_pos))][1]
                all_koreksi[v_idx] = (sec, note, jenis)

    last_v_idx = range_blocks[-1][1]
    _LAST_VERSE_IDX = last_v_idx
    v_end = _MUSHAF_VERSES[last_v_idx]

    label_parts = []
    for s_idx, e_idx in range_blocks:
        vs = _MUSHAF_VERSES[s_idx]
        ve = _MUSHAF_VERSES[e_idx]
        label_parts.append(f"{vs['name']} Ayat {vs['ayah']} s/d {ve['name']} Ayat {ve['ayah']}")
    cakupan_label = ", ".join(label_parts)

    item_koreksi = []
    last_sec_shown = 0.0
    for v_idx in sorted(all_koreksi.keys()):
        sec, salah_txt, _jenis = all_koreksi[v_idx]
        safe_sec = max(last_sec_shown, sec)
        last_sec_shown = safe_sec
        v = _MUSHAF_VERSES[v_idx]
        item_koreksi.append(
            f"● {v['name']} Ayat {v['ayah']} (Menit {format_mmss(safe_sec)})\n{salah_txt} --- {v['uthmani']}"
        )

    blok_koreksi = "\n\n".join(item_koreksi) if item_koreksi else "Lancar Sempurna"
    return (
        f"🏁 AYAT TERAKHIR YANG BENAR-BENAR DIBACA DAN JANGAN NGARANG: {v_end['name']} Ayat {v_end['ayah']}\n"
        f"{v_end['uthmani']}\n\n"
        "=========================================\n"
        "📖 CAKUPAN BACAAN:\n"
        f"{cakupan_label}\n\n"
        "=========================================\n"
        "⚠️ DETAIL KOREKSI (TEKS ARAB):\n"
        "=========================================\n"
        f"{blok_koreksi}"
    )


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
    detected_keys = _collect_gemini_keys()
    return {
        "status": "ok",
        "engine": "ASR + Silence-Aware Waqaf Cutter + Global DP Alignment v7.0",
        "models_priority": list(GEMINI_MODELS_PRIORITY),
        "mushaf_loaded": len(_MUSHAF_VERSES),
        "ffmpeg_available": bool(shutil.which("ffmpeg")),
        "groq_whisper_ready": bool(_clean_secret(GROQ_API_KEY)),
        "gemini_keys_count": len(detected_keys),
        "gemini_keys_info": [{"name": nm, "type": tp} for nm, _val, tp in detected_keys],
        "quick_check_url": "/test-keys",
    }


@app.get("/test-keys")
def test_gemini_keys():
    """Cek cepat model aktif (auto-discover) & status kuota tiap kunci Gemini tanpa membocorkan isi kunci."""
    detected_keys = _collect_gemini_keys()
    results = []
    ready_pairs = 0
    for key_name, api_key, key_type in detected_keys:
        discovered = _discover_available_models(api_key)
        candidates = discovered[:6] if discovered else list(GEMINI_MODELS_PRIORITY)
        row = {
            "name": key_name,
            "type": key_type,
            "discovered_models": discovered,
            "models": {},
        }
        for model_name in candidates:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
            try:
                r = requests.post(
                    url,
                    headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                    json={"contents": [{"parts": [{"text": "ok"}]}], "generationConfig": {"maxOutputTokens": 4}},
                    timeout=15,
                )
                if r.status_code == 200:
                    row["models"][model_name] = "OK (SIAP)"
                    ready_pairs += 1
                else:
                    summary = _summarize_api_error(RuntimeError(f"HTTP {r.status_code}: {r.text[:600]}"))
                    if r.status_code == 429:
                        detail = re.sub(r"\s+", " ", r.text or "")[:180]
                        row["models"][model_name] = f"{summary} | {detail}"
                    else:
                        row["models"][model_name] = summary
            except Exception as e:
                row["models"][model_name] = _summarize_api_error(e)
        results.append(row)
    return {
        "status": "ok" if ready_pairs > 0 else "no_ready_quota",
        "ready_key_model_pairs": ready_pairs,
        "results": results,
    }


def proses_audio_pipeline(file_path: str, surah_hint: str = None):
    available_keys = _collect_gemini_keys()
    if not os.path.exists(file_path) or os.path.getsize(file_path) < 2048:
        if os.path.exists(file_path):
            try:
                os.remove(file_path)
            except Exception:
                pass
        return

    mushaf_ok = load_full_mushaf()
    # Kirim 1 file audio utuh hingga ~58 menit; hanya potong di jeda waqaf bila > 58 menit
    parts = split_audio_ffmpeg(file_path, chunk_sec=3000, overlap_sec=8)
    all_entries = []
    last_error = None
    pair_errors = {}
    dead_keys = set()        # kunci 401/403 — jangan buang waktu mencoba ulang
    exhausted_pairs = set()  # (key_name, model) yang kuota harian habis atau 404
    transcribe_success_any = False
    n_keys = len(available_keys)

    # Auto-discover model Flash/Transcribe yang benar-benar aktif per kunci
    models_by_key = {}
    all_candidate_models = list(GEMINI_MODELS_PRIORITY)
    for key_name, api_key, _key_type in available_keys:
        disc = _discover_available_models(api_key)
        models_by_key[key_name] = disc if disc else list(GEMINI_MODELS_PRIORITY)
        for m in disc:
            if m not in all_candidate_models:
                all_candidate_models.append(m)
    all_candidate_models.sort(key=_rank_model_name)

    try:
        for p_idx, (part_path, offset_sec, is_temp) in enumerate(parts):
            # 1) Coba Groq Whisper dulu (jika GROQ_API_KEY diset)
            part_entries = transcribe_with_groq(part_path)
            if part_entries is not None:
                transcribe_success_any = True
                all_entries.extend([(offset_sec + s, t) for s, t in part_entries])
                continue

            # 2) Multi-model auto-discover + round-robin keys (tiap model punya kuota terpisah!)
            if p_idx > 0:
                time.sleep(1.5)

            part_done = False
            is_inline = os.path.getsize(part_path) <= INLINE_AUDIO_MAX_BYTES
            for attempt in range(2):
                retry_wait_sec = 0.0
                for model_name in all_candidate_models:
                    if part_done:
                        break
                    for k_offset in range(n_keys):
                        key_name, api_key, key_type = available_keys[(p_idx + k_offset) % n_keys]
                        if key_name in dead_keys or (key_name, model_name) in exhausted_pairs:
                            continue
                        if model_name not in models_by_key.get(key_name, ()):
                            continue
                        try:
                            client = None if is_inline else genai.Client(api_key=api_key)
                            part_entries = transcribe_chunk_gemini(
                                client,
                                part_path,
                                offset_sec,
                                api_key=api_key,
                                model_name=model_name,
                            )
                            all_entries.extend(part_entries)
                            transcribe_success_any = True
                            part_done = True
                            break
                        except Exception as e:
                            last_error = e
                            err_s = str(e)
                            pair_label = f"{key_name} [{key_type}] / {model_name}"
                            pair_errors[pair_label] = f"{pair_label}: {_summarize_api_error(e)}"
                            print(f"⚠️ Transkripsi gagal pada {pair_label}: {err_s[:220]}")
                            if "401" in err_s or "403" in err_s or "ACCESS_TOKEN_TYPE_UNSUPPORTED" in err_s or "API_KEY_INVALID" in err_s:
                                dead_keys.add(key_name)
                            elif "404" in err_s or "NOT_FOUND" in err_s:
                                exhausted_pairs.add((key_name, model_name))
                            elif "429" in err_s or "RESOURCE_EXHAUSTED" in err_s:
                                if _is_daily_quota_error(err_s):
                                    exhausted_pairs.add((key_name, model_name))
                                else:
                                    retry_wait_sec = max(retry_wait_sec, _extract_retry_delay_sec(err_s))
                            continue

                if part_done or retry_wait_sec <= 0 or attempt == 1:
                    break
                print(f"⏳ Rate limit sementara (RPM/TPM). Menunggu {retry_wait_sec:.0f}s lalu coba lagi...")
                time.sleep(retry_wait_sec)

            if not part_done and last_error:
                print(f"⚠️ Bagian {format_mmss(offset_sec)} gagal ditranskripsi.")
    finally:
        # Bersihkan file potongan sementara
        for part_path, _off, is_temp in parts:
            if is_temp and os.path.exists(part_path):
                try:
                    os.remove(part_path)
                except Exception:
                    pass
        parts_dir = f"{file_path}_parts"
        if os.path.isdir(parts_dir):
            try:
                shutil.rmtree(parts_dir)
            except Exception:
                pass

    if not transcribe_success_any:
        if not available_keys and not _clean_secret(GROQ_API_KEY):
            error_msg = (
                "Tidak ada API key Gemini yang terbaca di Hugging Face Space Secrets. "
                "Tambahkan GEMINI_API_KEY (format AQ. atau AIza dari Google AI Studio)."
            )
        else:
            ringkasan = " | ".join(pair_errors.values()) if pair_errors else str(last_error)
            error_msg = f"Seluruh mesin transkripsi gagal / kuota habis. Ringkasan per kunci & model: {ringkasan}"
        try:
            requests.post(GSCRIPT_URL, json={"menit": "ERROR SYSTEM", "bacaan_saya": error_msg}, timeout=20)
        except Exception:
            pass
    else:
        tokens = build_word_timeline(all_entries)
        hint_surahs = parse_surah_hint_numbers(surah_hint)
        hasil_akhir = align_transcript_to_mushaf(tokens, hint_surahs=hint_surahs) if (mushaf_ok and tokens) else None

        if not hasil_akhir:
            hasil_akhir = (
                "🏁 AYAT TERAKHIR YANG BENAR-BENAR DIBACA DAN JANGAN NGARANG: Perlu Verifikasi Audio\n"
                "(Tidak cukup kata Arab Al-Qur'an yang jelas untuk dicocokkan ke Mushaf)\n\n"
                "=========================================\n"
                "📖 CAKUPAN BACAAN:\n"
                "Tidak teridentifikasi secara pasti\n\n"
                "=========================================\n"
                "⚠️ DETAIL KOREKSI (TEKS ARAB):\n"
                "=========================================\n"
                "Pastikan suara bacaan cukup dekat dengan mikrofon"
            )

        try:
            requests.post(
                GSCRIPT_URL,
                json={"menit": "Sesi Murojaah Lengkap", "bacaan_saya": hasil_akhir},
                timeout=20,
            )
            sync_murojaah_ke_rutinitas(hasil_akhir)
        except Exception as e:
            print(f"⚠️ Gagal kirim hasil ke Sheets: {e}")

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

            background_tasks.add_task(proses_audio_pipeline, merged_file_path, surah_hint)
            return {"status": "success", "message": "Semua bagian berhasil diterima dan digabungkan. Proses analisis v3 dimulai."}
        else:
            return {"status": "success", "message": f"Bagian {chunk_index + 1}/{total_chunks} berhasil disimpan."}
    else:
        ext = os.path.splitext(file.filename)[1] or ".mp3"
        file_location = f"master_{int(time.time())}{ext}"
        with open(file_location, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        background_tasks.add_task(proses_audio_pipeline, file_location, surah_hint)
        return {"status": "success", "message": "Berkas audio utuh berhasil diterima."}


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=7860)
