const knex = require('../db/knex');
const cryptoLib = require('./crypto');
const settings = require('./settings');
const totp = require('./totp');

const ERZWINGEN_KEY = 'totp_erzwungen';
let cache = { wert: false, bis: 0 };

async function istErzwungen() {
  if (Date.now() < cache.bis) return cache.wert;
  cache = { wert: (await settings.get(ERZWINGEN_KEY)) === 'true', bis: Date.now() + 15000 };
  return cache.wert;
}

async function setzeErzwungen(an) {
  await settings.set(ERZWINGEN_KEY, an ? 'true' : 'false');
  cache = { wert: !!an, bis: Date.now() + 15000 };
}

// Prueft Authenticator-Code oder Wiederherstellungscode. Gibt true zurueck und merkt sich den Verbrauch.
async function pruefeEingabe(user, eingabe) {
  const text = String(eingabe || '').trim();
  const z = totp.pruefeCode(cryptoLib.decrypt(user.totp_secret_enc), text, user.totp_last_counter);
  if (z !== null) {
    await knex('users').where({ id: user.id }).update({ totp_last_counter: z });
    return true;
  }
  const rest = totp.verbrauche(JSON.parse(user.totp_recovery || '[]'), text);
  if (rest) {
    await knex('users').where({ id: user.id }).update({ totp_recovery: JSON.stringify(rest) });
    return true;
  }
  return false;
}

async function aktiviere(userId, geheimnis, zaehler = 0) {
  const { klar, hashes } = totp.neueWiederherstellungscodes();
  await knex('users').where({ id: userId }).update({
    totp_secret_enc: cryptoLib.encrypt(geheimnis), totp_enabled: true, totp_last_counter: zaehler, totp_recovery: JSON.stringify(hashes),
  });
  return klar;
}

async function neueCodes(userId) {
  const { klar, hashes } = totp.neueWiederherstellungscodes();
  await knex('users').where({ id: userId }).update({ totp_recovery: JSON.stringify(hashes) });
  return klar;
}

const restCodes = (user) => { try { return JSON.parse(user.totp_recovery || '[]').length; } catch { return 0; } };

const deaktiviere = (userId) =>
  knex('users').where({ id: userId }).update({ totp_secret_enc: null, totp_enabled: false, totp_last_counter: 0, totp_recovery: null });

module.exports = { istErzwungen, setzeErzwungen, pruefeEingabe, aktiviere, neueCodes, restCodes, deaktiviere, totp };
