const express = require('express');
const QRCode = require('qrcode');
const knex = require('../db/knex');
const audit = require('../lib/audit');
const { requireAuth, verifyPassword, hashPassword, passwortStand } = require('../lib/auth');
const settings = require('../lib/settings');
const zf = require('../lib/zweiFaktor');
const config = require('../config');

const router = express.Router();
router.use(requireAuth);

async function seite(req, res, extra = {}) {
  const erzwungen = await zf.istErzwungen();
  let setup = null;
  if (!req.user.totp_enabled && req.session.totpSetup) {
    const uri = zf.totp.otpauthUri(req.session.totpSetup, req.user.email, config.PRODUCT_NAME || 'Zaehlwerk');
    setup = { geheimnis: req.session.totpSetup, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
  }
  const rest = req.user.totp_enabled ? zf.restCodes(await knex('users').where({ id: req.user.id }).first()) : 0;
  res.render('konto_2fa', { titel: 'Zwei-Faktor-Anmeldung', erzwungen, setup, codes: null, rest, fehler: null, erfolg: null, ...extra });
}

router.get('/konto/2fa', (req, res) => seite(req, res));

router.post('/konto/2fa/start', async (req, res) => {
  if (req.user.totp_enabled) return res.redirect('/konto/2fa');
  req.session.totpSetup = zf.totp.neuesGeheimnis();
  res.redirect('/konto/2fa');
});

router.post('/konto/2fa/aktivieren', async (req, res) => {
  const geheimnis = req.session.totpSetup;
  if (!geheimnis || req.user.totp_enabled) return res.redirect('/konto/2fa');
  const zaehler = zf.totp.pruefeCode(geheimnis, req.body.code);
  if (zaehler === null) return seite(req, res, { fehler: 'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.' });
  const codes = await zf.aktiviere(req.user.id, geheimnis, zaehler);
  delete req.session.totpSetup;
  await audit.log(req.user.id, '2fa_aktiviert', null);
  req.user.totp_enabled = true;
  await seite(req, res, { codes, erfolg: '2FA ist aktiv.' });
});

router.post('/konto/2fa/deaktivieren', async (req, res) => {
  if (!req.user.totp_enabled) return res.redirect('/konto/2fa');
  if (await zf.istErzwungen()) return seite(req, res, { fehler: 'Der Administrator verlangt 2FA. Sie kann nicht ausgeschaltet werden.' });
  const frisch = await knex('users').where({ id: req.user.id }).first();
  const ok = (await verifyPassword(String(req.body.passwort || ''), frisch.password_hash)) && (await zf.pruefeEingabe(frisch, req.body.code));
  if (!ok) return seite(req, res, { fehler: 'Passwort oder Code stimmt nicht.' });
  await zf.deaktiviere(req.user.id);
  await audit.log(req.user.id, '2fa_deaktiviert', null);
  req.user.totp_enabled = false;
  await seite(req, res, { erfolg: '2FA wurde ausgeschaltet.' });
});

// Neue Wiederherstellungscodes (alte werden ungueltig); verlangt Passwort und aktuellen Code
router.post('/konto/2fa/neue-codes', async (req, res) => {
  if (!req.user.totp_enabled) return res.redirect('/konto/2fa');
  const frisch = await knex('users').where({ id: req.user.id }).first();
  const ok = (await verifyPassword(String(req.body.passwort || ''), frisch.password_hash)) && (await zf.pruefeEingabe(frisch, req.body.code));
  if (!ok) return seite(req, res, { fehler: 'Passwort oder Code stimmt nicht.' });
  const codes = await zf.neueCodes(req.user.id);
  await audit.log(req.user.id, '2fa_codes_erneuert', null);
  await seite(req, res, { codes, erfolg: 'Neue Wiederherstellungscodes erzeugt. Die alten gelten nicht mehr.' });
});

// Eigenes Passwort aendern (auch Pflichtwechsel nach Erstzugang oder Zuruecksetzen)
function passwortSeite(req, res, status, fehler, erfolg) {
  res.status(status).render('konto_passwort', { titel: 'Passwort ändern', pflicht: Boolean(req.user.must_change_password), fehler, erfolg });
}

router.get('/konto/passwort', (req, res) => passwortSeite(req, res, 200, null, null));

router.post('/konto/passwort', async (req, res) => {
  const alt = String(req.body.altes_passwort || '');
  const neu = String(req.body.neues_passwort || '');
  const wdh = String(req.body.neues_passwort_wdh || '');
  const frisch = await knex('users').where({ id: req.user.id }).first();
  if (!(await verifyPassword(alt, frisch.password_hash))) return passwortSeite(req, res, 400, 'Das bisherige Passwort stimmt nicht.', null);
  if (neu.length < 8 || neu.length > 200) return passwortSeite(req, res, 400, 'Das neue Passwort muss 8 bis 200 Zeichen lang sein.', null);
  if (neu !== wdh) return passwortSeite(req, res, 400, 'Die beiden neuen Passwörter stimmen nicht überein.', null);
  if (neu === alt) return passwortSeite(req, res, 400, 'Das neue Passwort muss sich vom bisherigen unterscheiden.', null);
  const hash = await hashPassword(neu);
  await knex('users').where({ id: req.user.id }).update({ password_hash: hash, must_change_password: false, updated_at: knex.fn.now() });
  if ((await settings.get('standardzugang_aktiv')) === 'true' && frisch.email === 'admin') await settings.set('standardzugang_aktiv', 'false');
  req.session.pwStand = passwortStand({ password_hash: hash }); // diese Sitzung bleibt, alle anderen enden
  await audit.log(req.user.id, 'passwort_geaendert', null);
  req.user.must_change_password = false;
  passwortSeite(req, res, 200, null, 'Das Passwort wurde geändert. Andere Anmeldungen dieses Kontos wurden beendet.');
});

module.exports = router;
