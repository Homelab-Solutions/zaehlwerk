// Notfall: setzt das Passwort eines Kontos neu (z. B. Administrator hat es vergessen).
// Aufruf im Container:  docker exec -it <Containername> node src/werkzeuge/passwort-zuruecksetzen.js <E-Mail> "<neues Passwort>"
const knex = require('../db/knex');
const { hashPassword } = require('../lib/auth');
const [email, neu] = [String(process.argv[2] || '').trim().toLowerCase(), String(process.argv[3] || '')];
if (!email || neu.length < 8) { console.error('Aufruf: node src/werkzeuge/passwort-zuruecksetzen.js <E-Mail> "<neues Passwort, mind. 8 Zeichen>"'); process.exit(1); }
(async () => {
  const n = await knex('users').whereRaw('lower(email) = ?', [email]).update({ password_hash: await hashPassword(neu), must_change_password: true });
  console.log(n ? 'Passwort wurde neu gesetzt. Bei der naechsten Anmeldung muss es geaendert werden; andere Anmeldungen des Kontos sind beendet.' : 'Konto nicht gefunden.');
  await knex.destroy();
  process.exit(n ? 0 : 1);
})().catch((e) => { console.error(e.message); process.exit(1); });
