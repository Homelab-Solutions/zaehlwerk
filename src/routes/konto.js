const express = require('express');
const QRCode = require('qrcode');
const knex = require('../db/knex');
const audit = require('../lib/audit');
const { requireAuth, verifyPassword } = require('../lib/auth');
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
  res.render('konto_2fa', { titel: 'Zwei-Faktor-Anmeldung', erzwungen, setup, codes: null, fehler: null, erfolg: null, ...extra });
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

module.exports = router;
