const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const knex = require('../db/knex');

const HASH_ROUNDS = 12;

function hashPassword(plain) {
  return bcrypt.hash(plain, HASH_ROUNDS);
}

// Fester Vergleichs-Hash: Bei unbekannter E-Mail wird trotzdem verglichen, damit die
// Antwortzeit nicht verraet, ob ein Konto existiert.
const DUMMY_HASH = bcrypt.hashSync('zaehlwerk-dummy-passwort', HASH_ROUNDS);

function verifyPassword(plain, hash) {
  return bcrypt.compare(String(plain || ''), hash || DUMMY_HASH);
}

// Kurzer Fingerabdruck des Passwort-Hashes. Er steht in der Sitzung; aendert sich das
// Passwort (selbst, durch den Administrator oder das Notfall-Werkzeug), werden alle
// anderen Sitzungen dieses Kontos ungueltig.
function passwortStand(user) {
  return crypto.createHash('sha256').update(String(user.password_hash || '')).digest('hex').slice(0, 16);
}

async function loadUserForSession(req, res, next) {
  req.user = null;
  if (req.session && req.session.userId) {
    const user = await knex('users').where({ id: req.session.userId }).first();
    const standOk = !req.session.pwStand || req.session.pwStand === passwortStand(user || {});
    if (user && user.active && standOk) {
      if (!req.session.pwStand) req.session.pwStand = passwortStand(user);
      req.user = user;
    } else {
      req.session.destroy(() => {});
    }
  }
  res.locals.user = req.user;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'nicht angemeldet' });
    return res.redirect('/login');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'keine Berechtigung' });
    return res.status(403).render('fehler', { titel: 'Keine Berechtigung', nachricht: 'Diese Seite ist nur fuer Administratoren.' });
  }
  next();
}

module.exports = { hashPassword, verifyPassword, passwortStand, loadUserForSession, requireAuth, requireAdmin, HASH_ROUNDS };
