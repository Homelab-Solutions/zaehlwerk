const express = require('express');
const knex = require('../db/knex');
const { requireAuth } = require('../lib/auth');
const { timelineForMeters } = require('../lib/consumption');
const { forecastForType, prognoseVerlaufFuerZaehler } = require('../lib/forecast');
const { zaehlerAnzeigeName } = require('../lib/meterTypen');

const router = express.Router();

const PROGNOSE_MONATE = 6;

function idListe(wert) {
  return String(wert || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

// Ein reines Datum (JJJJ-MM-TT) gilt als ganzer Tag: "von" ab 00:00:00, "bis"
// bis 23:59:59.999 - sonst wuerden Messwerte am gewaehlten Endtag fehlen.
function zeitgrenze(text, ende) {
  if (!text) return null;
  const s = String(text);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? new Date(`${s}T${ende ? '23:59:59.999' : '00:00:00.000'}`)
    : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

router.get('/diagramme', requireAuth, async (req, res) => {
  const meterTypes = await knex('meter_types').where({ active: true }).orderBy('sort_order');
  res.render('diagramme', { titel: 'Diagramme', meterTypes });
});

// Alle einzeln auswaehlbaren Zaehler (auch inaktive/ausgebaute, auch Zaehler
// inaktiver Zaehlerarten), gruppiert nach Zaehlerart vom Frontend.
router.get('/api/diagramme/zaehler', requireAuth, async (req, res) => {
  const zeilen = await knex('meters')
    .join('meter_types', 'meters.meter_type_id', 'meter_types.id')
    .leftJoin('meter_groups', 'meters.group_id', 'meter_groups.id')
    .select(
      'meters.id', 'meters.number', 'meters.active', 'meters.anzeige_bezeichnung', 'meters.einbau_datum',
      'meter_types.id as typId', 'meter_types.label as typLabel', 'meter_types.unit as einheit',
      'meter_types.sort_order as typSort', 'meter_groups.name as group_name'
    )
    .orderBy(['meter_types.sort_order', 'meters.number']);
  const messwerte = await knex('readings').select('meter_id').count({ n: '*' }).groupBy('meter_id');
  const anzahl = new Map(messwerte.map((m) => [m.meter_id, Number(m.n)]));
  res.json({
    zaehler: zeilen.map((z) => ({
      id: z.id,
      nummer: z.number,
      aktiv: Boolean(z.active),
      name: zaehlerAnzeigeName(z, z.typLabel),
      typId: z.typId,
      typLabel: z.typLabel,
      einheit: z.einheit,
      messwerte: anzahl.get(z.id) || 0,
    })),
  });
});

// Liefert fuer einzelne Zaehler (meterIds) - oder, abwaertskompatibel, fuer alle
// Zaehler der angegebenen Zaehlerarten (meterTypeIds) - je Teilwert eine Serie
// mit Messpunkten, optional Vorjahreszeitraum und der 6-Monats-Prognose.
// Vergleichseinheiten werden im Frontend ueber zwei Achsen getrennt.
router.get('/api/diagramme/daten', requireAuth, async (req, res) => {
  let meterIds = idListe(req.query.meterIds);
  const typIds = idListe(req.query.meterTypeIds);
  if (typIds.length > 0) {
    const ausTypen = await knex('meters').whereIn('meter_type_id', typIds).pluck('id');
    meterIds = [...new Set([...meterIds, ...ausTypen])];
  }
  if (meterIds.length === 0) return res.json({ serien: [] });

  const von = zeitgrenze(req.query.von, false);
  const bis = zeitgrenze(req.query.bis, true);
  const vorjahr = req.query.vorjahr === '1';
  const mitPrognose = req.query.prognose !== '0';

  const typen = new Map((await knex('meter_types')).map((t) => [t.id, t]));
  const gruppen = new Map((await knex('meter_groups')).map((g) => [g.id, g.name]));
  const meterZeilen = await knex('meters').whereIn('id', meterIds);
  const meterInfo = new Map(meterZeilen.map((m) => [m.id, m]));

  function beschreibe(reihe, istVorjahr) {
    const m = meterInfo.get(reihe.meter.id) || reihe.meter;
    const typ = typen.get(m.meter_type_id);
    const anzeige = zaehlerAnzeigeName({ ...m, group_name: gruppen.get(m.group_id) }, typ.label);
    let teilLabel = '';
    if (reihe.richtung) teilLabel = reihe.richtung === 'verbrauch' ? 'Verbrauch' : 'Einspeisung';
    if (reihe.teil) teilLabel = reihe.teil === 'kwh' ? 'kWh' : 'm³';
    return {
      meterId: m.id,
      zaehlerNummer: m.number,
      aktiv: Boolean(m.active),
      zaehlerName: anzeige,
      typLabel: typ.label,
      einheit: reihe.teil === 'm3' ? 'm³' : reihe.teil === 'kwh' ? 'kWh' : typ.unit,
      richtung: reihe.richtung,
      teil: reihe.teil,
      teilLabel,
      vorjahr: istVorjahr,
      punkte: reihe.punkte.map((p) => ({
        t: new Date(p.reading.reading_at).getTime(),
        wert: Number(p.reading.value),
        verbrauch: p.verbrauch,
        vorT: p.vorher ? new Date(p.vorher.reading_at).getTime() : null,
        geschaetzt: p.geschaetzt,
        anomalie: p.anomalie,
      })),
      prognose: null,
    };
  }

  const reihen = await timelineForMeters(meterIds, von, bis);
  const serien = [];
  for (const reihe of reihen) {
    const serie = beschreibe(reihe, false);
    if (mitPrognose) {
      // Die Prognose gilt immer ab dem letzten Messwert des Zaehlers, unabhaengig
      // vom gewaehlten Anzeigezeitraum.
      serie.prognose = await prognoseVerlaufFuerZaehler(reihe.meter.id, {
        feld: reihe.richtung ? 'strom_richtung' : reihe.teil ? 'waerme_teil' : null,
        wert: reihe.richtung || reihe.teil || null,
        monate: PROGNOSE_MONATE,
      });
    }
    serien.push(serie);
  }

  if (vorjahr && von && bis) {
    const vonV = new Date(von); vonV.setFullYear(vonV.getFullYear() - 1);
    const bisV = new Date(bis); bisV.setFullYear(bisV.getFullYear() - 1);
    const reihenV = await timelineForMeters(meterIds, vonV, bisV);
    reihenV.forEach((r) => serien.push(beschreibe(r, true)));
  }
  res.json({ serien, prognoseMonate: PROGNOSE_MONATE });
});

router.get('/api/diagramme/prognose', requireAuth, async (req, res) => {
  const meterTypeId = Number(req.query.meterTypeId);
  const tage = Number(req.query.tage || 90);
  if (!meterTypeId) return res.status(400).json({ error: 'meterTypeId fehlt' });
  const prognose = await forecastForType(meterTypeId, { tageVoraus: tage });
  res.json(prognose);
});

module.exports = router;
