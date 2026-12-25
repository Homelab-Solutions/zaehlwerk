const path = require('path');
const fs = require('fs');
const config = require('../config');

function buildKnexConfig() {
  if (config.DB_DRIVER === 'mariadb') {
    const m = config.mariadb;
    return {
      client: 'mysql2',
      connection: {
        host: m.host,
        port: m.port,
        user: m.user,
        password: m.password,
        database: m.database,
        timezone: 'Z',
        decimalNumbers: true,
        // Reine Datumsspalten (Eich-, Einbau-, Ausbaudatum) als 'JJJJ-MM-TT'
        // liefern wie SQLite - als Date-Objekt brachen Formular und Anzeige.
        dateStrings: ['DATE'],
      },
      pool: { min: 0, max: 10 },
      migrations: { directory: path.join(__dirname, 'migrations') },
    };
  }
  fs.mkdirSync(config.DATA_DIR, { recursive: true });
  return {
    client: 'better-sqlite3',
    connection: { filename: config.SQLITE_FILE },
    useNullAsDefault: true,
    pool: {
      afterCreate: (conn, done) => {
        conn.pragma('journal_mode = WAL');
        conn.pragma('foreign_keys = ON');
        done();
      },
    },
    migrations: { directory: path.join(__dirname, 'migrations') },
  };
}

const ruhe = require('../lib/ruhe');
const knex = require('knex')({ ...buildKnexConfig(), postProcessResponse: (ergebnis) => ruhe.entschluesseleWerte(ergebnis) });
ruhe.installiere(knex);

// Zeitwert fuer DATETIME-Spalten bindbar machen: mysql2/MariaDB lehnt ISO-Strings
// mit "T"/"Z" ab (Incorrect datetime value), nimmt aber ein Date-Objekt (timezone 'Z').
// better-sqlite3 kann kein Date binden, dort bleibt es ein ISO-String.
knex.zeit = (wert) => {
  if (wert === null || wert === undefined || wert === '') return wert;
  const d = wert instanceof Date ? wert : new Date(wert);
  if (Number.isNaN(d.getTime())) throw new Error(`Ungültiger Zeitwert: ${wert}`);
  return config.DB_DRIVER === 'mariadb' ? d : d.toISOString();
};

module.exports = knex;
