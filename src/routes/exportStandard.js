// Standard „Export, Verschlüsselung, 2FA“ (AppFactory 3.19): vollständiger, passwortgeschützter Export (AES-256-ZIP).
const fs = require('fs');
const path = require('path');
const express = require('express');
const knex = require('../db/knex');
const config = require('../config');
const settings = require('../lib/settings');
const audit = require('../lib/audit');
const zf = require('../lib/zweiFaktor');
const ev = require('../lib/export-verschluesselung');
const { registriere } = require('../lib/export-routen');
const { requireAuth, requireAdmin } = require('../lib/auth');
const pkg = require('../../package.json');

const router = express.Router();
const KEY = 'export_schluessel';
const TABELLEN = ['meter_types', 'meter_groups', 'meters', 'readings', 'photos', 'user_group_permissions', 'audit_log'];

async function* eintraege() {
  yield { name: 'LIESMICH.txt', daten: `Zaehlwerk – vollständiger Export (Version ${pkg.version}, ${new Date().toISOString().slice(0, 10)})

Ordner: stammdaten/ (Zählerarten, Gruppen, Zähler), messwerte/, fotos/ (Originaldateien) und konten/ (Benutzer ohne Passwort-Prüfwerte und 2FA-Geheimnisse), protokoll/ (Audit-Log).
Tabellen liegen als CSV (Excel/LibreOffice, UTF-8) und JSON vor. Die ZIP-Datei ist mit AES-256 verschlüsselt; das Passwort ist der Entschlüsselungsschlüssel.
Öffnen mit 7-Zip, WinZip, Keka oder The Unarchiver. Sind Schlüssel und 12 Wiederherstellungs-Wörter verloren, lässt sich diese Datei nicht mehr öffnen.
` };
  const ordner = { meter_types: 'stammdaten', meter_groups: 'stammdaten', meters: 'stammdaten', readings: 'messwerte', photos: 'fotos', user_group_permissions: 'konten', audit_log: 'protokoll' };
  for (const t of TABELLEN) yield* ev.tabellenEintraege(ordner[t], t, await knex(t).select('*'));
  yield* ev.tabellenEintraege('konten', 'benutzer', await knex('users').select('id', 'email', 'role', 'active', 'totp_enabled', 'created_at'));
  const fotos = await knex('photos').select('filename', 'original_name');
  for (const f of fotos) {
    const p = path.join(config.UPLOADS_DIR, path.basename(String(f.filename)));
    if (fs.existsSync(p)) yield { name: `fotos/dateien/${path.basename(p)}`, daten: () => require('../lib/ruhe').lesestrom(p) };
  }
}

registriere({
  app: router, express, requireAdmin: [requireAuth, requireAdmin], appName: 'Zaehlwerk', version: pkg.version,
  basis: '/admin/export-alles', zurueck: '/admin',
  lade: async () => { const v = await settings.get(KEY); return v ? JSON.parse(v) : null; },
  speichere: (d) => settings.set(KEY, JSON.stringify(d)),
  benutzer: (req) => req.user.email, hat2fa: (req) => !!req.user.totp_enabled,
  pruefe2fa: (req, code) => zf.pruefeEingabe(req.user, code),
  eintraege, audit: (req, aktion, ok) => audit.log(req.user.id, aktion, { ok }),
});
module.exports = router;
