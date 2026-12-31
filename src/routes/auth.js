const express = require('express');
const knex = require('../db/knex');
const { verifyPassword, passwortStand } = require('../lib/auth');
const audit = require('../lib/audit');
const zf = require('../lib/zweiFaktor');

const settings = require('../lib/settings');
const { hashPassword } = require('../lib/auth');

const router = express.Router();
const PENDING_TAGE = 14;
const MAX_PENDING = 50;
const regVersuche = new Map();
const registrierungAn = async () => (await settings.get('registrierung_aktiv')) === 'true';


// Solange der Erstzugang admin/admin gilt, zeigt die Anmeldeseite einen Hinweis.
const standardzugang = async () => (await settings.get('standardzugang_aktiv')) === 'true';
const loginSeite = async (res, status, fehler) => res.status(status).render('login', {
  titel: 'Anmelden', fehler, registrierung: await registrierungAn(), standardzugang: await standardzugang(),
});

router.get('/login', async (req, res) => {
  if (req.user) return res.redirect('/');
  await loginSeite(res, 200, null);
});

router.get('/registrieren', async (req, res) => {
  if (req.user || !(await registrierungAn())) return res.redirect('/login');
  res.render('registrieren', { titel: 'Konto beantragen', fehler: null, erfolg: null, t: Date.now() });
});

// Antrag: Konto bleibt inaktiv ("pending"), bis der Administrator es freigibt. Antworten sind neutral.
router.post('/registrieren', async (req, res) => {
  const zeige = (status, fehler, erfolg) => res.status(status).render('registrieren', { titel: 'Konto beantragen', fehler, erfolg, t: Date.now() });
  if (!(await registrierungAn())) return res.redirect('/login');
  const jetzt = Date.now();
  const liste = (regVersuche.get(req.ip) || []).filter((x) => jetzt - x < 3600e3);
  if (liste.length >= 5) return zeige(429, 'Zu viele Anträge. Bitte später erneut versuchen.', null);
  liste.push(jetzt); regVersuche.set(req.ip, liste); if (regVersuche.size > 5000) regVersuche.clear();
  const OK = 'Antrag gesendet. Der Administrator muss dein Konto freigeben.';
  if (req.body.website) return zeige(202, null, OK); // verstecktes Feld ausgefüllt: Bot, neutral antworten
  const dauer = jetzt - Number(req.body.t);
  if (!(dauer >= 3000 && dauer < 6 * 3600e3)) return zeige(400, 'Bitte das Formular in Ruhe ausfüllen und erneut senden.', null);
  const email = String(req.body.email || '').trim().toLowerCase();
  const passwort = String(req.body.passwort || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 190) return zeige(400, 'Bitte eine gültige E-Mail-Adresse angeben.', null);
  if (passwort.length < 8 || passwort.length > 200) return zeige(400, 'Das Passwort muss 8 bis 200 Zeichen lang sein.', null);
  await knex('users').where({ pending: true }).where('created_at', '<', new Date(jetzt - PENDING_TAGE * 864e5)).del();
  const [{ n }] = await knex('users').where({ pending: true }).count('id as n');
  if (Number(n) >= MAX_PENDING) return zeige(503, 'Zurzeit sind keine neuen Anträge möglich. Bitte später erneut versuchen.', null);
  // Gesamtgrenze je Stunde (vom Administrator einstellbar)
  const roh = await settings.get('registrierung_max');
  req.app.locals.registrierungMax = roh ? Number(roh) : 10;
  const reg = req.app.locals.schutz.registrierung(req.schutzQuelle);
  if (!reg.ok) return zeige(reg.status, reg.meldung, null);
  if (!(await knex('users').whereRaw('lower(email) = ?', [email]).first())) {
    await knex('users').insert({ email, password_hash: await hashPassword(passwort), role: 'user', active: false, pending: true });
    await audit.log(null, 'registrierung_beantragt', { email });
  }
  zeige(202, null, OK); // gleiche Antwort, ob die Adresse schon existiert oder nicht
});

router.get('/passwort-vergessen', (req, res) => res.render('passwort_vergessen', { titel: 'Passwort vergessen' }));

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const passwort = String(req.body.passwort || '');
  const user = email && email.length <= 190 ? await knex('users').whereRaw('lower(email) = ?', [email]).first() : null;

  // Immer genau ein Vergleich (auch ohne Konto), damit die Antwortzeit nichts verraet
  const passwortOk = passwort.length <= 200 && (await verifyPassword(passwort, user ? user.password_hash : null));
  if (user && user.pending && passwortOk) {
    return loginSeite(res, 403, 'Dein Konto wartet noch auf die Freigabe durch den Administrator.');
  }
  const ok = Boolean(user && user.active && passwortOk);
  if (!ok) {
    req.app.locals.schutz.vermerke(req.schutzQuelle, 'abgewiesen');
    await audit.log(user ? user.id : null, 'login_fehlgeschlagen', { email: email.slice(0, 190) });
    return loginSeite(res, 401, 'E-Mail oder Passwort ist falsch, oder das Konto ist deaktiviert.');
  }

  const weiter = user.totp_enabled
    ? { pending2fa: { userId: user.id, bis: Date.now() + 5 * 60 * 1000, versuche: 0 } }
    : { userId: user.id, pwStand: passwortStand(user) };
  req.session.regenerate((err) => {
    if (err) return loginSeite(res, 500, 'Anmeldung fehlgeschlagen, bitte erneut versuchen.');
    Object.assign(req.session, weiter);
    if (user.totp_enabled) return res.redirect('/login/2fa');
    audit.log(user.id, 'login', null);
    res.redirect('/');
  });
});

router.get('/login/2fa', (req, res) => {
  const p = req.session.pending2fa;
  if (!p || p.bis < Date.now()) return res.redirect('/login');
  res.render('login_2fa', { titel: 'Zweiter Faktor', fehler: null });
});

router.post('/login/2fa', async (req, res) => {
  const p = req.session.pending2fa;
  if (!p || p.bis < Date.now() || p.versuche >= 5) {
    return req.session.regenerate(() => res.redirect('/login'));
  }
  const user = await knex('users').where({ id: p.userId }).first();
  if (!user || !user.active || !user.totp_enabled || !(await zf.pruefeEingabe(user, req.body.code))) {
    p.versuche += 1;
    req.app.locals.schutz.vermerke(req.schutzQuelle, 'abgewiesen');
    await audit.log(p.userId, 'login_2fa_fehlgeschlagen', null);
    return res.status(401).render('login_2fa', { titel: 'Zweiter Faktor', fehler: 'Der Code stimmt nicht.' });
  }
  req.session.regenerate((err) => {
    if (err) return res.status(500).redirect('/login');
    req.session.userId = user.id;
    req.session.pwStand = passwortStand(user);
    audit.log(user.id, 'login', { zweiter_faktor: true });
    res.redirect('/');
  });
});

router.post('/logout', (req, res) => {
  const userId = req.user ? req.user.id : null;
  req.session.destroy(() => {
    audit.log(userId, 'logout', null);
    res.redirect('/login');
  });
});

module.exports = router;
