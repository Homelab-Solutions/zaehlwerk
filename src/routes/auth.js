const express = require('express');
const knex = require('../db/knex');
const { verifyPassword } = require('../lib/auth');
const audit = require('../lib/audit');
const zf = require('../lib/zweiFaktor');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('login', { titel: 'Anmelden', fehler: null });
});

router.get('/passwort-vergessen', (req, res) => res.render('passwort_vergessen', { titel: 'Passwort vergessen' }));

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const passwort = String(req.body.passwort || '');
  const user = await knex('users').whereRaw('lower(email) = ?', [email]).first();

  const ok = user && user.active && (await verifyPassword(passwort, user.password_hash));
  if (!ok) {
    await audit.log(user ? user.id : null, 'login_fehlgeschlagen', { email });
    return res.status(401).render('login', { titel: 'Anmelden', fehler: 'E-Mail oder Passwort ist falsch, oder das Konto ist deaktiviert.' });
  }

  const weiter = user.totp_enabled ? { pending2fa: { userId: user.id, bis: Date.now() + 5 * 60 * 1000, versuche: 0 } } : { userId: user.id };
  req.session.regenerate((err) => {
    if (err) return res.status(500).render('login', { titel: 'Anmelden', fehler: 'Anmeldung fehlgeschlagen, bitte erneut versuchen.' });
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
    await audit.log(p.userId, 'login_2fa_fehlgeschlagen', null);
    return res.status(401).render('login_2fa', { titel: 'Zweiter Faktor', fehler: 'Der Code stimmt nicht.' });
  }
  req.session.regenerate((err) => {
    if (err) return res.status(500).redirect('/login');
    req.session.userId = user.id;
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
