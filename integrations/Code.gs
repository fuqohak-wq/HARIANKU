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
const SHEET_HP_LOG = "HP_LOG";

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
  if (n >= 80) return "OPTIMAL";
  if (n >= 60) return "STABIL";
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

  if (!sh) {
    return { map, moodScore, moodStatus, hpMinutes, wiridTotal };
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
      const numeric = Number(cVal !== "" && cVal !== null ? cVal : bVal);
      if (isFinite(numeric) && numeric >= 0) {
        moodScore = numeric;
        moodStatus = deriveMoodStatus(numeric);
      } else if (typeof cVal === "string" && cVal.trim()) {
        moodStatus = cVal.trim().toUpperCase();
      }
    }
    if (key.indexOf("MENGURANGI HP") !== -1 || key === "HP" || key.indexOf("GADGET") !== -1) {
      hpMinutes = Number(bVal) || 0;
    }
    if (key.indexOf("WIRID") !== -1 || key.indexOf("ZIKIR") !== -1) {
      wiridTotal = Number(bVal) || 0;
    }
  }

  // Fallback jika user memakai cell khusus WIRID_CELL di Script Properties
  const customWiridCell = prop("WIRID_CELL");
  if (customWiridCell) {
    try {
      wiridTotal = Number(sh.getRange(customWiridCell).getValue()) || wiridTotal;
    } catch (e) {}
  }

  return { map, moodScore, moodStatus, moodRow, hpMinutes, wiridTotal };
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
    const chart = readRoutineChart(ss, 30);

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
      wiridTotal: dashboard.wiridTotal,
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
      return jsonOut({ ok: true, action, rowIndex, nama, status: statusValue });
    }

    // Aturan pengguna: semua baris mengandung MUROJAAH ditandai HADIR; MEMBACA terpisah!
    if (action === "sync_murojaah") {
      const updated = markRowsByKeywords(ss, ["murojaah", "murajaah"], "HADIR");
      const log = ensureLogSheet(ss, SHEET_MUROJAAH_LOG, ["Tanggal", "Jam", "Keterangan"]);
      log.appendRow([todayIso, jamNow, String(body.summary || "Murojaah selesai").slice(0, 240)]);
      return jsonOut({ ok: true, action, updated });
    }

    if (action === "sync_tafsir" || action === "sync_membaca") {
      const updated = markRowsByKeywords(ss, ["membaca", "baca", "tafsir", "literasi"], "HADIR");
      const log = ensureLogSheet(ss, SHEET_MEMBACA_LOG, ["Tanggal", "Jam", "Jenis", "Keterangan"]);
      log.appendRow([todayIso, jamNow, action === "sync_tafsir" ? "TAFSIR" : "MEMBACA", String(body.summary || "").slice(0, 240)]);
      return jsonOut({ ok: true, action, updated });
    }

    if (action === "sync_olahraga") {
      const updated = markRowsByKeywords(ss, ["olahraga", "fitness", "fitnes", "gym", "workout", "lari", "senam"], "HADIR");
      const log = ensureLogSheet(ss, SHEET_OLAHRAGA_LOG, ["Tanggal", "Jam", "Detail"]);
      log.appendRow([todayIso, jamNow, String(body.detail || body.summary || "Olahraga").slice(0, 200)]);
      return jsonOut({ ok: true, action, updated });
    }

    if (action === "sync_minum") {
      const amount = Math.max(1, parseInt(body.amount || 1, 10) || 1);
      const sh = ensureLogSheet(ss, SHEET_MINUM_LOG, ["tanggal", "jumlah_l", "JML NOW"]);
      sh.appendRow([todayId, amount]);
      return jsonOut({ ok: true, action, minum: hitungMinumHariIni(ss) });
    }

    if (action === "sync_wiridan") {
      const total = Math.max(0, parseInt(body.total || 0, 10) || 0);
      const dash = ss.getSheetByName(SHEET_DASHBOARD);
      let cellInfo = { written: false };
      if (dash) {
        const customWiridCell = prop("WIRID_CELL");
        if (customWiridCell) {
          cellInfo = writeDashboardCellSafe(dash, customWiridCell, total);
        } else {
          let row = findDashboardRow(dash, ["WIRID", "ZIKIR", "DZIKIR"]);
          if (!row) {
            // Aman: tambahkan baris WIRIDAN di bawah baris terakhir agar MENGURANGI HP (B9) & MOOD (C11) tidak tertimpa/bergeser!
            row = dash.getLastRow() + 1;
            dash.getRange(row, 1).setValue("WIRIDAN");
          }
          cellInfo = writeDashboardCellSafe(dash, "B" + row, total);
        }
      }
      let updated = [];
      if (total >= 1000) {
        updated = markRowsByKeywords(ss, ["zikir", "dzikir", "wirid", "sholawat", "istighfar"], "HADIR");
      }
      return jsonOut({ ok: true, action, total, cellInfo, updated });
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
