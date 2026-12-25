// Verschlüsselung ruhender Daten (Standard AppFactory 3.19): Fotos als Datei (AFENC2) und sensible Textspalten (afe1:).
// Der Schlüssel liegt unter data/.data-key (oder DATA_KEY), nie in der Datenbank.
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const config = require('../config');
const ev = require('./export-verschluesselung');
const ruhe = require('./ruhe-verschluesselung');

let key = null;
const datenKey = () => (key ||= ev.datenschluessel(config.DATA_DIR));

// Spalten, die verschlüsselt in der Datenbank liegen (nie Such-, Sortier- oder Verknüpfungsspalten).
const SPALTEN = {
  meters: ['bemerkung'],
  readings: ['bemerkung'],
  reading_corrections: ['bemerkung', 'admin_kommentar'],
  audit_log: ['details'],
};

const istFeld = (v) => typeof v === 'string' && v.startsWith('afe1:');
function verschluesseleZeile(tabelle, zeile) {
  const spalten = SPALTEN[tabelle];
  if (!spalten || !zeile || typeof zeile !== 'object') return zeile;
  const neu = { ...zeile };
  for (const s of spalten) {
    if (typeof neu[s] === 'string' && neu[s] !== '' && !istFeld(neu[s])) neu[s] = ev.verschluessleFeld(neu[s], datenKey());
  }
  return neu;
}
function entschluesseleWerte(wert, tiefe = 0) {
  if (tiefe > 3) return wert;
  if (istFeld(wert)) { try { return ev.entschluessleFeld(wert, datenKey()); } catch { return ''; } }
  if (Array.isArray(wert)) { for (let i = 0; i < wert.length; i++) wert[i] = entschluesseleWerte(wert[i], tiefe + 1); return wert; }
  if (wert && typeof wert === 'object' && Object.getPrototypeOf(wert) === Object.prototype) {
    for (const k of Object.keys(wert)) if (istFeld(wert[k])) wert[k] = entschluesseleWerte(wert[k], tiefe + 1);
    return wert;
  }
  return wert;
}

/** Hängt die Spaltenverschlüsselung an eine knex-Instanz: insert/update verschlüsseln, Ergebnisse werden entschlüsselt. */
function installiere(knex) {
  const QB = Object.getPrototypeOf(knex('meters'));
  if (QB.__ruhe) return;
  QB.__ruhe = true;
  const tabelle = (qb) => {
    const t = qb._single && qb._single.table;
    return typeof t === 'string' ? t.split(/\s+as\s+/i)[0] : null;
  };
  const insert = QB.insert;
  QB.insert = function (daten, ...rest) {
    const t = tabelle(this);
    if (t && SPALTEN[t]) daten = Array.isArray(daten) ? daten.map((z) => verschluesseleZeile(t, z)) : verschluesseleZeile(t, daten);
    return insert.call(this, daten, ...rest);
  };
  const update = QB.update;
  QB.update = function (daten, ...rest) {
    const t = tabelle(this);
    if (t && SPALTEN[t] && daten && typeof daten === 'object' && !Array.isArray(daten)) daten = verschluesseleZeile(t, daten);
    return update.call(this, daten, ...rest);
  };
}

// ---------- Dateien ----------
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const schreibeFoto = (puffer, ziel) => ruhe.schreibeVerschluesselt(Readable.from([puffer]), ziel, datenKey());
const groesse = (datei) => ruhe.groesseKlar(datei);
const lesestrom = (datei) => ruhe.oeffneLesestrom(datei, datenKey());
function sendeFoto(res, datei) {
  res.setHeader('Content-Type', MIME[path.extname(datei).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Content-Length', String(groesse(datei)));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  const s = lesestrom(datei);
  s.on('error', () => res.destroy());
  s.pipe(res);
}

/** Beim Start: vorhandene Fotos und Textspalten verschlüsseln (wiederholbar). */
async function verschluesseleBestand(knex, log = console) {
  let dateien = 0; let felder = 0;
  try {
    for (const e of fs.readdirSync(config.UPLOADS_DIR, { withFileTypes: true })) {
      if (!e.isFile() || e.name.startsWith('.')) continue;
      if (await ruhe.verschluesselDatei(path.join(config.UPLOADS_DIR, e.name), datenKey())) dateien++;
    }
    const tmp = config.TMP_UPLOADS_DIR;
    if (fs.existsSync(tmp)) for (const n of fs.readdirSync(tmp)) { if (await ruhe.verschluesselDatei(path.join(tmp, n), datenKey())) dateien++; }
  } catch (err) { log.error('[verschlüsselung] Fotos:', err.message); }
  for (const [t, spalten] of Object.entries(SPALTEN)) {
    for (const s of spalten) {
      try {
        const zeilen = await knex(t).whereNotNull(s).where(s, '!=', '').whereNot(s, 'like', 'afe1:%').select('id', s);
        for (const z of zeilen) { await knex(t).where({ id: z.id }).update({ [s]: z[s] }); felder++; }
      } catch (err) { log.error(`[verschlüsselung] ${t}.${s}:`, err.message); }
    }
  }
  if (dateien || felder) log.log(`[verschlüsselung] ${dateien} Foto(s) und ${felder} Textfeld(er) verschlüsselt.`);
}

module.exports = { entschluesseleWerte, installiere, verschluesseleBestand, schreibeFoto, sendeFoto, groesse, lesestrom, datenKey, SPALTEN };
