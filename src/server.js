const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const session = require('express-session');
const rateLimit = require('express-rate-limit');
const KnexSessionStore = require('connect-session-knex')(session);

const config = require('./config');
const secrets = require('./lib/secrets');
const cryptoLib = require('./lib/crypto');
const knex = require('./db/knex');
const seed = require('./db/seed');
const { hashPassword } = require('./lib/auth');
const auth = require('./lib/auth');
const scheduler = require('./lib/scheduler');
const importTempStore = require('./lib/importTempStore');
const { erzeugeSchutz, haerteServer } = require('./lib/schutz.cjs');

for (const dir of [config.DATA_DIR, config.UPLOADS_DIR, config.TMP_UPLOADS_DIR, config.TEMPLATES_DIR, config.EXPORTS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const secretValues = secrets.ensureSecrets();
cryptoLib.init(secretValues.encryptionKey);

// Erster Start ohne Konten: Erstzugang admin/admin mit Pflicht zum Passwortwechsel
// (Standard). Mit ADMIN_INITIAL_PASSWORD wird stattdessen dieses Passwort gesetzt.
async function bootstrapAdmin() {
  const anzahl = await knex('users').count('id as n').first();
  if (Number(anzahl.n) > 0) return;

  const eigenes = Boolean(config.adminBootstrap.password);
  const email = eigenes ? config.adminBootstrap.email : 'admin';
  const hash = await hashPassword(eigenes ? config.adminBootstrap.password : 'admin');
  await knex('users').insert({ email, password_hash: hash, role: 'admin', active: true, must_change_password: !eigenes });

  if (!eigenes) {
    await require('./lib/settings').set('standardzugang_aktiv', 'true');
    console.log('Erstzugang angelegt: Benutzer "admin", Passwort "admin". Nach der Anmeldung muss ein eigenes Passwort gesetzt werden.');
  } else {
    console.log('Erstes Admin-Konto aus ADMIN_INITIAL_PASSWORD angelegt (' + config.adminBootstrap.email + ').');
  }
}

async function main() {
  await knex.migrate.latest();
  await require('./lib/ruhe').verschluesseleBestand(knex);
  await seed.runSeeds(knex);
  await bootstrapAdmin();

  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  // Nur hinter einem Reverse Proxy vertrauen (sonst liesse sich die Adresse fuer die
  // Ratenbegrenzung per X-Forwarded-For faelschen). TRUST_PROXY=1 bzw. Anzahl der Proxys.
  // Mit SESSION_COOKIE_SECURE=true wird ein Proxy angenommen (HTTPS endet dort).
  const trustProxy = String(process.env.TRUST_PROXY || '').trim();
  if (/^\d+$/.test(trustProxy)) app.set('trust proxy', Number(trustProxy));
  else if (trustProxy === 'true') app.set('trust proxy', 1);
  else if (trustProxy === '' && process.env.SESSION_COOKIE_SECURE === 'true') app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Schutz gegen Suchlaeufe, Rateversuche, Massen-Registrierung (interne Adressen nie gesperrt)
  const settings = require('./lib/settings');
  app.locals.registrierungMax = 10;
  const schutz = erzeugeSchutz({
    hinterProxy: process.env.HINTER_PROXY !== '0',
    maxJeMinute: 1200,
    registrierungenJeStunde: () => app.locals.registrierungMax,
    eigeneWege: ['/vendor/chartjs/'],
    entsperrDatei: path.join(config.DATA_DIR, 'entsperren.txt'),
    melde: async (eintraege) => {
      const text = eintraege.map((e) => `${e.adresse}: ${e.grund}${e.bis ? ` (gesperrt bis ${e.bis})` : ''}`).join('\n');
      console.log('[schutz]\n' + text);
      const admins = await knex('users').where({ role: 'admin', active: true }).select('email');
      for (const { email } of admins) {
        if (String(email).includes('@')) await require('./lib/mailer').sendMail({ to: email, subject: `[${config.PRODUCT_NAME}] Schutzmeldung`, text });
      }
    },
  });
  app.locals.schutz = schutz;
  app.use(schutz.middleware);
  // In allen Views verfuegbar: Anzeige von Messwerten (nachgestellte Null-
  // Dezimalstellen weglassen, Schaetzungen ganzzahlig) - Auftrag "Zahlen- und
  // Datumsformate".
  app.locals.formatWert = require('./lib/zahlenFormat').formatWert;
  app.locals.formatZahl = require('./lib/zahlenFormat').formatZahl;
  app.locals.productName = config.PRODUCT_NAME;
  app.locals.kontoPasswort = true; // Link "Passwort" in der Kopfzeile (Seite gibt es seit 1.4.0)

  // Content-Security-Policy: Skripte nur von der eigenen Adresse (keine Inline-Skripte);
  // Inline-Stilattribute bleiben erlaubt. QR-Code und Fotovorschau als data:/blob:-Bild.
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'"],
        'font-src': ["'self'"],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'self'"],
      },
    },
    // Ohne HTTPS wuerde HSTS/upgrade den Testbetrieb per HTTP stoeren
    strictTransportSecurity: process.env.SESSION_COOKIE_SECURE === 'true',
  }));
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb', parameterLimit: 2000 }));

  app.use(session({
    store: new KnexSessionStore({ knex, createtable: true, tablename: 'sessions' }),
    secret: secretValues.sessionSecret,
    resave: false,
    saveUninitialized: false,
    name: 'zsid',
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      // 'secure' faellt bewusst weg, da die App im AppFactory-Testbetrieb per HTTP
      // laeuft; hinter HTTPS-Reverse-Proxy sollte dies ueber SESSION_COOKIE_SECURE
      // aktiviert werden (siehe README, Betrieb hinter Reverse Proxy).
      secure: process.env.SESSION_COOKIE_SECURE === 'true',
      // Login-Sitzung auf maximal 30 Tage begrenzt (Auftrag Abschnitt 7). Da
      // "rolling" nicht aktiviert ist, legt express-session das Ablaufdatum beim
      // Erzeugen der Session fest und verlaengert es nicht bei spaeteren Requests.
      maxAge: 1000 * 60 * 60 * 24 * 30,
    },
  }));

  // Schutz gegen fremde Seiten (CSRF): Schreibende Anfragen muessen von dieser Adresse
  // kommen. Geprueft werden Origin bzw. Referer; die Lese-API (/api/v1) nutzt Schluessel statt Cookies.
  app.use(require('./lib/herkunft').pruefeHerkunft);

  app.use(auth.loadUserForSession);
  app.use((req, res, next) => { res.locals.pfad = req.path; next(); });
  app.use('/vendor/chartjs', express.static(path.join(__dirname, '..', 'node_modules', 'chart.js', 'dist'), { maxAge: '7d' }));
  app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));

  // Zaehlt nur fehlgeschlagene Anmeldeversuche (POST), nicht das Aufrufen der Seite
  const loginLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false,
    skip: (req) => req.method === 'GET', skipSuccessfulRequests: true,
  });
  app.use('/login', loginLimiter);

  // Verlangt der Administrator 2FA, bleibt bis zur Einrichtung nur die Einrichtungsseite erreichbar
  app.use(async (req, res, next) => {
    if (!req.user || req.path.startsWith('/static') || req.path === '/logout') return next();
    // Pflichtwechsel des Passworts (Erstzugang admin/admin, vom Administrator gesetzt)
    if (req.user.must_change_password) return req.path === '/konto/passwort' ? next() : res.redirect('/konto/passwort');
    if (req.user.totp_enabled || req.path.startsWith('/konto/2fa')) return next();
    if (await require('./lib/zweiFaktor').istErzwungen()) return res.redirect('/konto/2fa');
    next();
  });
  app.use('/', require('./routes/auth'));
  app.use('/', require('./routes/konto'));
  app.use('/', require('./routes/dashboard'));
  app.use('/', require('./routes/readings'));
  app.use('/', require('./routes/fotos'));
  app.use('/', require('./routes/meters'));
  app.use('/', require('./routes/charts'));
  app.use('/', require('./routes/importExport'));
  app.use('/', require('./routes/rechtliches'));
  app.use('/', require('./routes/exportStandard'));
  app.use('/admin', require('./routes/admin'));
  app.use('/api/v1', require('./routes/apiLese'));

  app.use((req, res) => {
    res.status(404).render('fehler', { titel: 'Seite nicht gefunden', nachricht: 'Diese Seite gibt es nicht.' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('Unerwarteter Fehler:', err);
    res.status(500).render('fehler', { titel: 'Fehler', nachricht: 'Es ist ein unerwarteter Fehler aufgetreten.' });
  });

  const server = app.listen(config.PORT, '0.0.0.0', () => {
    console.log(`Zaehlwerk laeuft auf 0.0.0.0:${config.PORT} (DB_DRIVER=${config.DB_DRIVER})`);
  });
  haerteServer(server, { requestMs: 2 * 3600e3 }); // grosszuegig wegen Vollbackup-Uploads bis 500 MB

  scheduler.start();
  setInterval(importTempStore.aufraeumen, 30 * 60 * 1000);
}

main().catch((err) => {
  console.error('Start fehlgeschlagen:', err);
  process.exit(1);
});
