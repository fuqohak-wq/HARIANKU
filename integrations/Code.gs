// ==========================================
// KONFIGURASI AMAN (SIMPAN DI SCRIPT PROPERTIES!)
// Buka Apps Script -> Project Settings -> Script Properties, lalu tambahkan:
//   TELEGRAM_TOKEN_UTAMA     = token bot aktivitas utama
//   TELEGRAM_TOKEN_MUROJAAH  = token bot murojaah
//   TELEGRAM_TOKEN_OLAHRAGA  = token bot khusus olahraga/gym
//   CHAT_ID                  = chat ID telegram Anda
//   GEMINI_API_KEY           = kunci Gemini API
//   SPREADSHEET_ID           = ID spreadsheet Anda
// ==========================================
const PROPS = PropertiesService.getScriptProperties();

function cfg(key, fallback) {
  return PROPS.getProperty(key) || fallback || "";
}

// Opsional: jalankan SEKALI di editor Apps Script setelah mengganti ISI_DISINI,
// lalu hapus kembali nilainya dari kode agar tetap aman.
function isiScriptProperties() {
  const data = {
    TELEGRAM_TOKEN_UTAMA: "ISI_DISINI",
    TELEGRAM_TOKEN_MUROJAAH: "ISI_DISINI",
    TELEGRAM_TOKEN_OLAHRAGA: "ISI_DISINI",
    CHAT_ID: "ISI_DISINI",
    GEMINI_API_KEY: "ISI_DISINI",
    SPREADSHEET_ID: "ISI_DISINI",
  };
  Object.keys(data).forEach((k) => {
    if (data[k] && data[k] !== "ISI_DISINI") PROPS.setProperty(k, data[k]);
  });
}

const SHEET_NAME = "RUTINITAS";
const LOG_SHEET_NAME = "LOG_DAILY";
const MINUM_SHEET_NAME = "MINUM_LOG";
const OLAHRAGA_SHEET_NAME = "OLAHRAGA_LOG";
const MEMBACA_SHEET_NAME = "MEMBACA_LOG";

const DEFAULT_LAT = -6.7533;
const DEFAULT_LON = 111.0381;

function getSS() {
  return SpreadsheetApp.openById(cfg("SPREADSHEET_ID"));
}

function tokenUtama() { return cfg("TELEGRAM_TOKEN_UTAMA"); }
function tokenMurojaah() { return cfg("TELEGRAM_TOKEN_MUROJAAH"); }
function tokenOlahraga() { return cfg("TELEGRAM_TOKEN_OLAHRAGA"); }
function chatId() { return cfg("CHAT_ID"); }

// ==========================================
// 0. PENCARIAN BARIS OTOMATIS (SINGLE SOURCE OF TRUTH)
// ==========================================
function cariDanTandaiRutinitas(keywords, statusBaru) {
  const ss = getSS();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return [];

  const data = sheet.getDataRange().getValues();
  const updated = [];
  for (let i = 1; i < data.length; i++) {
    const nama = String(data[i][1] || "").trim();
    const namaLower = nama.toLowerCase();
    if (!namaLower) continue;

    const cocok = keywords.some((kw) => namaLower.includes(kw));
    if (cocok) {
      const rowIndex = i + 1;
      sheet.getRange(rowIndex, 3).setValue(statusBaru);
      CacheService.getScriptCache().put("CLICKED_DONE_ROW_" + rowIndex, statusBaru === "HADIR" ? "1" : "", 120);
      updated.push({ rowIndex, nama });
    }
  }
  if (updated.length > 0) {
    sheet.getRange(2, 4).setFormula('=COUNTIF(C2:C100; "HADIR")');
  }
  return updated;
}

function catatLogAktivitas(sheetName, headerCols, rowValues) {
  const ss = getSS();
  let sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ss.insertSheet(sheetName);
    sh.appendRow(headerCols);
  }
  sh.appendRow(rowValues);
}

// Sinkron otomatis Olahraga -> hilang dari /menu Bot Utama
function tandaiOlahragaSelesai(detail) {
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  const jamStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "HH:mm");
  PROPS.setProperty("STATUS_OLAHRAGA_" + todayStr, "SELESAI");

  const updated = cariDanTandaiRutinitas(["olahraga", "gym", "fitness", "fitnes", "workout", "lari", "senam"], "HADIR");
  catatLogAktivitas(OLAHRAGA_SHEET_NAME, ["Tanggal", "Jam", "Detail"], [todayStr, jamStr, detail || "Gym/Fitness"]);
  return updated;
}

// Sinkron otomatis Murojaah & Tafsir -> masuk ke MEMBACA (& Murojaah jika ada di RUTINITAS)
function tandaiMembacaDanMurojaah(jenis, info) {
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  const jamStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "HH:mm");
  catatLogAktivitas(MEMBACA_SHEET_NAME, ["Tanggal", "Jam", "Jenis", "Keterangan"], [todayStr, jamStr, jenis, info || ""]);

  const kw = jenis === "TAFSIR"
    ? ["membaca", "baca", "tafsir", "literasi", "kitab"]
    : ["membaca", "baca", "murojaah", "murajaah", "quran", "qur'an", "tafsir"];
  const updated = cariDanTandaiRutinitas(kw, "HADIR");
  PROPS.setProperty("STATUS_MEMBACA_" + todayStr, "SELESAI");
  return updated;
}

// ==========================================
// 1. WEB APP ENDPOINTS (INTEGRASI WEB <-> TELEGRAM <-> SHEETS)
// ==========================================
function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : "status";
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");

  if (action === "status") {
    const ss = getSS();
    const sheet = ss.getSheetByName(SHEET_NAME);
    const belum = [];
    let total = 0, hadir = 0;
    if (sheet) {
      const data = sheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        const jam = String(data[i][0] || "").trim();
        const keg = String(data[i][1] || "").trim();
        const st = String(data[i][2] || "").trim().toUpperCase();
        if (!keg) continue;
        total++;
        if (st === "HADIR") hadir++;
        else belum.push({ row: i + 1, jam, kegiatan: keg, status: st || "BELUM" });
      }
    }
    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      tanggal: todayStr,
      total,
      hadir,
      belum,
      minum: hitungMinumHariIni(),
      zikir: parseInt(PROPS.getProperty("HITUNG_ZIKIR_" + todayStr) || "0", 10),
      murojaahJuz: parseInt(PROPS.getProperty("JUZ_MUROJAAH_" + todayStr) || "0", 10),
      olahragaSelesai: PROPS.getProperty("STATUS_OLAHRAGA_" + todayStr) === "SELESAI",
      membacaSelesai: PROPS.getProperty("STATUS_MEMBACA_" + todayStr) === "SELESAI",
    })).setMimeType(ContentService.MimeType.JSON);
  }

  return ContentService.createTextOutput(JSON.stringify({ ok: true, message: "API Integrasi Aktif" }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    const body = JSON.parse(raw);
    const action = String(body.action || "").toLowerCase();

    if (action === "sync_murojaah") {
      const updated = tandaiMembacaDanMurojaah("MUROJAAH", body.summary || "Murojaah web/backend");
      if (tokenUtama()) {
        kirimPesanBotDirect(tokenUtama(), `📖 *Sinkron Otomatis Murojaah → MEMBACA*\nBaris tercentang HADIR: ${updated.map((u) => u.nama).join(", ") || "MEMBACA"}`);
      }
      return jsonOut({ ok: true, updated });
    }

    if (action === "sync_tafsir") {
      const updated = tandaiMembacaDanMurojaah("TAFSIR", body.summary || "Belajar Tafsir");
      return jsonOut({ ok: true, updated });
    }

    if (action === "sync_olahraga") {
      const updated = tandaiOlahragaSelesai(body.detail || "Input dari Web");
      return jsonOut({ ok: true, updated });
    }

    if (action === "sync_minum") {
      catatMinumKeSheet();
      return jsonOut({ ok: true, total: hitungMinumHariIni() });
    }

    return jsonOut({ ok: false, error: "Action tidak dikenal" });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ==========================================
// 2. MESIN KECERDASAN BUATAN (GEMINI AI COACH)
// ==========================================
function generatePesanAI(namaKegiatan, status, infoTambahan) {
  const apiKey = cfg("GEMINI_API_KEY");
  const jamSekarang = Utilities.formatDate(new Date(), "Asia/Jakarta", "HH:mm");

  let instruksiKondisi = "";
  if (status === "HADIR") {
    instruksiKondisi = `Pengguna baru saja MENYELESAIKAN tugas/rutinitas: "${namaKegiatan}" pada pukul ${jamSekarang} WIB. ${infoTambahan || ""}\n` +
      `Berikan apresiasi yang hangat, hidup, berenergi tinggi (2-3 kalimat), dan relevan 100% dengan jenis kegiatannya!`;
  } else {
    instruksiKondisi = `Pengguna LALAI / MELEWATKAN tugas: "${namaKegiatan}" pada pukul ${jamSekarang} WIB. ${infoTambahan || ""}\n` +
      `Berikan teguran tegas namun membangun (2-3 kalimat) agar segera bangkit menebusnya sekarang juga.`;
  }

  if (!apiKey) {
    return status === "HADIR"
      ? `Mantap! Menuntaskan "${namaKegiatan}" adalah bukti disiplin yang kuat. Lanjutkan momentum positifmu!`
      : `Jangan biarkan "${namaKegiatan}" terlewat begitu saja. Ayo gerak sekarang!`;
  }

  const prompt = `Kamu adalah mentor pribadi yang cerdas, hangat, namun tegas soal disiplin waktu dan spiritualitas Islam. ` +
    `Bahasa Indonesia alami, tanpa salam pembuka.\n\n` + instruksiKondisi;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.85, maxOutputTokens: 250 },
    };
    const res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
    const json = JSON.parse(res.getContentText());
    if (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts[0]) {
      return json.candidates[0].content.parts[0].text.trim();
    }
  } catch (e) {
    Logger.log("Err Gemini AI: " + e.toString());
  }

  return status === "HADIR"
    ? `Luar biasa! Disiplin menuntaskan "${namaKegiatan}" tepat waktu. Terus jaga ritme terbaikmu!`
    : `Segera tebus "${namaKegiatan}" sekarang juga agar ritme harimu tetap terjaga!`;
}

// ==========================================
// 3. PENDENGAR REAL-TIME (BOT UTAMA + MUROJAAH + OLAHRAGA)
// ==========================================
function dengarkanTelegramTerusMenerus() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(500)) return;

  try {
    const startTime = Date.now();
    const allowed = encodeURIComponent(JSON.stringify(["message", "callback_query"]));
    let offsetUtama = parseInt(PROPS.getProperty("OFFSET_UTAMA") || "0", 10);
    let offsetMurojaah = parseInt(PROPS.getProperty("OFFSET_MUROJAAH") || "0", 10);
    let offsetOlahraga = parseInt(PROPS.getProperty("OFFSET_OLAHRAGA") || "0", 10);

    while (Date.now() - startTime < 54000) {
      // A. BOT UTAMA
      if (tokenUtama()) {
        try {
          const res = UrlFetchApp.fetch(`https://api.telegram.org/bot${tokenUtama()}/getUpdates?offset=${offsetUtama}&timeout=1&allowed_updates=${allowed}`, { muteHttpExceptions: true });
          const data = JSON.parse(res.getContentText());
          if (data.ok && data.result && data.result.length > 0) {
            for (let i = 0; i < data.result.length; i++) {
              offsetUtama = data.result[i].update_id + 1;
              PROPS.setProperty("OFFSET_UTAMA", String(offsetUtama));
              prosesUpdateBotUtama(data.result[i]);
            }
          }
        } catch (e1) {}
      }

      // B. BOT MUROJAAH
      if (tokenMurojaah()) {
        try {
          const res = UrlFetchApp.fetch(`https://api.telegram.org/bot${tokenMurojaah()}/getUpdates?offset=${offsetMurojaah}&timeout=0`, { muteHttpExceptions: true });
          const data = JSON.parse(res.getContentText());
          if (data.ok && data.result && data.result.length > 0) {
            for (let j = 0; j < data.result.length; j++) {
              offsetMurojaah = data.result[j].update_id + 1;
              PROPS.setProperty("OFFSET_MUROJAAH", String(offsetMurojaah));
              prosesUpdateBotMurojaah(data.result[j]);
            }
          }
        } catch (e2) {}
      }

      // C. BOT OLAHRAGA (TERINTEGRASI LANGSUNG KE /MENU BOT UTAMA!)
      if (tokenOlahraga()) {
        try {
          const res = UrlFetchApp.fetch(`https://api.telegram.org/bot${tokenOlahraga()}/getUpdates?offset=${offsetOlahraga}&timeout=0&allowed_updates=${allowed}`, { muteHttpExceptions: true });
          const data = JSON.parse(res.getContentText());
          if (data.ok && data.result && data.result.length > 0) {
            for (let k = 0; k < data.result.length; k++) {
              offsetOlahraga = data.result[k].update_id + 1;
              PROPS.setProperty("OFFSET_OLAHRAGA", String(offsetOlahraga));
              prosesUpdateBotOlahraga(data.result[k]);
            }
          }
        } catch (e3) {}
      }

      Utilities.sleep(600);
    }
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// 4. PEMROSES BOT OLAHRAGA (OTOMATIS HAPUS DARI /MENU UTAMA!)
// ==========================================
function prosesUpdateBotOlahraga(update) {
  const tok = tokenOlahraga();
  if (update.callback_query) {
    const cb = update.callback_query;
    const cbData = cb.data;
    UrlFetchApp.fetch(`https://api.telegram.org/bot${tok}/answerCallbackQuery`, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ callback_query_id: cb.id, text: "Tercatat & tersinkron!" }),
      muteHttpExceptions: true,
    });

    if (cbData === "GYM_DONE" || cbData === "GYM_LIGHT") {
      const label = cbData === "GYM_DONE" ? "Gym / Fitness" : "Olahraga Ringan";
      const updated = tandaiOlahragaSelesai(label);
      const syncNames = updated.map((u) => u.nama).join(", ") || "Olahraga";
      const aiMsg = generatePesanAI(label, "HADIR", "Otomatis tercentang juga di menu kegiatan utama.");
      kirimPesanBotDirect(tok, `🏋️ *${label} TERCACAT ➔ HADIR*\n✅ Otomatis hilang dari /menu Bot Utama: *${syncNames}*\n\n${aiMsg}`);
    } else if (cbData === "GYM_SKIP") {
      const aiMsg = generatePesanAI("Gym / Fitness", "GHOIB", "Pengguna menunda latihan hari ini.");
      kirimPesanBotDirect(tok, `⏳ *Belum Olahraga*\n${aiMsg}`);
    }
    return;
  }

  if (update.message && update.message.text) {
    const txt = update.message.text.trim().toLowerCase();
    if (txt === "1" || txt === "sudah" || txt === "done" || txt.includes("gym") || txt.includes("fitnes") || txt.includes("lari")) {
      const updated = tandaiOlahragaSelesai(update.message.text.trim());
      const syncNames = updated.map((u) => u.nama).join(", ") || "Olahraga";
      const aiMsg = generatePesanAI("Gym / Fitness", "HADIR", "");
      kirimPesanBotDirect(tok, `🏋️ *Olahraga Tercatat ➔ HADIR*\n✅ Otomatis sinkron ke /menu: *${syncNames}*\n\n${aiMsg}`);
    } else if (txt === "0" || txt === "belum") {
      kirimPesanBotDirect(tok, `⚠️ *Belum Gym/Fitness.*\n${generatePesanAI("Gym / Fitness", "GHOIB", "")}`);
    } else if (txt === "/start" || txt === "/menu") {
      kirimPengingatOlahraga(true);
    }
  }
}

function kirimPengingatOlahraga(force) {
  const tok = tokenOlahraga();
  if (!tok) return;
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  if (!force && PROPS.getProperty("STATUS_OLAHRAGA_" + todayStr) === "SELESAI") return;

  const jam = parseInt(Utilities.formatDate(new Date(), "Asia/Jakarta", "HH"), 10);
  if (!force && (jam < 6 || jam > 20)) return;

  UrlFetchApp.fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      chat_id: chatId(),
      text: "🏋️ *WAKTUNYA GYM / FITNESS!*\nJaga kebugaran raga supaya kuat ibadah & berkarya.\nPilih status (otomatis hilang dari `/menu` utama):",
      parse_mode: "Markdown",
      reply_markup: JSON.stringify({
        inline_keyboard: [
          [{ text: "🏋️ Sudah Gym / Fitness", callback_data: "GYM_DONE" }],
          [{ text: "🏃 Sudah Olahraga Ringan", callback_data: "GYM_LIGHT" }],
          [{ text: "⏭️ Belum / Nanti", callback_data: "GYM_SKIP" }],
        ],
      }),
    }),
    muteHttpExceptions: true,
  });
}

// ==========================================
// 5. PEMROSES BOT UTAMA & BOT MUROJAAH
// ==========================================
function prosesUpdateBotUtama(update) {
  const ss = getSS();
  const cache = CacheService.getScriptCache();
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");

  if (update.callback_query) {
    const cb = update.callback_query;
    const cbData = cb.data;
    const msgId = cb.message.message_id;
    const existingMarkup = cb.message.reply_markup;

    UrlFetchApp.fetch(`https://api.telegram.org/bot${tokenUtama()}/answerCallbackQuery`, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ callback_query_id: cb.id, text: "⚡ Tercentang!" }),
      muteHttpExceptions: true,
    });

    if (cbData && cbData.startsWith("DONE_ROW_")) {
      const rowIndex = parseInt(cbData.replace("DONE_ROW_", ""), 10);
      cache.put("CLICKED_" + cbData, "1", 60);
      perbaruiTampilanTombolLayar(msgId, existingMarkup, cbData, cache);

      const sheet = ss.getSheetByName(SHEET_NAME);
      const namaKegiatan = String(sheet.getRange(rowIndex, 2).getValue()).trim();
      sheet.getRange(rowIndex, 3).setValue("HADIR");
      sheet.getRange(2, 4).setFormula('=COUNTIF(C2:C100; "HADIR")');

      const nLow = namaKegiatan.toLowerCase();
      if (nLow.includes("zikir")) PROPS.setProperty("HITUNG_ZIKIR_" + todayStr, "1000");
      if (nLow.includes("sedekah")) PROPS.setProperty("STATUS_SEDEKAH_" + todayStr, "SELESAI");
      if (nLow.includes("olahraga") || nLow.includes("gym") || nLow.includes("fitnes")) PROPS.setProperty("STATUS_OLAHRAGA_" + todayStr, "SELESAI");
      if (nLow.includes("membaca") || nLow.includes("tafsir") || nLow.includes("murojaah")) PROPS.setProperty("STATUS_MEMBACA_" + todayStr, "SELESAI");

      kirimPesanBotDirect(tokenUtama(), `✅ *${namaKegiatan}* ➔ *HADIR*\n\n${generatePesanAI(namaKegiatan, "HADIR", "")}`);
    } else if (cbData === "DONE_MINUM") {
      catatMinumKeSheet();
      const total = hitungMinumHariIni();
      if (total >= 10) perbaruiTampilanTombolLayar(msgId, existingMarkup, cbData, cache);
      kirimPesanBotDirect(tokenUtama(), `🚰 *Minum Tercatat:* *${total}/10* gelas.\n\n${generatePesanAI("Minum Air Putih", "HADIR", `Total ${total}/10 gelas.`)}`);
    }
    return;
  }

  if (update.message && update.message.location) {
    PROPS.setProperty("USER_LAT", String(update.message.location.latitude));
    PROPS.setProperty("USER_LON", String(update.message.location.longitude));
    PROPS.deleteProperty("JADWAL_SHALAT_" + Utilities.formatDate(new Date(), "Asia/Jakarta", "dd-MM-yyyy"));
    kirimPesanDenganMenuUtama("📍 Lokasi diperbarui. Jadwal shalat otomatis disesuaikan.");
    return;
  }

  if (update.message && update.message.text) {
    const userText = update.message.text.trim();
    const low = userText.toLowerCase();

    if (low === "/start" || low === "/menu" || userText === "📋 BELUM SELESAI" || low === "cek") {
      kirimDaftarBelumSelesai();
      return;
    }
    if (userText === "📊 REKAP" || low === "rekap") {
      kirimRekapHariIni();
      return;
    }
    if (low.includes("tafsir")) {
      const updated = tandaiMembacaDanMurojaah("TAFSIR", userText);
      kirimPesanDenganMenuUtama(`📚 *Tafsir Tercatat ➔ MEMBACA (${updated.map((u) => u.nama).join(", ") || "HADIR"})*`);
      return;
    }

    const replyMsg = update.message.reply_to_message;
    const replyText = replyMsg ? (replyMsg.text || "") : "";
    const replyId = replyMsg ? replyMsg.message_id : null;

    if ((replyId && PROPS.getProperty("MSG_MINUM_" + replyId)) || replyText.includes("MINUM AIR")) {
      if (userText === "1" || low === "sudah") {
        catatMinumKeSheet();
        const total = hitungMinumHariIni();
        kirimPesanBotDirect(tokenUtama(), `🚰 *Minum Tercatat:* *${total}/10* gelas.`);
      }
      return;
    }

    if ((replyId && PROPS.getProperty("MSG_ZIKIR_" + replyId)) || replyText.includes("ZIKIR HARIAN")) {
      const inputZikir = parseInt(userText, 10);
      if (!isNaN(inputZikir)) {
        const currentZikir = parseInt(PROPS.getProperty("HITUNG_ZIKIR_" + todayStr) || "0", 10) + inputZikir;
        PROPS.setProperty("HITUNG_ZIKIR_" + todayStr, String(currentZikir));
        if (currentZikir >= 1000) cariDanTandaiRutinitas(["zikir", "sholawat", "istighfar"], "HADIR");
        kirimPesanBotDirect(tokenUtama(), `📿 Zikir tercatat: *${currentZikir}/1000*`);
      }
      return;
    }

    if ((replyId && PROPS.getProperty("MSG_SEDEKAH_" + replyId)) || replyText.includes("SEDEKAH HARIAN")) {
      if (userText === "1" || low === "sudah") {
        PROPS.setProperty("STATUS_SEDEKAH_" + todayStr, "SELESAI");
        cariDanTandaiRutinitas(["sedekah", "infaq"], "HADIR");
        kirimPesanBotDirect(tokenUtama(), `💎 *Sedekah Tercatat ➔ HADIR*`);
      }
      return;
    }

    let rowIndex = null;
    if (replyId && PROPS.getProperty("MSG_RUTIN_" + replyId)) {
      rowIndex = parseInt(PROPS.getProperty("MSG_RUTIN_" + replyId), 10);
    } else if (replyText) {
      const sheet = ss.getSheetByName(SHEET_NAME);
      const sheetData = sheet.getDataRange().getValues();
      for (let j = 1; j < sheetData.length; j++) {
        const keg = String(sheetData[j][1]).trim();
        if (keg && replyText.includes(keg)) { rowIndex = j + 1; break; }
      }
    } else if (userText === "1" || userText === "0") {
      const activeRow = PROPS.getProperty("ACTIVE_ROW");
      if (activeRow) rowIndex = parseInt(activeRow, 10);
    }

    if (rowIndex) {
      const sheet = ss.getSheetByName(SHEET_NAME);
      const namaKeg = String(sheet.getRange(rowIndex, 2).getValue()).trim();
      if (userText === "1" || low === "sudah") {
        sheet.getRange(rowIndex, 3).setValue("HADIR");
        sheet.getRange(2, 4).setFormula('=COUNTIF(C2:C100; "HADIR")');
        kirimPesanBotDirect(tokenUtama(), `✅ *${namaKeg}* ➔ *HADIR*\n\n${generatePesanAI(namaKeg, "HADIR", "")}`);
      } else if (userText === "0" || low === "belum") {
        sheet.getRange(rowIndex, 3).setValue("GHOIB");
        kirimPesanBotDirect(tokenUtama(), `❌ *${namaKeg}* ➔ *GHOIB*\n\n${generatePesanAI(namaKeg, "GHOIB", "")}`);
      }
    }
  }
}

function prosesUpdateBotMurojaah(update) {
  if (!update.message || !update.message.text) return;
  const raw = update.message.text.trim();
  const low = raw.toLowerCase();
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");

  // Dukungan kata "tafsir" langsung masuk ke MEMBACA
  if (low.includes("tafsir")) {
    const updated = tandaiMembacaDanMurojaah("TAFSIR", raw);
    kirimPesanBotDirect(tokenMurojaah(), `📚 *Tafsir Tercatat → MEMBACA* (${updated.map((u) => u.nama).join(", ") || "HADIR"})`);
    return;
  }

  const inputJuz = parseInt(raw, 10);
  if (isNaN(inputJuz)) return;

  const currentJuz = parseInt(PROPS.getProperty("JUZ_MUROJAAH_" + todayStr) || "0", 10) + inputJuz;
  PROPS.setProperty("JUZ_MUROJAAH_" + todayStr, String(currentJuz));

  // Otomatis centang MEMBACA & Murojaah di /menu Bot Utama!
  const updated = tandaiMembacaDanMurojaah("MUROJAAH", `${inputJuz} Juz (total ${currentJuz}/6 Juz)`);
  const syncTxt = updated.map((u) => u.nama).join(", ") || "MEMBACA";

  if (currentJuz >= 6) {
    kirimPesanBotDirect(tokenMurojaah(), `🌟 *TUNTAS ${currentJuz}/6 JUZ!*\n✅ Tersinkron ke /menu: *${syncTxt}*\n\n${generatePesanAI("Murojaah 6 Juz", "HADIR", "")}`);
  } else {
    kirimPesanBotDirect(tokenMurojaah(), `📖 Tercatat *${currentJuz}/6 Juz*\n✅ Tersinkron ke /menu: *${syncTxt}*\n\n${generatePesanAI("Murojaah Al-Qur'an", "HADIR", `Kurang ${6 - currentJuz} Juz.`)}`);
  }
}

// ==========================================
// 6. DAFTAR /MENU, REKAP, PENGINGAT & TRIGGER
// ==========================================
function kirimDaftarBelumSelesai() {
  const sheet = getSS().getSheetByName(SHEET_NAME);
  if (!sheet) return;
  const cache = CacheService.getScriptCache();
  const data = sheet.getDataRange().getValues();
  const inlineButtons = [];
  let adaYangBelum = false;

  for (let i = 1; i < data.length; i++) {
    const jam = String(data[i][0]).trim();
    const kegiatan = String(data[i][1]).trim();
    const status = String(data[i][2]).trim().toUpperCase();
    if (!kegiatan) continue;
    const rowIndex = i + 1;
    if (status !== "HADIR" && !cache.get("CLICKED_DONE_ROW_" + rowIndex)) {
      adaYangBelum = true;
      const labelJam = jam ? `${jam.split("-")[0]} ` : "";
      inlineButtons.push([{ text: `✅ ${labelJam}${kegiatan.substring(0, 30)}`, callback_data: `DONE_ROW_${rowIndex}` }]);
    }
  }

  const jmlMinum = hitungMinumHariIni();
  if (jmlMinum < 10) {
    adaYangBelum = true;
    inlineButtons.push([{ text: `🚰 +1 Gelas Minum (${jmlMinum}/10)`, callback_data: "DONE_MINUM" }]);
  }

  if (!adaYangBelum) {
    kirimPesanDenganMenuUtama("🎉 Semua kegiatan hari ini sudah *100% HADIR*!");
    return;
  }

  UrlFetchApp.fetch(`https://api.telegram.org/bot${tokenUtama()}/sendMessage`, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      chat_id: chatId(),
      text: "📋 *BELUM SELESAI* _(Sinkron otomatis dgn Bot Olahraga & Murojaah/Tafsir)_:",
      parse_mode: "Markdown",
      reply_markup: JSON.stringify({ inline_keyboard: inlineButtons }),
    }),
    muteHttpExceptions: true,
  });
}

function kirimRekapHariIni() {
  const sheet = getSS().getSheetByName(SHEET_NAME);
  const data = sheet.getDataRange().getValues();
  let totalKeg = 0, totalHadir = 0;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]).trim()) {
      totalKeg++;
      if (String(data[i][2]).trim().toUpperCase() === "HADIR") totalHadir++;
    }
  }
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  kirimPesanDenganMenuUtama(
    `📊 *REKAP HARI INI*\n` +
    `• Rutinitas: *${totalHadir}/${totalKeg}*\n` +
    `• Minum: *${hitungMinumHariIni()}/10* gelas\n` +
    `• Zikir: *${PROPS.getProperty("HITUNG_ZIKIR_" + todayStr) || "0"}/1000*\n` +
    `• Murojaah: *${PROPS.getProperty("JUZ_MUROJAAH_" + todayStr) || "0"}/6* Juz\n` +
    `• Olahraga: *${PROPS.getProperty("STATUS_OLAHRAGA_" + todayStr) === "SELESAI" ? "HADIR" : "BELUM"}*\n` +
    `• Membaca: *${PROPS.getProperty("STATUS_MEMBACA_" + todayStr) === "SELESAI" ? "HADIR" : "BELUM"}*`
  );
}

function perbaruiTampilanTombolLayar(msgId, existingMarkup, clickedData, cache) {
  if (!existingMarkup || !existingMarkup.inline_keyboard) return;
  const filteredKeyboard = existingMarkup.inline_keyboard.filter((row) => {
    const btnData = row[0].callback_data;
    if (btnData === clickedData) return false;
    if (cache.get("CLICKED_" + btnData)) return false;
    return true;
  });

  if (filteredKeyboard.length === 0) {
    UrlFetchApp.fetch(`https://api.telegram.org/bot${tokenUtama()}/editMessageText`, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ chat_id: chatId(), message_id: msgId, text: "🎉 *SEMUA SUDAH TERCENTANG!*", parse_mode: "Markdown" }),
      muteHttpExceptions: true,
    });
  } else {
    UrlFetchApp.fetch(`https://api.telegram.org/bot${tokenUtama()}/editMessageReplyMarkup`, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ chat_id: chatId(), message_id: msgId, reply_markup: JSON.stringify({ inline_keyboard: filteredKeyboard }) }),
      muteHttpExceptions: true,
    });
  }
}

function cekSemuaJadwalMenitan() {
  kirimNotifikasiJadwal();
  cekPengingatShalat();
  cekDeadlineMurojaahJam16();
}

function kirimNotifikasiJadwal() {
  const sheet = getSS().getSheetByName(SHEET_NAME);
  if (!sheet) return;
  const data = sheet.getDataRange().getValues();
  const currentTimeStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "HH:mm");
  for (let i = 1; i < data.length; i++) {
    const jamRange = String(data[i][0]).trim();
    const kegiatan = String(data[i][1]).trim();
    if (!jamRange || !jamRange.includes("-")) continue;
    let jamMulai = jamRange.split("-")[0].trim().replace(".", ":");
    if (jamMulai.length === 4) jamMulai = "0" + jamMulai;
    if (jamMulai === currentTimeStr) {
      const rowIndex = i + 1;
      const msgId = kirimPesanNotifLayarKunci(tokenUtama(), `⏰ *${jamRange}*\n*${kegiatan}*\n\nBalas *1* = Hadir | *0* = Belum`);
      if (msgId) {
        PROPS.setProperty("MSG_RUTIN_" + msgId, String(rowIndex));
        PROPS.setProperty("ACTIVE_ROW", String(rowIndex));
      }
    }
  }
}

function kirimPengingatMinum() {
  const jam = parseInt(Utilities.formatDate(new Date(), "Asia/Jakarta", "HH"), 10);
  if (jam < 5 || jam > 20) return;
  const countMinum = hitungMinumHariIni();
  if (countMinum >= 10) return;
  const msgId = kirimPesanNotifLayarKunci(tokenUtama(), `🚰 *MINUM AIR (${countMinum}/10)*\nBalas *1* jika sudah minum.`);
  if (msgId) PROPS.setProperty("MSG_MINUM_" + msgId, "TRUE");
}

function kirimPengingatIbadahDanMurojaah() {
  const now = new Date();
  const jam = parseInt(Utilities.formatDate(now, "Asia/Jakarta", "HH"), 10);
  if (jam < 6 || jam > 20) return;
  const todayStr = Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd");

  const currentZikir = parseInt(PROPS.getProperty("HITUNG_ZIKIR_" + todayStr) || "0", 10);
  if (currentZikir < 1000) {
    const msgId = kirimPesanNotifLayarKunci(tokenUtama(), `📿 *ZIKIR HARIAN (${currentZikir}/1000)*\nBalas angka jumlah zikir:`);
    if (msgId) PROPS.setProperty("MSG_ZIKIR_" + msgId, "TRUE");
  }
  if (!PROPS.getProperty("STATUS_SEDEKAH_" + todayStr)) {
    const msgId = kirimPesanNotifLayarKunci(tokenUtama(), `💰 *SEDEKAH HARIAN*\nBalas *1* = Sudah | *0* = Belum`);
    if (msgId) PROPS.setProperty("MSG_SEDEKAH_" + msgId, "TRUE");
  }
  const currentJuz = parseInt(PROPS.getProperty("JUZ_MUROJAAH_" + todayStr) || "0", 10);
  if (currentJuz < 6 && tokenMurojaah()) {
    kirimPesanBotDirect(tokenMurojaah(), `📖 *MUROJAAH (${currentJuz}/6 Juz)*\nKurang *${6 - currentJuz} Juz* lagi. Balas angka Juz (atau "tafsir ..."):`);
  }
}

function cekDeadlineMurojaahJam16() {
  const now = new Date();
  if (Utilities.formatDate(now, "Asia/Jakarta", "HH:mm") === "16:00" && tokenMurojaah()) {
    const todayStr = Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd");
    const currentJuz = parseInt(PROPS.getProperty("JUZ_MUROJAAH_" + todayStr) || "0", 10);
    if (currentJuz < 6) {
      kirimPesanBotDirect(tokenMurojaah(), `🔥 *DEADLINE JAM 16:00 LEWAT! (${currentJuz}/6 Juz)*\n\n${generatePesanAI("Murojaah 6 Juz", "GHOIB", `Baru ${currentJuz}/6 Juz.`)}`);
    }
  }
}

function cekPengingatShalat() {
  const timings = getJadwalShalatHariIni();
  if (!timings) return;
  const now = new Date();
  const dateStr = Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd");
  const daftar = { Subuh: timings.Fajr, Dzuhur: timings.Dhuhr, Ashar: timings.Asr, Maghrib: timings.Maghrib, Isya: timings.Isha };
  for (const nama in daftar) {
    const jamStr = daftar[nama].split(" ")[0];
    const shalatTime = new Date(`${dateStr}T${jamStr}:00+07:00`);
    if (Math.floor((shalatTime.getTime() - now.getTime()) / 60000) === 1) {
      kirimPesanBotDirect(tokenUtama(), `🕌 *1 MENIT LAGI ${nama.toUpperCase()} (${jamStr})*\nSegera wudhu & berjamaah!`);
    }
  }
}

function getJadwalShalatHariIni() {
  const lat = PROPS.getProperty("USER_LAT") || DEFAULT_LAT;
  const lon = PROPS.getProperty("USER_LON") || DEFAULT_LON;
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "dd-MM-yyyy");
  const cacheKey = "JADWAL_SHALAT_" + todayStr;
  const cached = PROPS.getProperty(cacheKey);
  if (cached) return JSON.parse(cached);
  try {
    const res = UrlFetchApp.fetch(`https://api.aladhan.com/v1/timings/${todayStr}?latitude=${lat}&longitude=${lon}&method=2`);
    const json = JSON.parse(res.getContentText());
    if (json.code === 200) {
      PROPS.setProperty(cacheKey, JSON.stringify(json.data.timings));
      return json.data.timings;
    }
  } catch (e) {}
  return null;
}

function setupTriggers() {
  [tokenUtama(), tokenMurojaah(), tokenOlahraga()].forEach((t) => {
    if (t) UrlFetchApp.fetch(`https://api.telegram.org/bot${t}/deleteWebhook?drop_pending_updates=true`, { muteHttpExceptions: true });
  });
  ScriptApp.getProjectTriggers().forEach((tr) => ScriptApp.deleteTrigger(tr));

  ScriptApp.newTrigger("dengarkanTelegramTerusMenerus").timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger("cekSemuaJadwalMenitan").timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger("kirimPengingatMinum").timeBased().everyMinutes(30).create();
  ScriptApp.newTrigger("kirimPengingatIbadahDanMurojaah").timeBased().everyHours(2).create();
  ScriptApp.newTrigger("kirimPengingatOlahraga").timeBased().everyHours(3).create();
  ScriptApp.newTrigger("autoResetHarian").timeBased().atHour(23).nearMinute(55).everyDays(1).create();
  Logger.log("Semua trigger (Utama + Murojaah + Olahraga) aktif!");
}

function kirimPesanNotifLayarKunci(token, text) {
  const res = UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      chat_id: chatId(),
      text,
      parse_mode: "Markdown",
      reply_markup: JSON.stringify({ force_reply: true, selective: true }),
    }),
    muteHttpExceptions: true,
  });
  const json = JSON.parse(res.getContentText());
  return (json.ok && json.result) ? json.result.message_id : null;
}

function kirimPesanDenganMenuUtama(text) {
  UrlFetchApp.fetch(`https://api.telegram.org/bot${tokenUtama()}/sendMessage`, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      chat_id: chatId(),
      text,
      parse_mode: "Markdown",
      reply_markup: JSON.stringify({
        keyboard: [[{ text: "📋 BELUM SELESAI" }, { text: "📊 REKAP" }]],
        resize_keyboard: true,
        is_persistent: true,
      }),
    }),
    muteHttpExceptions: true,
  });
}

function kirimPesanBotDirect(token, text) {
  const payload = { chat_id: chatId(), text, parse_mode: "Markdown" };
  if (token === tokenUtama()) {
    payload.reply_markup = JSON.stringify({
      keyboard: [[{ text: "📋 BELUM SELESAI" }, { text: "📊 REKAP" }]],
      resize_keyboard: true,
      is_persistent: true,
    });
  }
  UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
}

function hitungMinumHariIni() {
  const sheet = getSS().getSheetByName(MINUM_SHEET_NAME);
  if (!sheet) return 0;
  const displayData = sheet.getDataRange().getDisplayValues();
  const todayStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "dd/MM/yyyy");
  let count = 0;
  for (let i = 1; i < displayData.length; i++) {
    if (String(displayData[i][0]).trim() === todayStr) count += parseInt(displayData[i][1] || 1, 10);
  }
  return count;
}

function catatMinumKeSheet() {
  const ss = getSS();
  let sheet = ss.getSheetByName(MINUM_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(MINUM_SHEET_NAME);
    sheet.appendRow(["tanggal", "jumlah_l", "JML NOW"]);
  }
  sheet.appendRow([Utilities.formatDate(new Date(), "Asia/Jakarta", "dd/MM/yyyy"), 1]);
}

function autoResetHarian() {
  const ss = getSS();
  const sheet = ss.getSheetByName(SHEET_NAME);
  let logSheet = ss.getSheetByName(LOG_SHEET_NAME);
  if (!logSheet) {
    logSheet = ss.insertSheet(LOG_SHEET_NAME);
    logSheet.appendRow(["Tanggal", "Jumlah_Hadir"]);
  }
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const rangeStatus = sheet.getRange(2, 3, lastRow - 1, 1);
    const statusValues = rangeStatus.getValues();
    let countHadir = 0;
    for (let i = 0; i < statusValues.length; i++) {
      if (String(statusValues[i][0]).toUpperCase() === "HADIR") countHadir++;
    }
    logSheet.appendRow([Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd"), countHadir]);
    rangeStatus.setValues(new Array(statusValues.length).fill([""]));
    sheet.getRange(2, 4).setValue(0);
  }
}
