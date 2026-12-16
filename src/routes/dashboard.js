const express = require('express');
const knex = require('../db/knex');
const { requireAuth, requireAdmin } = require('../lib/auth');
const audit = require('../lib/audit');
const { latestPerMeter } = require('../lib/consumption');
const { effektivEichdatenAnzeigen, zaehlerAnzeigeName } = require('../lib/meterTypen');

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  let stand = await latestPerMeter();

  // Nach Zaehlergruppe buendeln (z. B. Haupthaus, Mietwohnung).
  const gruppen = [];
  for (const s of stand) {
    const name = s.meter.group_name || 'Ohne Gruppe';
    let gruppe = gruppen.find((g) => g.name === name);
    if (!gruppe) { gruppe = { name, zeilen: [] }; gruppen.push(gruppe); }
    s.bezeichnung = zaehlerAnzeigeName({ ...s.meter, group_name: null }, s.meter.type_label_name);
    gruppe.zeilen.push(s);
  }
  gruppen.sort((a, b) => a.name.localeCompare(b.name, 'de'));

  const heute = new Date();
  const in90Tagen = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  const eichfristen = await knex('meters')
    .join('meter_types', 'meters.meter_type_id', 'meter_types.id')
    .leftJoin('meter_groups', 'meters.group_id', 'meter_groups.id')
    .select('meters.*', 'meter_types.label as type_label_name', 'meter_types.eichdaten_anzeigen_standard', 'meter_groups.name as group_name')
    .where('meters.active', true)
    .whereNotNull('meters.eich_frist')
    .orderBy('meters.eich_frist');

  const faellige = eichfristen
    .filter((m) => effektivEichdatenAnzeigen(m))
    .map((m) => {
      const iso = String(m.eich_frist).slice(0, 10);
      return {
        meter: m,
        anzeigeName: zaehlerAnzeigeName(m, m.type_label_name),
        datum: iso.split('-').reverse().join('.'),
        abgelaufen: new Date(m.eich_frist) < heute,
        baldFaellig: new Date(m.eich_frist) >= heute && new Date(m.eich_frist) <= in90Tagen,
        ausgeblendet: m.eichfrist_ausgeblendet === iso,
      };
    })
    .filter((e) => e.abgelaufen || e.baldFaellig);

  res.render('dashboard', {
    titel: 'Übersicht',
    gruppen,
    eichfristenListe: faellige.filter((e) => !e.ausgeblendet),
    eichfristenAusgeblendet: faellige.filter((e) => e.ausgeblendet),
  });
});

async function setzeAusblendung(req, res, ausblenden) {
  const meter = await knex('meters').where({ id: Number(req.params.id) || 0 }).first();
  if (meter && meter.eich_frist) {
    await knex('meters').where({ id: meter.id })
      .update({ eichfrist_ausgeblendet: ausblenden ? String(meter.eich_frist).slice(0, 10) : null });
    await audit.log(req.session.userId, ausblenden ? 'eichfrist_ausgeblendet' : 'eichfrist_eingeblendet', { zaehler: meter.number });
  }
  res.redirect('/');
}

router.post('/eichfristen/:id/ausblenden', requireAdmin, (req, res, next) => setzeAusblendung(req, res, true).catch(next));
router.post('/eichfristen/:id/einblenden', requireAdmin, (req, res, next) => setzeAusblendung(req, res, false).catch(next));

module.exports = router;
