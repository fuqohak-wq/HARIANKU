/**
 * ============================================================
 * JEMBATAN TIPIS GOOGLE SHEET (OPSI B — TANPA TOKEN TELEGRAM / GEMINI!)
 * ============================================================
 * Semua token Telegram, Gemini API Key, webhook, dan jadwal otomatis
 * sekarang dikelola terpusat di VERCEL + GITHUB ACTIONS.
 *
 * File ini HANYA bertugas membaca & menulis Google Sheet Anda:
 * - RUTINITAS   (JAM | KEGIATAN | STATUS | JUMLAH | JAMAAH)
 * - DASHBOARD   (KETERANGAN | JML | OK — termasuk MENGURANGI HP, WIRIDAN, MOOD)
 * - LOG_DAILY   (arsip harian untuk grafik Tongkat Rutinitas & Tren Mood)
 * - MINUM_LOG   (catatan minum air)
 * - MUROJAAH_LOG, MEMBACA_LOG, OLAHRAGA_LOG, HP_LOG
 *
 * Script Properties yang perlu diisi (Project Settings -> Script Properties):
 *   SPREADSHEET_ID  = 1EgSAs2Bygj2oveSmpFjS9TuSkhKzaPXtbTAPC0EbEok  (wajib)
 *   BRIDGE_SECRET   = kunci bebas yang sama dengan SHEETS_BRIDGE_SECRET di Vercel (disarankan)
 *   WIRID_CELL      = opsional, mis. "B9" kalau Anda memang memindah baris WIRIDAN ke B9
 *   HP_CELL         = opsional, default otomatis mencari baris "MENGURANGI HP" (B9)
 *
 * Setelah disimpan: Deploy -> New deployment -> Web app -> Execute as: Me -> Anyone.
 * Salin URL Web App (/exec) ke Vercel env var: SHEETS_BRIDGE_URL.
 */

const PROPS = PropertiesService.getScriptProperties();

const SHEET_RUTINITAS = "RUTINITAS";
const SHEET_DASHBOARD = "DASHBOARD";
const SHEET_LOG_DAILY = "LOG_DAILY";
const SHEET_MINUM_LOG = "MINUM_LOG";
const SHEET_MUROJAAH_LOG = "MUROJAAH_LOG";
const SHEET_MEMBACA_LOG = "MEMBACA_LOG";
const SHEET_OLAHRAGA_LOG = "OLAHRAGA_LOG";
const SHEET_KALORI_OUT_LOG = "KALORI_OUT_LOG";
const SHEET_MENULIS_LOG = "MENULIS_LOG";
const SHEET_ENGLISH_LOG = "ENGLISH_LOG";
const SHEET_WIRIDAN_LOG = "WIRIDAN_LOG";
const SHEET_HP_LOG = "HP_LOG";
const SHEET_TUGAS = "TUGAS";
const SHEET_CERAMAH = "CERAMAH";
const KAMPUS_SHEET_CANDIDATES = ["KAMPUS", "JADWAL_KAMPUS", "LIST_KAMPUS", "AGENDA_KAMPUS"];

function prop(key) {
  return String(PROPS.getProperty(key) || "").trim();
}

function getSS() {
  const id = prop("SPREADSHEET_ID");
  if (!id) throw new Error("SPREADSHEET_ID belum diatur di Script Properties.");
  return SpreadsheetApp.openById(id);
}

function verifySecret(provided) {
  const expected = prop("BRIDGE_SECRET");
  if (!expected) return true;
  return String(provided || "").trim() === expected;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function fmtDate(pattern) {
  return Utilities.formatDate(new Date(), "Asia/Jakarta", pattern);
}

function deriveMoodStatus(score) {
  const n = Number(score);
  if (!isFinite(n)) return "STABIL";
  if (n >= 85) return "OPTIMAL";
  if (n >= 70) return "SEMANGAT";
  if (n >= 55) return "STABIL";
  if (n >= 40) return "KURANG";
  return "BURUK";
}

function ensureLogSheet(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
  }
  return sh;
}

function getRutinitasData(ss) {
  const sh = ss.getSheetByName(SHEET_RUTINITAS);
  if (!sh) return { rows: [], belum: [], total: 0, hadir: 0 };
  const vals = sh.getDataRange().getValues();
  const rows = [];
  const belum = [];
  let total = 0;
  let hadir = 0;

  for (let i = 1; i < vals.length; i++) {
    const jam = String(vals[i][0] || "").trim();
    const kegiatan = String(vals[i][1] || "").trim();
    const status = String(vals[i][2] || "").trim().toUpperCase();
    if (!kegiatan) continue;
    total++;
    const item = { row: i + 1, jam, kegiatan, status: status || "BELUM" };
    rows.push(item);
    if (status === "HADIR") hadir++;
    else belum.push(item);
  }
  return { rows, belum, total, hadir };
}

function readDashboardSnapshot(ss) {
  const sh = ss.getSheetByName(SHEET_DASHBOARD);
  const map = {};
  let moodScore = 0;
  let moodStatus = "STABIL";
  let moodRow = null;
  let hpMinutes = 0;
  let wiridTotal = 0;
  let kaloriMasuk = 0;
  let kaloriKeluar = 0;

  if (!sh) {
    return { map, moodScore, moodStatus, hpMinutes, wiridTotal, kaloriMasuk, kaloriKeluar };
  }

  const vals = sh.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    const label = String(vals[i][0] || "").trim();
    if (!label) continue;
    const key = label.toUpperCase();
    const bVal = vals[i][1];
    const cVal = vals[i][2];
    const dVal = vals[i][3];
    map[key] = { row: i + 1, jml: bVal, ok: cVal, extra: dVal };

    if (key.indexOf("MOOD") !== -1) {
      moodRow = i + 1;
      const numeric = Number(String(cVal !== "" && cVal !== null ? cVal : bVal).replace(",", "."));
      if (isFinite(numeric) && numeric >= 0) {
        moodScore = numeric;
        moodStatus = deriveMoodStatus(numeric);
      } else if (typeof cVal === "string" && cVal.trim()) {
        moodStatus = cVal.trim().toUpperCase();
      }
      // Baca label mood tepat di bawah baris MOOD di sheet (mis. "🔥 SEMANGAT") agar selalu 100% sinkron
      if (i + 1 < vals.length) {
        const nextLabel = String(vals[i + 1][0] || "").replace(/[^\p{L}\p{N}\s]/gu, "").trim().toUpperCase();
        if (nextLabel && /(OPTIMAL|SEMANGAT|LUAR BIASA|BAIK|STABIL|CUKUP|KURANG|LELAH|BURUK|TURUN|BANGKIT)/.test(nextLabel)) {
          moodStatus = nextLabel;
        }
      }
    }
    if (key.indexOf("MENGURANGI HP") !== -1 || key === "HP" || key.indexOf("GADGET") !== -1) {
      hpMinutes = Number(bVal) || 0;
    }
    if (key.indexOf("WIRID") !== -1 || key.indexOf("ZIKIR") !== -1) {
      wiridTotal = Number(bVal) || 0;
    }
    if (key.indexOf("KALORI MASUK") !== -1) {
      kaloriMasuk = Number(bVal) || 0;
    }
    if (key.indexOf("KALORI KELUAR") !== -1) {
      kaloriKeluar = Number(bVal) || 0;
    }
  }

  // Fallback jika user memakai cell khusus WIRID_CELL di Script Properties
  const customWiridCell = prop("WIRID_CELL");
  if (customWiridCell) {
    try {
      wiridTotal = Number(sh.getRange(customWiridCell).getValue()) || wiridTotal;
    } catch (e) {}
  }

  // Gabungkan dengan KALORI_OUT_LOG hari ini jika lebih besar / belum terhitung rumus
  try {
    const loggedKalOut = hitungKaloriOutHariIni(ss);
    if (loggedKalOut > kaloriKeluar) kaloriKeluar = loggedKalOut;
  } catch (e) {}

  return { map, moodScore, moodStatus, moodRow, hpMinutes, wiridTotal, kaloriMasuk, kaloriKeluar };
}

function hitungKaloriOutHariIni(ss) {
  const sh = ss.getSheetByName(SHEET_KALORI_OUT_LOG);
  if (!sh) return 0;
  const disp = sh.getDataRange().getDisplayValues();
  const todayIso = fmtDate("yyyy-MM-dd");
  const todayId = fmtDate("dd/MM/yyyy");
  let sum = 0;
  for (let i = 1; i < disp.length; i++) {
    const rowDate = String(disp[i][0] || "").trim();
    if (rowDate === todayIso || rowDate === todayId || rowDate.indexOf(todayIso) === 0) {
      sum += Number(disp[i][3]) || 0;
    }
  }
  return Math.round(sum);
}

function upsertKaloriOutLog(ss, sourceKind, calories, durationMin, detail, sessionId) {
  const cal = Math.max(0, Math.round(Number(calories) || 0));
  if (cal <= 0) return { logged: false, totalToday: hitungKaloriOutHariIni(ss), cellInfo: { written: false } };

  const sh = ensureLogSheet(ss, SHEET_KALORI_OUT_LOG, ["Tanggal", "Jam", "Sumber", "Kalori", "Durasi_Menit", "Detail", "Session_ID"]);
  const todayIso = fmtDate("yyyy-MM-dd");
  const jamNow = fmtDate("HH:mm");
  const sid = String(sessionId || "").trim().slice(0, 80);

  let updatedRow = false;
  if (sid && sh.getLastRow() >= 2) {
    const vals = sh.getDataRange().getDisplayValues();
    for (let i = vals.length - 1; i >= 1; i--) {
      if (String(vals[i][6] || "").trim() === sid) {
        sh.getRange(i + 1, 2, 1, 5).setValues([[jamNow, String(sourceKind || "FITNESS").toUpperCase(), cal, Math.max(0, Math.round(Number(durationMin) || 0)), String(detail || "").slice(0, 200)]]);
        updatedRow = true;
        break;
      }
    }
  }

  if (!updatedRow) {
    sh.appendRow([todayIso, jamNow, String(sourceKind || "FITNESS").toUpperCase(), cal, Math.max(0, Math.round(Number(durationMin) || 0)), String(detail || "").slice(0, 200), sid]);
  }

  const totalToday = hitungKaloriOutHariIni(ss);
  const dash = ss.getSheetByName(SHEET_DASHBOARD);
  let cellInfo = { written: false };
  if (dash) {
    const customCalCell = prop("KALORI_OUT_CELL");
    if (customCalCell) {
      cellInfo = writeDashboardCellSafe(dash, customCalCell, totalToday);
    } else {
      const row = findDashboardRow(dash, ["KALORI KELUAR", "KALORI OUT", "CALORIES OUT", "BAKAR KALORI"]);
      if (row) {
        cellInfo = writeDashboardCellSafe(dash, "B" + row, totalToday);
      } else {
        cellInfo = { written: false, reason: "Baris KALORI KELUAR tidak ditemukan di DASHBOARD" };
      }
    }
  }

  return { logged: true, updatedRow, caloriesAdded: cal, totalToday, cellInfo };
}

function hitungMinumHariIni(ss) {
  const sh = ss.getSheetByName(SHEET_MINUM_LOG);
  if (!sh) return 0;
  const disp = sh.getDataRange().getDisplayValues();
  const todayId = fmtDate("dd/MM/yyyy");
  const todayIso = fmtDate("yyyy-MM-dd");
  let sum = 0;
  for (let i = 1; i < disp.length; i++) {
    const tgl = String(disp[i][0] || "").trim();
    if (tgl === todayId || tgl === todayIso) {
      sum += Number(disp[i][1] || 1) || 1;
    }
  }
  return sum;
}

function readWiridanToday(ss) {
  const sh = ss.getSheetByName(SHEET_WIRIDAN_LOG);
  if (!sh) return { istighfar: 0, sholawat: 0, hasTodayRow: false };
  const disp = sh.getDataRange().getDisplayValues();
  const todayIso = fmtDate("yyyy-MM-dd");
  const todayId = fmtDate("dd/MM/yyyy");
  let istighfar = 0;
  let sholawat = 0;
  let hasTodayRow = false;
  for (let i = 1; i < disp.length; i++) {
    const tgl = String(disp[i][0] || "").trim();
    if (tgl === todayIso || tgl === todayId) {
      hasTodayRow = true;
      istighfar = Math.max(istighfar, Number(disp[i][1] || 0) || 0);
      sholawat = Math.max(sholawat, Number(disp[i][2] || 0) || 0);
    }
  }
  return { istighfar, sholawat, hasTodayRow };
}

function upsertWiridanLog(ss, istighfar, sholawat, total, sourceLabel, isReset) {
  const sh = ensureLogSheet(ss, SHEET_WIRIDAN_LOG, ["Tanggal", "Istighfar", "Sholawat", "Total", "Sumber"]);
  const todayIso = fmtDate("yyyy-MM-dd");
  const disp = sh.getDataRange().getDisplayValues();
  const inIst = Math.max(0, Number(istighfar || 0) || 0);
  const inSho = Math.max(0, Number(sholawat || 0) || 0);
  const inTot = Math.max(0, Number(total || 0) || 0, Math.max(inIst, inSho));
  for (let i = disp.length - 1; i >= 1; i--) {
    const tgl = String(disp[i][0] || "").trim();
    if (tgl === todayIso) {
      const nextIst = isReset ? inIst : Math.max(Number(disp[i][1] || 0) || 0, inIst);
      const nextSho = isReset ? inSho : Math.max(Number(disp[i][2] || 0) || 0, inSho);
      const nextTot = isReset
        ? inTot
        : Math.max(Number(disp[i][3] || 0) || 0, inTot, Math.max(nextIst, nextSho));
      sh.getRange(i + 1, 2, 1, 4).setValues([[nextIst, nextSho, nextTot, String(sourceLabel || "sync").slice(0, 40)]]);
      return { istighfar: nextIst, sholawat: nextSho, total: nextTot };
    }
  }
  sh.appendRow([todayIso, inIst, inSho, inTot, String(sourceLabel || "sync").slice(0, 40)]);
  return { istighfar: inIst, sholawat: inSho, total: inTot };
}

function readRoutineChart(ss, limit) {
  const sh = ss.getSheetByName(SHEET_LOG_DAILY);
  if (!sh) return { counts: [], labels: [], moods: [] };
  const vals = sh.getDataRange().getValues();
  const rows = [];
  for (let i = 1; i < vals.length; i++) {
    const tgl = vals[i][0];
    const jml = Number(vals[i][1]);
    const mood = vals[i].length > 2 ? Number(vals[i][2]) : null;
    if (!tgl && !isFinite(jml)) continue;
    rows.push({
      label: tgl instanceof Date ? Utilities.formatDate(tgl, "Asia/Jakarta", "yyyy-MM-dd") : String(tgl || ""),
      count: isFinite(jml) ? jml : 0,
      mood: mood !== null && isFinite(mood) ? mood : null,
    });
  }
  const sliced = rows.slice(-(limit || 30));
  return {
    labels: sliced.map(function (r) { return r.label; }),
    counts: sliced.map(function (r) { return r.count; }),
    moods: sliced.map(function (r) { return r.mood; }),
  };
}

function findHeaderCol(headers, keywords) {
  for (let i = 0; i < headers.length; i++) {
    const h = String(headers[i] || "").trim().toLowerCase();
    if (!h) continue;
    if (keywords.some(function (kw) { return h.indexOf(kw) !== -1; })) return i;
  }
  return -1;
}

function formatCellValue(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "Asia/Jakarta", "yyyy-MM-dd");
  return String(v === null || v === undefined ? "" : v).trim();
}

function readPendingTugas(ss) {
  const sh = ss.getSheetByName(SHEET_TUGAS);
  if (!sh) return [];
  const vals = sh.getDataRange().getValues();
  if (vals.length < 2) return [];
  const headers = vals[0];
  let colTitle = findHeaderCol(headers, ["tugas", "judul", "nama", "kegiatan", "deskripsi", "pekerjaan"]);
  let colStatus = findHeaderCol(headers, ["status"]);
  let colDate = findHeaderCol(headers, ["deadline", "tanggal", "date", "batas"]);
  if (colTitle === -1) colTitle = vals[0].length > 1 ? 1 : 0;

  const list = [];
  for (let i = 1; i < vals.length; i++) {
    const title = formatCellValue(vals[i][colTitle]);
    if (!title) continue;
    const status = colStatus !== -1 ? formatCellValue(vals[i][colStatus]).toUpperCase() : "";
    if (status === "SELESAI" || status === "DONE" || status === "HADIR") continue;
    list.push({
      row: i + 1,
      tugas: title.slice(0, 120),
      status: status || "BELUM",
      deadline: colDate !== -1 ? formatCellValue(vals[i][colDate]) : "",
    });
  }
  return list;
}

function readPendingCeramah(ss) {
  const sh = ss.getSheetByName(SHEET_CERAMAH);
  if (!sh) return [];
  const vals = sh.getDataRange().getValues();
  if (vals.length < 2) return [];
  const headers = vals[0];
  let colDate = findHeaderCol(headers, ["tanggal", "date", "tgl"]);
  let colJam = findHeaderCol(headers, ["jam", "waktu", "time"]);
  let colTema = findHeaderCol(headers, ["tema", "judul", "kegiatan", "acara", "nama", "materi"]);
  let colTempat = findHeaderCol(headers, ["tempat", "lokasi", "masjid", "alamat"]);
  let colStatus = findHeaderCol(headers, ["status"]);

  const todayIso = fmtDate("yyyy-MM-dd");
  const list = [];
  for (let i = 1; i < vals.length; i++) {
    const tema = colTema !== -1 ? formatCellValue(vals[i][colTema]) : "";
    const tempat = colTempat !== -1 ? formatCellValue(vals[i][colTempat]) : "";
    const tanggal = colDate !== -1 ? formatCellValue(vals[i][colDate]) : "";
    if (!tema && !tempat && !tanggal) continue;
    const status = colStatus !== -1 ? formatCellValue(vals[i][colStatus]).toUpperCase() : "";
    if (status === "SELESAI" || status === "DONE" || status === "BATAL" || status === "SUDAH") continue;
    if (/^\d{4}-\d{2}-\d{2}$/.test(tanggal) && tanggal < todayIso) continue;
    list.push({
      row: i + 1,
      tanggal: tanggal,
      jam: colJam !== -1 ? formatCellValue(vals[i][colJam]) : "",
      tema: (tema || "Jadwal Ceramah").slice(0, 100),
      tempat: tempat.slice(0, 80),
      status: status || "BELUM",
    });
  }
  list.sort(function (a, b) {
    return String(a.tanggal || "9999").localeCompare(String(b.tanggal || "9999"));
  });
  return list;
}

function readPendingKampus(ss) {
  let sh = null;
  for (let k = 0; k < KAMPUS_SHEET_CANDIDATES.length; k++) {
    sh = ss.getSheetByName(KAMPUS_SHEET_CANDIDATES[k]);
    if (sh) break;
  }
  if (!sh) return [];
  const vals = sh.getDataRange().getValues();
  if (vals.length < 2) return [];
  const headers = vals[0];
  let colDate = findHeaderCol(headers, ["tanggal", "date", "tgl"]);
  let colJam = findHeaderCol(headers, ["jam", "waktu", "time"]);
  let colKeg = findHeaderCol(headers, ["kegiatan", "nama", "judul", "tugas", "mata", "kelas"]);
  let colTempat = findHeaderCol(headers, ["tempat", "lokasi", "ruang", "gedung"]);
  let colStatus = findHeaderCol(headers, ["status"]);

  const todayIso = fmtDate("yyyy-MM-dd");
  const list = [];
  for (let i = 1; i < vals.length; i++) {
    const keg = colKeg !== -1 ? formatCellValue(vals[i][colKeg]) : "";
    const tanggal = colDate !== -1 ? formatCellValue(vals[i][colDate]) : "";
    if (!keg && !tanggal) continue;
    const status = colStatus !== -1 ? formatCellValue(vals[i][colStatus]).toUpperCase() : "";
    if (status === "SELESAI" || status === "DONE" || status === "HADIR" || status === "SUDAH") continue;
    if (/^\d{4}-\d{2}-\d{2}$/.test(tanggal) && tanggal < todayIso) continue;
    list.push({
      row: i + 1,
      tanggal: tanggal,
      jam: colJam !== -1 ? formatCellValue(vals[i][colJam]) : "",
      kegiatan: (keg || "Agenda Kampus").slice(0, 100),
      tempat: colTempat !== -1 ? formatCellValue(vals[i][colTempat]).slice(0, 80) : "",
      status: status || "BELUM",
    });
  }
  list.sort(function (a, b) {
    return String(a.tanggal || "9999").localeCompare(String(b.tanggal || "9999"));
  });
  return list;
}

/**
 * Tandai baris RUTINITAS berdasarkan kata kunci.
 * TIDAK PERNAH menyentuh rumus kolom D (JUMLAH) & E (JAMAAH)!
 */
function markRowsByKeywords(ss, keywords, statusValue) {
  const sh = ss.getSheetByName(SHEET_RUTINITAS);
  if (!sh) return [];
  const vals = sh.getDataRange().getValues();
  const updated = [];
  for (let i = 1; i < vals.length; i++) {
    const nama = String(vals[i][1] || "").trim();
    const low = nama.toLowerCase();
    if (!low) continue;
    const hit = keywords.some(function (kw) { return low.indexOf(kw) !== -1; });
    if (hit) {
      const rowIdx = i + 1;
      sh.getRange(rowIdx, 3).setValue(statusValue);
      updated.push({ row: rowIdx, nama });
    }
  }
  return updated;
}

function parseStartMinGS(jamStr) {
  const m = String(jamStr || "").match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (!isFinite(h) || !isFinite(min) || h > 23 || min > 59) return null;
  return h * 60 + min;
}

function nowWibMinGS() {
  const parts = fmtDate("HH:mm").split(":");
  return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
}

/**
 * Tandai HANYA 1 baris RUTINITAS: baris specificRow jika dikirim,
 * baris paling atas yang belum HADIR (jika preferTopRow=true),
 * atau 1 baris BELUM yang paling dekat dengan jam sekarang.
 */
function markSingleNextRowByKeywords(ss, keywords, statusValue, specificRow, excludeKeywords, preferTopRow) {
  const sh = ss.getSheetByName(SHEET_RUTINITAS);
  if (!sh) return { updated: [], alreadyDone: [], remaining: 0 };
  const vals = sh.getDataRange().getValues();
  const excludes = Array.isArray(excludeKeywords) ? excludeKeywords : [];
  const pendingMatches = [];
  const alreadyDone = [];

  for (let i = 1; i < vals.length; i++) {
    const rowIdx = i + 1;
    const jam = String(vals[i][0] || "").trim();
    const nama = String(vals[i][1] || "").trim();
    const status = String(vals[i][2] || "").trim().toUpperCase();
    const low = nama.toLowerCase();
    if (!low) continue;
    const hit = keywords.some(function (kw) { return low.indexOf(kw) !== -1; });
    const excluded = excludes.some(function (kw) { return low.indexOf(kw) !== -1; });
    if (!hit || excluded) continue;

    if (specificRow && rowIdx === specificRow) {
      sh.getRange(rowIdx, 3).setValue(statusValue);
      // Hitung sisa baris cocok yang belum HADIR
      let rem = 0;
      for (let j = 1; j < vals.length; j++) {
        const jRow = j + 1;
        const jLow = String(vals[j][1] || "").trim().toLowerCase();
        const jStat = jRow === specificRow ? statusValue : String(vals[j][2] || "").trim().toUpperCase();
        const jHit = keywords.some(function (kw) { return jLow.indexOf(kw) !== -1; });
        const jExc = excludes.some(function (kw) { return jLow.indexOf(kw) !== -1; });
        if (jHit && !jExc && jStat !== "HADIR") rem++;
      }
      return { updated: [{ row: rowIdx, jam: jam, nama: nama }], alreadyDone: [], remaining: rem };
    }

    if (status !== "HADIR") {
      pendingMatches.push({ row: rowIdx, jam: jam, nama: nama, startMin: parseStartMinGS(jam) });
    } else {
      alreadyDone.push({ row: rowIdx, jam: jam, nama: nama });
    }
  }

  if (specificRow && specificRow >= 2) {
    // Jika specificRow valid tapi tidak masuk keyword, tetap tandai baris itu langsung
    const nama = String(sh.getRange(specificRow, 2).getValue() || "").trim();
    if (nama) {
      sh.getRange(specificRow, 3).setValue(statusValue);
      return { updated: [{ row: specificRow, nama: nama }], alreadyDone: alreadyDone, remaining: pendingMatches.length };
    }
  }

  if (pendingMatches.length === 0) {
    return { updated: [], alreadyDone: alreadyDone, remaining: 0 };
  }

  let chosen = pendingMatches[0];
  if (!preferTopRow) {
    const nowMin = nowWibMinGS();
    // Prioritaskan slot yang sudah mulai / paling dekat ke jam sekarang
    let bestScore = 1e9;
    for (let k = 0; k < pendingMatches.length; k++) {
      const p = pendingMatches[k];
      if (p.startMin === null) continue;
      const diff = nowMin - p.startMin;
      const score = diff >= -15 ? Math.abs(diff) : (10000 + Math.abs(diff));
      if (score < bestScore) {
        bestScore = score;
        chosen = p;
      }
    }
  }

  sh.getRange(chosen.row, 3).setValue(statusValue);
  return {
    updated: [{ row: chosen.row, jam: chosen.jam, nama: chosen.nama }],
    alreadyDone: alreadyDone,
    remaining: Math.max(0, pendingMatches.length - 1),
  };
}

/**
 * Cari baris di DASHBOARD berdasarkan kata kunci di kolom A.
 * Mengembalikan nomor baris (1-indexed) atau null.
 */
function findDashboardRow(sh, keywords) {
  const vals = sh.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    const label = String(vals[i][0] || "").trim().toUpperCase();
    if (!label) continue;
    if (keywords.some(function (kw) { return label.indexOf(kw) !== -1; })) {
      return i + 1;
    }
  }
  return null;
}

function writeDashboardCellSafe(sh, a1Ref, value) {
  const rng = sh.getRange(a1Ref);
  if (rng.getFormula()) {
    return { written: false, reason: "Cell berisi rumus (dilindungi)" };
  }
  rng.setValue(value);
  return { written: true, cell: a1Ref, value };
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (!verifySecret(params.secret)) {
      return jsonOut({ ok: false, status: "error", message: "Unauthorized" });
    }
    const action = String(params.action || "status").toLowerCase();
    const ss = getSS();

    if (action === "routine_chart") {
      const chart = readRoutineChart(ss, Number(params.limit) || 30);
      return jsonOut({
        ok: true,
        status: "success",
        data: chart.counts,
        labels: chart.labels,
        moods: chart.moods,
      });
    }

    const rutinitas = getRutinitasData(ss);
    const dashboard = readDashboardSnapshot(ss);
    const minum = hitungMinumHariIni(ss);
    const wiridToday = readWiridanToday(ss);
    const zikirHadir = (rutinitas.rows || []).some(function (r) {
      return /(zikir|dzikir|wirid)/i.test(r.kegiatan) && r.status === "HADIR";
    });
    const effIstighfar = Math.max(wiridToday.istighfar, zikirHadir ? 1000 : 0);
    const effSholawat = Math.max(wiridToday.sholawat, zikirHadir ? 1000 : 0);
    const effDashWirid = (wiridToday.hasTodayRow || zikirHadir) ? dashboard.wiridTotal : 0;
    const effWiridTotal = Math.max(effDashWirid, effIstighfar, effSholawat);
    const chart = readRoutineChart(ss, 30);
    const tugas = readPendingTugas(ss);
    const ceramah = readPendingCeramah(ss);
    const kampus = readPendingKampus(ss);

    return jsonOut({
      ok: true,
      status: "success",
      tanggal: fmtDate("yyyy-MM-dd"),
      jam: fmtDate("HH:mm"),
      total: rutinitas.total,
      hadir: rutinitas.hadir,
      rows: rutinitas.rows,
      belum: rutinitas.belum,
      minum: minum,
      moodScore: dashboard.moodScore,
      moodStatus: dashboard.moodStatus,
      hpMinutes: dashboard.hpMinutes,
      wiridTotal: effWiridTotal,
      wiridIstighfar: effIstighfar,
      wiridSholawat: effSholawat,
      kaloriMasuk: dashboard.kaloriMasuk,
      kaloriKeluar: dashboard.kaloriKeluar,
      tugasCount: tugas.length,
      ceramahCount: ceramah.length,
      kampusCount: kampus.length,
      tugas: tugas.slice(0, 20),
      ceramah: ceramah.slice(0, 20),
      kampus: kampus.slice(0, 20),
      dashboard: dashboard.map,
      chart: chart,
    });
  } catch (err) {
    return jsonOut({ ok: false, status: "error", message: String(err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    const body = JSON.parse(raw || "{}");
    if (!verifySecret(body.secret)) {
      return jsonOut({ ok: false, error: "Unauthorized" });
    }

    const action = String(body.action || "").toLowerCase();
    const ss = getSS();
    const todayIso = fmtDate("yyyy-MM-dd");
    const todayId = fmtDate("dd/MM/yyyy");
    const jamNow = fmtDate("HH:mm");

    if (action === "mark_row") {
      const rowIndex = parseInt(body.rowIndex, 10);
      const statusValue = String(body.status || "HADIR").toUpperCase();
      const sh = ss.getSheetByName(SHEET_RUTINITAS);
      if (!sh || !rowIndex || rowIndex < 2) return jsonOut({ ok: false, error: "Row tidak valid" });
      const nama = String(sh.getRange(rowIndex, 2).getValue() || "").trim();
      sh.getRange(rowIndex, 3).setValue(statusValue);
      let wiridAutoFilled = false;
      if (statusValue === "HADIR" && /(zikir|dzikir|wirid|istighfar|sholawat|shalawat)/i.test(nama)) {
        upsertWiridanLog(ss, 1000, 1000, 1000, "Telegram Cincin");
        const dash = ss.getSheetByName(SHEET_DASHBOARD);
        if (dash) {
          const customWiridCell = prop("WIRID_CELL");
          if (customWiridCell) {
            writeDashboardCellSafe(dash, customWiridCell, 1000);
          } else {
            let wRow = findDashboardRow(dash, ["WIRID", "ZIKIR", "DZIKIR"]);
            if (!wRow) {
              wRow = dash.getLastRow() + 1;
              dash.getRange(wRow, 1).setValue("WIRIDAN");
            }
            writeDashboardCellSafe(dash, "B" + wRow, 1000);
          }
        }
        wiridAutoFilled = true;
      }
      return jsonOut({ ok: true, action, rowIndex, nama, status: statusValue, wiridAutoFilled });
    }

    if (action === "complete_tugas") {
      const rowIndex = parseInt(body.rowIndex, 10);
      const sh = ss.getSheetByName(SHEET_TUGAS);
      if (!sh || !rowIndex || rowIndex < 2) return jsonOut({ ok: false, error: "Row tugas tidak valid" });
      const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      let colStatus = findHeaderCol(headers, ["status"]);
      let colTitle = findHeaderCol(headers, ["tugas", "judul", "nama", "kegiatan", "deskripsi"]);
      if (colStatus === -1) colStatus = sh.getLastColumn() >= 3 ? 2 : 1;
      if (colTitle === -1) colTitle = sh.getLastColumn() >= 2 ? 1 : 0;
      const nama = formatCellValue(sh.getRange(rowIndex, colTitle + 1).getValue());
      sh.getRange(rowIndex, colStatus + 1).setValue("SELESAI");
      return jsonOut({ ok: true, action, rowIndex, nama, status: "SELESAI" });
    }

    // Tambah agenda otomatis dari Telegram (malam 20:00 WIB / perintah manual) -> TUGAS / CERAMAH / KAMPUS
    if (action === "add_agenda_item") {
      const target = String(body.target || "tugas").toLowerCase();
      const title = String(body.title || "").trim().slice(0, 180);
      const tanggal = String(body.tanggal || "").trim().slice(0, 30);
      const jam = String(body.jam || "").trim().slice(0, 30);
      const tempat = String(body.tempat || "").trim().slice(0, 120);
      const noHp = String(body.noHp || "").trim().slice(0, 30);
      if (!title) return jsonOut({ ok: false, error: "Judul agenda kosong" });

      let sh = null;
      let sheetLabel = SHEET_TUGAS;
      if (target === "ceramah") {
        sheetLabel = SHEET_CERAMAH;
        sh = ensureLogSheet(ss, SHEET_CERAMAH, ["Tanggal", "Jam", "Tema", "Tempat", "Status"]);
      } else if (target === "kampus") {
        for (let k = 0; k < KAMPUS_SHEET_CANDIDATES.length; k++) {
          sh = ss.getSheetByName(KAMPUS_SHEET_CANDIDATES[k]);
          if (sh) {
            sheetLabel = KAMPUS_SHEET_CANDIDATES[k];
            break;
          }
        }
        if (!sh) {
          sheetLabel = "KAMPUS";
          sh = ensureLogSheet(ss, "KAMPUS", ["Tanggal", "Jam", "Kegiatan", "Tempat", "Status"]);
        }
      } else {
        sheetLabel = SHEET_TUGAS;
        sh = ensureLogSheet(ss, SHEET_TUGAS, ["Tugas", "Deadline", "Status"]);
      }

      const lastCol = Math.max(1, sh.getLastColumn());
      const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0];
      const rowValues = new Array(lastCol).fill("");

      const colDate = findHeaderCol(headers, ["tanggal", "date", "tgl", "deadline", "batas"]);
      const colJam = findHeaderCol(headers, ["jam", "waktu", "time"]);
      const colTitle = findHeaderCol(headers, ["tugas", "tema", "kegiatan", "judul", "nama", "acara", "materi", "deskripsi", "pekerjaan", "mata", "kelas"]);
      const colTempat = findHeaderCol(headers, ["tempat", "lokasi", "masjid", "ruang", "gedung", "alamat"]);
      const colHp = findHeaderCol(headers, ["hp", "wa", "whatsapp", "telp", "telepon", "kontak", "cp", "nomor"]);
      const colStatus = findHeaderCol(headers, ["status"]);

      if (colTitle !== -1) rowValues[colTitle] = title;
      else rowValues[0] = title;
      if (colDate !== -1 && tanggal) rowValues[colDate] = tanggal;
      if (colJam !== -1 && jam) rowValues[colJam] = jam;
      if (colTempat !== -1 && tempat) rowValues[colTempat] = tempat;
      if (colHp !== -1 && noHp) rowValues[colHp] = noHp;
      if (colStatus !== -1) rowValues[colStatus] = "BELUM";

      sh.appendRow(rowValues);
      return jsonOut({
        ok: true,
        action,
        target,
        sheet: sheetLabel,
        title,
        tanggal,
        jam,
        tempat,
        noHp,
      });
    }

    // Murojaah dicicil per slot (target 7 juz): tandai HANYA 1 baris per klik/sesi (kecuali markAll=true eksplisit)
    if (action === "sync_murojaah") {
      const log = ensureLogSheet(ss, SHEET_MUROJAAH_LOG, ["Tanggal", "Jam", "Keterangan"]);
      log.appendRow([todayIso, jamNow, String(body.summary || "Murojaah selesai").slice(0, 240)]);
      if (body.markAll === true) {
        const updated = markRowsByKeywords(ss, ["murojaah", "murajaah"], "HADIR");
        return jsonOut({ ok: true, action, updated, remaining: 0 });
      }
      const reqRow = parseInt(body.rowIndex || 0, 10) || 0;
      const single = markSingleNextRowByKeywords(ss, ["murojaah", "murajaah"], "HADIR", reqRow, [], true);
      return jsonOut({ ok: true, action, updated: single.updated, remaining: single.remaining });
    }

    if (action === "sync_tafsir" || action === "sync_membaca") {
      const updated = markRowsByKeywords(ss, ["membaca", "baca", "tafsir", "literasi"], "HADIR");
      const log = ensureLogSheet(ss, SHEET_MEMBACA_LOG, ["Tanggal", "Jam", "Jenis", "Keterangan"]);
      log.appendRow([todayIso, jamNow, action === "sync_tafsir" ? "TAFSIR" : "MEMBACA", String(body.summary || "").slice(0, 240)]);
      return jsonOut({ ok: true, action, updated });
    }

    if (action === "sync_menulis") {
      const updated = markRowsByKeywords(ss, ["menulis", "tulis", "writing", "pidato", "naskah"], "HADIR");
      const log = ensureLogSheet(ss, SHEET_MENULIS_LOG, ["Tanggal", "Jam", "Keterangan"]);
      log.appendRow([todayIso, jamNow, String(body.summary || "Menulis").slice(0, 240)]);
      return jsonOut({ ok: true, action, updated });
    }

    if (action === "sync_english") {
      const updated = markRowsByKeywords(ss, ["english", "inggris", "bahasa inggris", "toefl", "ielts"], "HADIR");
      const log = ensureLogSheet(ss, SHEET_ENGLISH_LOG, ["Tanggal", "Jam", "Keterangan"]);
      log.appendRow([todayIso, jamNow, String(body.summary || "Belajar Bahasa Inggris").slice(0, 240)]);
      return jsonOut({ ok: true, action, updated });
    }

    // Pisahkan jenis olahraga: sepedaan & jalan kaki TIDAK menandai baris FITNES/GYM sebagai HADIR!
    if (action === "sync_olahraga") {
      const detail = String(body.detail || body.summary || "Olahraga").slice(0, 200);
      const rawKind = String(body.kind || "").toLowerCase();
      const lowDet = detail.toLowerCase();
      let kind = rawKind;
      if (!kind) {
        if (/(sepeda|gowes|cycling|bike)/.test(lowDet)) kind = "sepeda";
        else if (/(jalan|lari|jogging|walk|run|ringan)/.test(lowDet)) kind = "jalan";
        else if (/(fitnes|fitness|gym|workout|beban|angkat)/.test(lowDet)) kind = "fitness";
        else kind = "umum";
      }

      const log = ensureLogSheet(ss, SHEET_OLAHRAGA_LOG, ["Tanggal", "Jam", "Jenis", "Detail"]);
      log.appendRow([todayIso, jamNow, kind.toUpperCase(), detail]);

      let updated = [];
      let alreadyDone = [];
      let fitnessMarked = false;
      const reqRow = parseInt(body.rowIndex || 0, 10) || 0;
      if (reqRow >= 2) {
        const resRow = markSingleNextRowByKeywords(ss, ["olahraga", "fitness", "fitnes", "gym"], "HADIR", reqRow, [], true);
        updated = resRow.updated;
        alreadyDone = resRow.alreadyDone || [];
        fitnessMarked = updated.some(function (u) { return /(fitnes|fitness|gym)/i.test(u.nama); });
      } else if (kind === "fitness") {
        updated = markRowsByKeywords(ss, ["fitnes", "fitness", "gym", "workout"], "HADIR");
        if (updated.length === 0) updated = markRowsByKeywords(ss, ["olahraga"], "HADIR");
        fitnessMarked = true;
      } else if (kind === "sepeda") {
        const resSp = markSingleNextRowByKeywords(ss, ["sepeda", "gowes", "cycling"], "HADIR", 0, [], true);
        updated = resSp.updated;
        alreadyDone = resSp.alreadyDone || [];
        if (updated.length === 0 && alreadyDone.length === 0) {
          const resOl = markSingleNextRowByKeywords(ss, ["olahraga"], "HADIR", 0, ["fitnes", "fitness", "gym"], true);
          updated = resOl.updated;
          alreadyDone = resOl.alreadyDone || [];
        }
      } else if (kind === "jalan") {
        const resJl = markSingleNextRowByKeywords(ss, ["jalan kaki", "jalan", "langkah", "5000", "lari", "jogging", "senam"], "HADIR", 0, ["fitnes", "fitness", "gym"], true);
        updated = resJl.updated;
        alreadyDone = resJl.alreadyDone || [];
        if (updated.length === 0 && alreadyDone.length === 0) {
          const resOl = markSingleNextRowByKeywords(ss, ["olahraga"], "HADIR", 0, ["fitnes", "fitness", "gym"], true);
          updated = resOl.updated;
          alreadyDone = resOl.alreadyDone || [];
        }
      } else {
        const resUm = markSingleNextRowByKeywords(ss, ["olahraga"], "HADIR", 0, ["fitnes", "fitness", "gym"], true);
        updated = resUm.updated;
        alreadyDone = resUm.alreadyDone || [];
      }

      const alreadyHadir = updated.length === 0 && alreadyDone.length > 0;
      const caloriesOut = Math.max(0, Math.round(Number(body.caloriesOut || body.estCalories || 0)));
      const durationMin = Math.max(0, Math.round(Number(body.durationMin || 0)));
      const sessionId = String(body.sessionId || "").trim().slice(0, 80);
      const kaloriOutResult = caloriesOut > 0
        ? upsertKaloriOutLog(ss, kind, caloriesOut, durationMin, detail, sessionId)
        : { logged: false, totalToday: hitungKaloriOutHariIni(ss), cellInfo: { written: false } };

      return jsonOut({
        ok: true,
        action,
        kind,
        detail,
        fitnessMarked,
        updated,
        alreadyHadir,
        alreadyDone,
        caloriesOut: caloriesOut,
        kaloriOutToday: kaloriOutResult.totalToday,
        kaloriOutCell: kaloriOutResult.cellInfo,
      });
    }

    if (action === "sync_minum") {
      const amount = Math.max(1, parseInt(body.amount || 1, 10) || 1);
      const sh = ensureLogSheet(ss, SHEET_MINUM_LOG, ["tanggal", "jumlah_l", "JML NOW"]);
      sh.appendRow([todayId, amount]);
      return jsonOut({ ok: true, action, minum: hitungMinumHariIni(ss) });
    }

    if (action === "sync_wiridan") {
      const isReset = body.reset === true;
      const totalIn = Math.max(0, parseInt(body.total || 0, 10) || 0);
      const bothComplete = !isReset && body.bothComplete === true;
      const istIn = bothComplete ? Math.max(1000, parseInt(body.istighfar || 0, 10) || 0) : Math.max(0, parseInt(body.istighfar || 0, 10) || 0);
      const shoIn = bothComplete ? Math.max(1000, parseInt(body.sholawat || 0, 10) || 0) : Math.max(0, parseInt(body.sholawat || 0, 10) || 0);
      const savedLog = upsertWiridanLog(ss, istIn, shoIn, totalIn, body.label || "Web", isReset);
      const dashValue = isReset
        ? Math.max(totalIn, savedLog.total, savedLog.istighfar, savedLog.sholawat)
        : Math.max(totalIn, savedLog.total, savedLog.istighfar, savedLog.sholawat);
      const dash = ss.getSheetByName(SHEET_DASHBOARD);
      let cellInfo = { written: false };
      if (dash) {
        const customWiridCell = prop("WIRID_CELL");
        if (customWiridCell) {
          cellInfo = writeDashboardCellSafe(dash, customWiridCell, dashValue);
        } else {
          let row = findDashboardRow(dash, ["WIRID", "ZIKIR", "DZIKIR"]);
          if (!row) {
            // Aman: tambahkan baris WIRIDAN di bawah baris terakhir agar MENGURANGI HP (B9) & MOOD (C11) tidak tertimpa/bergeser!
            row = dash.getLastRow() + 1;
            dash.getRange(row, 1).setValue("WIRIDAN");
          }
          cellInfo = writeDashboardCellSafe(dash, "B" + row, dashValue);
        }
      }
      let updated = [];
      if (savedLog.istighfar >= 1000 || savedLog.sholawat >= 1000 || dashValue >= 1000) {
        updated = markRowsByKeywords(ss, ["zikir", "dzikir", "wirid", "sholawat", "istighfar"], "HADIR");
      } else if (isReset && dashValue === 0) {
        updated = markRowsByKeywords(ss, ["zikir", "dzikir", "wirid", "sholawat", "istighfar"], "");
      }
      return jsonOut({
        ok: true,
        action,
        reset: isReset,
        total: dashValue,
        istighfar: savedLog.istighfar,
        sholawat: savedLog.sholawat,
        cellInfo,
        updated,
      });
    }

    if (action === "sync_hp") {
      const minutes = Math.max(0, Math.round(Number(body.minutes || 0)));
      const dash = ss.getSheetByName(SHEET_DASHBOARD);
      let cellInfo = { written: false };
      if (dash) {
        const customHpCell = prop("HP_CELL");
        if (customHpCell) {
          cellInfo = writeDashboardCellSafe(dash, customHpCell, minutes);
        } else {
          const row = findDashboardRow(dash, ["MENGURANGI HP", "GADGET", "SCREEN TIME", "PEMBATASAN HP"]);
          cellInfo = writeDashboardCellSafe(dash, "B" + (row || 9), minutes);
        }
      }
      const log = ensureLogSheet(ss, SHEET_HP_LOG, ["Tanggal", "Jam", "Menit", "Sumber"]);
      log.appendRow([todayIso, jamNow, minutes, String(body.source || "web").slice(0, 60)]);
      return jsonOut({ ok: true, action, minutes, cellInfo });
    }

    if (action === "reset_daily") {
      const rut = getRutinitasData(ss);
      const dash = readDashboardSnapshot(ss);
      const log = ensureLogSheet(ss, SHEET_LOG_DAILY, ["Tanggal", "Jumlah_Hadir", "Mood_Score", "Menit_HP", "Wiridan"]);
      log.appendRow([todayIso, rut.hadir, dash.moodScore, dash.hpMinutes, dash.wiridTotal]);

      // Kosongkan HANYA kolom C (STATUS) di RUTINITAS — rumus D & E tetap aman!
      const shRut = ss.getSheetByName(SHEET_RUTINITAS);
      if (shRut && shRut.getLastRow() >= 2) {
        const count = shRut.getLastRow() - 1;
        shRut.getRange(2, 3, count, 1).clearContent();
      }
      // Reset input harian polos (non-rumus) di DASHBOARD: MENGURANGI HP & WIRIDAN
      const shDash = ss.getSheetByName(SHEET_DASHBOARD);
      if (shDash) {
        const hpRow = findDashboardRow(shDash, ["MENGURANGI HP", "GADGET", "SCREEN TIME"]);
        if (hpRow) writeDashboardCellSafe(shDash, "B" + hpRow, 0);
        const wiridRow = findDashboardRow(shDash, ["WIRID", "ZIKIR", "DZIKIR"]);
        if (wiridRow) writeDashboardCellSafe(shDash, "B" + wiridRow, 0);
        const customWiridCell = prop("WIRID_CELL");
        if (customWiridCell) writeDashboardCellSafe(shDash, customWiridCell, 0);
        const kalOutRow = findDashboardRow(shDash, ["KALORI KELUAR", "KALORI OUT", "CALORIES OUT"]);
        if (kalOutRow) writeDashboardCellSafe(shDash, "B" + kalOutRow, 0);
      }

      return jsonOut({
        ok: true,
        action,
        archived: { tanggal: todayIso, hadir: rut.hadir, moodScore: dash.moodScore, hpMinutes: dash.hpMinutes, wiridTotal: dash.wiridTotal },
      });
    }

    return jsonOut({ ok: false, error: "Action tidak dikenal: " + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}
