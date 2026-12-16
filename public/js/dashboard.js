// Übersicht: Klick auf eine Zählerzeile öffnet Verlauf und 6-Monats-Prognose
// in einem Fenster. Daten werden erst dann geladen. Reine Anzeige.
(function () {
  'use strict';
  var dialog = document.getElementById('verlauf-dialog');
  if (!dialog) return;
  var titel = document.getElementById('verlauf-titel');
  var status = document.getElementById('verlauf-status');
  var werte = document.getElementById('verlauf-werte');
  var mehr = document.getElementById('verlauf-mehr');
  var rahmen = dialog.querySelector('.verlauf-chart');
  var zahl = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3, useGrouping: false });
  var gerundet = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, useGrouping: false });
  var chart = null;
  var anfrage = 0;

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function datum(t) { return new Date(t).toLocaleDateString('de-DE'); }

  function eintrag(name, wert) {
    var box = document.createElement('div');
    var dt = document.createElement('dt');
    var dd = document.createElement('dd');
    dt.textContent = name;
    dd.textContent = wert;
    box.appendChild(dt);
    box.appendChild(dd);
    werte.appendChild(box);
  }

  // Prognosewert zu einem Zeitpunkt, linear zwischen den Wochenpunkten.
  function werteBei(punkte, t) {
    for (var i = 1; i < punkte.length; i++) {
      if (t <= punkte[i].t) {
        var a = punkte[i - 1], b = punkte[i];
        return a.wert + (b.wert - a.wert) * ((t - a.t) / (b.t - a.t || 1));
      }
    }
    return null;
  }

  function zeichne(serie, farbe) {
    var prognose = serie.prognose && serie.prognose.moeglich ? serie.prognose : null;
    var text = css('--farbe-text-schwach');
    var gitter = css('--farbe-rand');
    var daten = [{
      label: 'Zählerstand', borderColor: farbe, backgroundColor: farbe, borderWidth: 2.5, pointRadius: 3, tension: 0.2,
      data: serie.punkte.map(function (p) { return { x: p.t, y: p.wert }; })
    }];
    if (prognose) {
      daten.push({
        label: 'Prognose', borderColor: farbe, backgroundColor: farbe, borderWidth: 2, borderDash: [6, 5], pointRadius: 0,
        data: prognose.punkte.map(function (p) { return { x: p.t, y: p.wert }; })
      });
    }
    var reduziert = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    chart = new Chart(document.getElementById('verlauf-canvas'), {
      type: 'line',
      data: { datasets: daten },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reduziert ? false : { duration: 600 },
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        scales: {
          x: { type: 'linear', grid: { color: gitter }, ticks: { color: text, maxTicksLimit: 6, callback: function (v) { return new Date(v).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' }); } } },
          y: { grace: '5%', grid: { color: gitter }, ticks: { color: text, callback: function (v) { return zahl.format(v); } } }
        },
        plugins: {
          legend: { position: 'bottom', labels: { color: css('--farbe-text') } },
          tooltip: { callbacks: {
            title: function (items) { return items.length ? datum(items[0].parsed.x) : ''; },
            label: function (item) {
              var f = item.datasetIndex === 0 ? zahl : gerundet;
              return item.dataset.label + ': ' + f.format(item.parsed.y) + ' ' + serie.einheit;
            }
          } }
        }
      }
    });

    var letzter = serie.punkte[serie.punkte.length - 1];
    eintrag('Letzte Ablesung (' + datum(letzter.t) + ')', zahl.format(letzter.wert) + ' ' + serie.einheit);
    if (!prognose) {
      status.textContent = 'Keine Prognose: ' + ((serie.prognose && serie.prognose.grund) || 'nicht genug Daten.');
      return;
    }
    var jetzt = Date.now();
    var heute = jetzt - letzter.t > 43200000 ? werteBei(prognose.punkte, jetzt) : null;
    if (heute !== null) eintrag('Schätzung heute (kein Ist-Wert)', gerundet.format(heute) + ' ' + serie.einheit);
    var ende = prognose.punkte[prognose.punkte.length - 1];
    eintrag('Prognose am ' + datum(ende.t), gerundet.format(ende.wert) + ' ' + serie.einheit);
    status.textContent = prognose.grob ? 'Grobe Schätzung: noch wenig Messdaten.' : '';
  }

  async function oeffne(zeile) {
    var nummer = ++anfrage;
    var id = zeile.getAttribute('data-meter');
    var farbe = getComputedStyle(zeile).getPropertyValue('--karten-farbe').trim() || css('--farbe-akzent');
    if (farbe.indexOf('var(') === 0) farbe = css(farbe.slice(4, -1));
    if (chart) { chart.destroy(); chart = null; }
    titel.textContent = zeile.getAttribute('data-titel');
    werte.textContent = '';
    status.textContent = 'Lade Verlauf …';
    rahmen.hidden = false;
    mehr.href = '/diagramme?zaehler=' + encodeURIComponent(id);
    if (!dialog.open) dialog.showModal();
    var daten;
    try {
      var res = await fetch('/api/diagramme/daten?meterIds=' + encodeURIComponent(id), { credentials: 'same-origin' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      daten = await res.json();
    } catch (err) {
      if (nummer === anfrage) { status.textContent = 'Der Verlauf konnte nicht geladen werden.'; rahmen.hidden = true; }
      return;
    }
    if (nummer !== anfrage || !dialog.open) return;
    var richtung = zeile.getAttribute('data-richtung') || null;
    var teil = zeile.getAttribute('data-teil') || null;
    var serie = (daten.serien || []).find(function (s) {
      return !s.vorjahr && (s.richtung || null) === richtung && (s.teil || null) === teil;
    });
    if (!serie || serie.punkte.length === 0) {
      status.textContent = 'Noch keine Messwerte.';
      rahmen.hidden = true;
      return;
    }
    status.textContent = '';
    zeichne(serie, farbe);
  }

  document.querySelectorAll('.stand-zeile').forEach(function (zeile) {
    zeile.addEventListener('click', function () { oeffne(zeile); });
  });
  document.getElementById('verlauf-zu').addEventListener('click', function () { dialog.close(); });
  // Klick auf den abgedunkelten Hintergrund schließt ebenfalls.
  dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
})();
