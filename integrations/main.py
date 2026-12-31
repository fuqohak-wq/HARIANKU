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
    "Tugas SATU-SATUNYA: ketik ulang kata-kata Arab yang BENAR-BENAR diucapkan pembaca secara APA ADANYA "
    "(verbatim, termasuk jika pembaca salah ucap, melompat, atau mengulang kata).\n"
    "ATURAN KETAT:\n"
    "1. JANGAN PERNAH memperbaiki bacaan pembaca ke versi Mushaf jika ia memang salah ucap — tulis persis apa yang terdengar!\n"
    "2. JANGAN menulis nomor surah, nomor ayat, penjelasan, atau teks Latin/Indonesia/terjemahan.\n"
    "3. ABAIKAN obrolan harian (Bahasa Indonesia/Jawa/Inggris), sapaan, batuk, tertawa, TV, atau suara orang lain di latar.\n"
    "4. Gunakan penanda waktu kasar per ~15-30 detik dengan format baris: `[MM:SS] teks arab yang terdengar`.\n"
    "5. Jika benar-benar tidak ada bacaan Al-Qur'an sama sekali di potongan audio ini, balas persis: KOSONG"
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


def split_audio_ffmpeg(file_path: str, chunk_sec: int = 540, overlap_sec: int = 4):
    """
    Potong audio secara CERDAS di titik jeda napas / waqaf (silence-aware) sekitar tiap 9 menit
    dengan overlap aman 4 detik & kompresi suara 32k mono 16kHz (~2.2 MB per 9 menit).
    Mengurangi jumlah panggilan API ~3x lipat (jauh lebih hemat kuota!) sekaligus meminimalkan potongan kalimat.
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

    # Audio <= 11 menit tidak perlu dipotong (cukup kompres jika > 10 MB agar aman inline!)
    if dur_sec > 0 and dur_sec <= chunk_sec + 120:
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
        "maxOutputTokens": 8192,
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
        timeout=180,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:500]}")
    data = resp.json()
    candidates = data.get("candidates") or []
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
        max_output_tokens=8192,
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
    """Ubah list (sec, teks) menjadi list token (norm_word, sec) dengan deduplikasi overlap."""
    tokens = []
    for sec, txt in entries:
        words = normalisasi_arab(txt).split()
        if not words:
            continue
        # Buang overlap 3-8 kata yang sama persis dengan ujung potongan sebelumnya
        if len(tokens) >= 4 and len(words) >= 4:
            prev_tail = [t[0] for t in tokens[-18:]]
            matched_ov = 0
            max_k = min(10, len(prev_tail), len(words))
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


def align_single_cluster(tokens_seg, cluster_idxs):
    """Selaraskan satu segmen transkrip ke rentang ayat Mushaf secara sangat ramah untuk latihan."""
    words = [t[0] for t in tokens_seg]
    first_hit = cluster_idxs[0]
    last_hit = cluster_idxs[-1]
    win_start = max(0, first_hit - 4)
    win_end = min(len(_MUSHAF_VERSES) - 1, last_hit + 5)

    mushaf_words = []
    mushaf_v_map = []
    for v_idx in range(win_start, win_end + 1):
        vw = _MUSHAF_VERSES[v_idx]["words"]
        mushaf_words.extend(vw)
        mushaf_v_map.extend([v_idx] * len(vw))
    if not mushaf_words:
        return None

    sm = difflib.SequenceMatcher(None, mushaf_words, words, autojunk=False)
    blocks = [b for b in sm.get_matching_blocks() if b.size >= 2]
    if not blocks:
        return None

    matched_v_start = mushaf_v_map[blocks[0].a]
    matched_v_end = mushaf_v_map[blocks[-1].a + blocks[-1].size - 1]
    if matched_v_end < matched_v_start:
        return None

    matched_count = sum(b.size for b in blocks)
    if matched_count < 4 or (matched_count / max(1, len(words))) < 0.14:
        return None

    rec_m_words = []
    rec_m_vmap = []
    for v_idx in range(matched_v_start, matched_v_end + 1):
        vw = _MUSHAF_VERSES[v_idx]["words"]
        rec_m_words.extend(vw)
        rec_m_vmap.extend([v_idx] * len(vw))

    sm_final = difflib.SequenceMatcher(None, rec_m_words, words, autojunk=False)
    koreksi = {}

    for tag, i1, i2, j1, j2 in sm_final.get_opcodes():
        # Abaikan semua 'equal' dan 'insert' (pengulangan / takrir / ta'awwudz / obrolan luar)
        if tag in ("equal", "insert"):
            continue

        expected_slice = rec_m_words[i1:i2]
        spoken_slice = words[j1:j2]
        if not expected_slice:
            continue

        # Jendela luas untuk memaafkan call-memory / jeda / pengulangan sebelum benar
        window_around = words[max(0, j1 - 15):min(len(words), j2 + 30)]
        lookahead_after = words[j2:min(len(words), j2 + 30)]

        if tag == "replace":
            # 0) Abaikan kata tepat di tepi batas jendela segmen (rawan terpotong antar segmen)
            if j1 < 4 or j2 > len(words) - 4:
                continue
            # 0b) Gabungkan suku kata yang terpecah oleh pemotong/ASR (mis. 'ارو'+'ايتلا' -> 'اروايتلا')!
            exp_joined = "".join(expected_slice)
            spk_joined = "".join(spoken_slice)
            if word_is_close(exp_joined, spk_joined) or difflib.SequenceMatcher(None, exp_joined, spk_joined).ratio() >= 0.68:
                continue
            # 1) Jika semua kata yang dianggap beda sebenarnya dekat secara bunyi/awalan (mis. رسل == الرسل) -> ABAIKAN!
            if len(expected_slice) == len(spoken_slice) and all(
                word_is_close(e, s) for e, s in zip(expected_slice, spoken_slice)
            ):
                continue
            exp_txt = " ".join(expected_slice)
            spk_txt = " ".join(spoken_slice)
            if difflib.SequenceMatcher(None, exp_txt, spk_txt).ratio() >= 0.62:
                continue
            # 2) Jika pembaca akhirnya mengucap BENAR sesudah sempat ragu/salah (islah / call memory) -> ABAIKAN!
            if phrase_recovered_in_window(expected_slice, lookahead_after):
                continue
            # 3) Jika potongan spoken sebenarnya cuma pengulangan (takrir) kata Mushaf di sekitarnya -> ABAIKAN!
            prev_m = rec_m_words[max(0, i1 - 22):i1 + 3]
            if spoken_slice and all(any(word_is_close(pm, sw) for pm in prev_m) for sw in spoken_slice):
                continue
            # 4) Jika hanya 1 kata pendek/partikel (sangat rawan salah tangkap mic) -> ABAIKAN!
            if len(expected_slice) == 1 and len(spoken_slice) <= 1 and len(expected_slice[0]) <= 5:
                continue

            v_idx = rec_m_vmap[min(i1, len(rec_m_vmap) - 1)]
            sec = tokens_seg[min(j1, len(tokens_seg) - 1)][1]
            if v_idx not in koreksi:
                koreksi[v_idx] = (sec, spk_txt[:120], "salah_kata")

        elif tag == "delete":
            # Hanya laporkan lompatan yang BENAR-BENAR nyata (>= 4 kata berturut-turut hilang di seluruh jendela!)
            if len(expected_slice) < 4:
                continue
            missing_real = [ew for ew in expected_slice if not any(word_is_close(ew, sw) for sw in window_around)]
            if len(missing_real) < 4:
                continue
            v_idx = rec_m_vmap[min(i1, len(rec_m_vmap) - 1)]
            sec = tokens_seg[min(j1, len(tokens_seg) - 1)][1]
            if v_idx not in koreksi:
                label = "Terlewat / perlu murojaah: " + " ".join(missing_real[:8])
                koreksi[v_idx] = (sec, label, "kurang_kata")

    return {
        "v_start": matched_v_start,
        "v_end": matched_v_end,
        "koreksi": koreksi,
    }


def merge_verse_ranges(ranges):
    """Gabungkan rentang ayat yang berdekatan atau tumpang tindih (toleransi jeda <= 2 ayat)."""
    if not ranges:
        return []
    ordered = sorted(ranges, key=lambda x: (x[0], x[1]))
    merged = [list(ordered[0])]
    for s, e in ordered[1:]:
        if s <= merged[-1][1] + 3:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return [(x[0], x[1]) for x in merged]


def align_transcript_to_mushaf(tokens, hint_surahs=None):
    """
    Inti v4 ANTI-HALUSINASI & RAMAH LATIHAN (CALL MEMORY):
    - Memindai SELURUH transkrip dalam jendela bergeser agar tidak ada hafalan yang tertinggal.
    - Memaafkan pengulangan (takrir), ragu lalu benar (islah / call memory), awalan ال/و/ف, dan salah ketik kecil ASR.
    - Hanya menandai kesalahan nyata yang benar-benar belum diperbaiki pembaca.
    """
    global _LAST_VERSE_IDX
    if len(tokens) < 4:
        return None

    # Bagi transkrip panjang menjadi segmen ~90 kata (overlap 30 kata) agar SEMUA bagian hafalan tertangkap!
    win_size = 90
    step_size = 60
    segments = []
    if len(tokens) <= win_size:
        segments.append(tokens)
    else:
        pos = 0
        while pos < len(tokens):
            seg = tokens[pos:pos + win_size]
            if len(seg) >= 6:
                segments.append(seg)
            if pos + win_size >= len(tokens):
                break
            pos += step_size

    all_ranges = []
    all_koreksi = {}
    anchor = _LAST_VERSE_IDX

    for seg in segments:
        seg_words = [t[0] for t in seg]
        scored = score_verse_candidates(seg_words, anchor_idx=anchor, hint_surahs=hint_surahs)
        if not scored:
            continue

        top_v_idxs = sorted(x[2] for x in scored[:40])
        clusters = []
        for v_idx in top_v_idxs:
            if not clusters or v_idx - clusters[-1][-1] > 18:
                clusters.append([v_idx])
            else:
                clusters[-1].append(v_idx)

        score_map = {x[2]: x[0] for x in scored}
        best_cluster = max(clusters, key=lambda c: sum(score_map.get(i, 0) for i in c))
        res = align_single_cluster(seg, best_cluster)
        if not res:
            continue

        all_ranges.append((res["v_start"], res["v_end"]))
        anchor = res["v_end"]
        for v_idx, info in res["koreksi"].items():
            if v_idx not in all_koreksi:
                all_koreksi[v_idx] = info

    if not all_ranges:
        return None

    merged_ranges = merge_verse_ranges(all_ranges)
    last_v_idx = merged_ranges[-1][1]
    _LAST_VERSE_IDX = last_v_idx
    v_end = _MUSHAF_VERSES[last_v_idx]

    label_parts = []
    for s_idx, e_idx in merged_ranges:
        vs = _MUSHAF_VERSES[s_idx]
        ve = _MUSHAF_VERSES[e_idx]
        label_parts.append(f"{vs['name']} Ayat {vs['ayah']} s/d {ve['name']} Ayat {ve['ayah']}")
    cakupan_label = ", ".join(label_parts)

    item_koreksi = []
    for v_idx in sorted(all_koreksi.keys()):
        sec, salah_txt, _jenis = all_koreksi[v_idx]
        v = _MUSHAF_VERSES[v_idx]
        item_koreksi.append(
            f"● {v['name']} Ayat {v['ayah']} (Menit {format_mmss(sec)})\n{salah_txt} --- {v['uthmani']}"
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
        "engine": "ASR + Silence-Aware Waqaf Cutter + Auto-Discover Model Pool v5.4",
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
    parts = split_audio_ffmpeg(file_path, chunk_sec=540, overlap_sec=4)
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
