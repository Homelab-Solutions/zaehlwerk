(function () {
  'use strict';

  var auswahlBox = document.getElementById('zaehler-auswahl');
  var vonFeld = document.getElementById('von');
  var bisFeld = document.getElementById('bis');
  var vorjahrBox = document.getElementById('vorjahr');
  var prognoseBox = document.getElementById('prognose-an');
  var leerBox = document.getElementById('chart-leer');
  var hinweisBox = document.getElementById('chart-hinweise');
  var kachelBox = document.getElementById('prognose-kacheln');
  var verbrauchTabelle = document.getElementById('verbrauch-tabelle');

  var zaehlerListe = [];
  var gewaehlt = new Set();
  var chart = null;
  var letzteDaten = null;
  var ladeNummer = 0;
  var timer = null;

  var reduziert = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var zahl = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3, useGrouping: false });
  var zahl2 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, useGrouping: false });

  function datum(t) { return new Date(t).toLocaleDateString('de-DE'); }
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function chartFarben() {
    var f = [];
    for (var i = 1; i <= 6; i++) f.push(cssVar('--chart-' + i) || '#2dd4bf');
    return f;
  }

  // Kleine DOM-Hilfe: Texte immer per textContent (keine HTML-Einschleusung
  // über Zählerbezeichnungen o. ä.).
  function el(tag, eigenschaften, kinder) {
    var e = document.createElement(tag);
    Object.keys(eigenschaften || {}).forEach(function (k) {
      if (k === 'text') e.textContent = eigenschaften[k];
      else if (k === 'class') e.className = eigenschaften[k];
      else e.setAttribute(k, eigenschaften[k]);
    });
    (kinder || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }

  /* ------------------------------------------------------------------
     Zählerauswahl (einzeln, Mehrfachauswahl)
     ------------------------------------------------------------------ */
  function zeichneAuswahl() {
    auswahlBox.textContent = '';
    if (zaehlerListe.length === 0) {
      auswahlBox.appendChild(el('p', { class: 'text-schwach', text: 'Es sind noch keine Zähler angelegt.' }));
      return;
    }
    var gruppen = [];
    var index = {};
    zaehlerListe.forEach(function (z) {
      if (!(z.typId in index)) { index[z.typId] = gruppen.length; gruppen.push({ typ: z, zaehler: [] }); }
      gruppen[index[z.typId]].zaehler.push(z);
    });
    gruppen.forEach(function (g) {
      var kopf = el('div', { class: 'auswahl-gruppe-kopf' }, [
        el('span', { text: g.typ.typLabel + ' (' + g.typ.einheit + ')' }),
        el('button', { type: 'button', class: 'link-knopf', 'data-typ': String(g.typ.typId), text: 'Alle dieser Art an/aus' })
      ]);
      var chips = el('div', { class: 'zaehler-chips' });
      g.zaehler.forEach(function (z) {
        var cb = el('input', { type: 'checkbox', value: String(z.id), 'data-zaehler': String(z.id) });
        if (gewaehlt.has(z.id)) cb.checked = true;
        var text = el('span', {}, [
          document.createTextNode(z.name),
          el('small', { text: ' Nr. ' + z.nummer + (z.aktiv ? '' : ' (ausgebaut)') + (z.messwerte === 0 ? ' – keine Messwerte' : '') })
        ]);
        chips.appendChild(el('label', { class: 'zaehler-chip' + (z.messwerte === 0 ? ' ohne-daten' : '') }, [cb, text]));
      });
      auswahlBox.appendChild(el('div', { class: 'auswahl-gruppe' }, [kopf, chips]));
    });
  }

  function auswahlAusDom() {
    gewaehlt = new Set();
    auswahlBox.querySelectorAll('input[data-zaehler]:checked').forEach(function (cb) { gewaehlt.add(Number(cb.value)); });
  }

  function setzeAuswahl(filter) {
    auswahlBox.querySelectorAll('input[data-zaehler]').forEach(function (cb) {
      var z = zaehlerListe.find(function (x) { return x.id === Number(cb.value); });
      cb.checked = !!z && filter(z);
    });
    auswahlAusDom();
    verzoegertLaden();
  }

  auswahlBox.addEventListener('change', function () { auswahlAusDom(); verzoegertLaden(); });
  auswahlBox.addEventListener('click', function (e) {
    var knopf = e.target.closest('button[data-typ]');
    if (!knopf) return;
    var typId = Number(knopf.getAttribute('data-typ'));
    var boxen = Array.prototype.slice.call(auswahlBox.querySelectorAll('input[data-zaehler]')).filter(function (cb) {
      var z = zaehlerListe.find(function (x) { return x.id === Number(cb.value); });
      return z && z.typId === typId;
    });
    var alleAn = boxen.every(function (cb) { return cb.checked; });
    boxen.forEach(function (cb) { cb.checked = !alleAn; });
    auswahlAusDom();
    verzoegertLaden();
  });
  document.getElementById('auswahl-alle').addEventListener('click', function () { setzeAuswahl(function () { return true; }); });
  document.getElementById('auswahl-aktive').addEventListener('click', function () { setzeAuswahl(function (z) { return z.aktiv; }); });
  document.getElementById('auswahl-keine').addEventListener('click', function () { setzeAuswahl(function () { return false; }); });
  [vonFeld, bisFeld, vorjahrBox, prognoseBox].forEach(function (f) { f.addEventListener('change', verzoegertLaden); });

  function verzoegertLaden() {
    clearTimeout(timer);
    timer = setTimeout(laden, 150);
  }

  /* ------------------------------------------------------------------
     Daten laden und zeichnen
     ------------------------------------------------------------------ */
  function leeren(text) {
    if (chart) { chart.destroy(); chart = null; }
    leerBox.textContent = text;
    leerBox.classList.remove('verborgen');
    hinweisBox.textContent = '';
    kachelBox.textContent = '';
    verbrauchTabelle.textContent = '';
    document.getElementById('prognose-karte').classList.add('verborgen');
  }

  async function laden() {
    var ids = Array.from(gewaehlt);
    if (ids.length === 0) { leeren('Wählen Sie oben einen oder mehrere Zähler aus.'); return; }
    var nummer = ++ladeNummer;
    var params = new URLSearchParams({ meterIds: ids.join(',') });
    if (vonFeld.value) params.set('von', vonFeld.value);
    if (bisFeld.value) params.set('bis', bisFeld.value);
    if (vorjahrBox.checked) params.set('vorjahr', '1');
    if (!prognoseBox.checked) params.set('prognose', '0');
    var daten;
    try {
      var res = await fetch('/api/diagramme/daten?' + params.toString(), { credentials: 'same-origin' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      daten = await res.json();
    } catch (err) {
      if (nummer === ladeNummer) leeren('Die Diagrammdaten konnten nicht geladen werden. Bitte die Seite neu laden.');
      return;
    }
    if (nummer !== ladeNummer) return;
    letzteDaten = daten;
    zeichne(daten, ids);
  }

  function serienLabel(s) {
    var teil = s.teilLabel ? ' (' + s.teilLabel + ')' : '';
    return s.zaehlerName + teil + ' · Nr. ' + s.zaehlerNummer + (s.vorjahr ? ' (Vorjahr)' : '');
  }

  function gradient(farbe) {
    return function (ctx) {
      var area = ctx.chart.chartArea;
      if (!area) return 'transparent';
      var g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
      g.addColorStop(0, farbe + '55');
      g.addColorStop(1, farbe + '00');
      return g;
    };
  }

  // Linien werden von links nach rechts „gezeichnet“; die Prognose folgt
  // danach. Bei reduzierter Bewegung gibt es keine Animation.
  var DAUER = 1400;
  function animationen() {
    if (reduziert) return false;
    function je(ctx) {
      var n = Math.max(ctx.chart.data.datasets[ctx.datasetIndex].data.length, 1);
      return DAUER / n;
    }
    function start(ctx) { return ctx.chart.data.datasets[ctx.datasetIndex].isPrognose ? DAUER : 0; }
    function vorherY(ctx) {
      if (ctx.index === 0) {
        var skala = ctx.chart.scales[ctx.dataset.yAxisID || 'y'];
        return skala.getPixelForValue(skala.min);
      }
      return ctx.chart.getDatasetMeta(ctx.datasetIndex).data[ctx.index - 1].getProps(['y'], true).y;
    }
    return {
      x: {
        type: 'number', easing: 'linear', duration: je, from: NaN,
        delay: function (ctx) { if (ctx.type !== 'data' || ctx.xStarted) return 0; ctx.xStarted = true; return start(ctx) + ctx.index * je(ctx); }
      },
      y: {
        type: 'number', easing: 'linear', duration: je, from: vorherY,
        delay: function (ctx) { if (ctx.type !== 'data' || ctx.yStarted) return 0; ctx.yStarted = true; return start(ctx) + ctx.index * je(ctx); }
      }
    };
  }

  // Schattierter Prognosebereich ab „Heute“ plus senkrechte Hilfslinie beim
  // Überfahren mit Maus/Finger.
  var hilfsPlugin = {
    id: 'zaehlwerkHilfen',
    beforeDatasetsDraw: function (c) {
      if (!c.options.zaehlwerkPrognose) return;
      var x = c.scales.x;
      var px = x.getPixelForValue(Date.now());
      var a = c.chartArea;
      if (px < a.left || px > a.right) return;
      var ctx = c.ctx;
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = cssVar('--farbe-akzent');
      ctx.fillRect(px, a.top, a.right - px, a.bottom - a.top);
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = cssVar('--farbe-text-schwach');
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = cssVar('--farbe-text-schwach');
      ctx.font = '12px system-ui, sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText('Heute', px + 6, a.top + 4);
      if (a.right - px > 90) ctx.fillText('Prognose →', px + 6, a.top + 20);
      ctx.restore();
    },
    afterDatasetsDraw: function (c) {
      var t = c.tooltip;
      if (!t || !t.getActiveElements || t.getActiveElements().length === 0) return;
      var px = t.getActiveElements()[0].element.x;
      var a = c.chartArea;
      var ctx = c.ctx;
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = cssVar('--farbe-text-schwach');
      ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
      ctx.restore();
    }
  };

  function zeichne(daten, ids) {
    var serien = daten.serien || [];
    var basis = serien.filter(function (s) { return !s.vorjahr; });
    var farben = chartFarben();
    var farbIndex = {};
    var naechste = 0;
    function farbeFuer(s) {
      var key = s.meterId + '|' + (s.richtung || s.teil || '');
      if (!(key in farbIndex)) farbIndex[key] = farben[naechste++ % farben.length];
      return farbIndex[key];
    }
    basis.forEach(farbeFuer);

    var einheiten = [];
    serien.forEach(function (s) { if (einheiten.indexOf(s.einheit) < 0) einheiten.push(s.einheit); });
    function achse(s) { return einheiten.indexOf(s.einheit) === 0 ? 'y' : 'y2'; }

    var datasets = [];
    var prognoseNotizen = [];
    var hatPrognose = false;
    var einzeln = basis.length === 1 && serien.length === 1;

    serien.forEach(function (s) {
      var f = farbeFuer(s);
      var gruppe = s.meterId + '|' + (s.richtung || s.teil || '') + (s.vorjahr ? '|v' : '');
      datasets.push({
        label: serienLabel(s),
        gruppe: gruppe,
        einheit: s.einheit,
        data: s.punkte.map(function (p) { return { x: p.t, y: p.wert, p: p }; }),
        yAxisID: achse(s),
        borderColor: f,
        backgroundColor: einzeln ? gradient(f) : f,
        pointBackgroundColor: f,
        pointBorderColor: f,
        fill: einzeln ? 'start' : false,
        borderWidth: s.vorjahr ? 2 : 2.8,
        borderDash: s.vorjahr ? [3, 5] : [],
        cubicInterpolationMode: 'monotone',
        pointStyle: s.punkte.map(function (p) { return p.geschaetzt ? 'rectRot' : p.anomalie ? 'crossRot' : 'circle'; }),
        pointRadius: s.punkte.map(function (p) { return p.geschaetzt || p.anomalie ? 6 : 3.5; }),
        pointHoverRadius: 8,
        spanGaps: true
      });
      if (s.prognose && !s.vorjahr) {
        var pr = s.prognose;
        var letzter = s.punkte[s.punkte.length - 1];
        if (!pr.moeglich) {
          prognoseNotizen.push(serienLabel(s) + ': ' + (pr.grund || 'keine Prognose möglich.'));
        } else if (!letzter || letzter.t !== pr.punkte[0].t) {
          prognoseNotizen.push(serienLabel(s) + ': Prognose ausgeblendet, weil der gewählte Zeitraum vor dem letzten Messwert endet.');
        } else {
          hatPrognose = true;
          datasets.push({
            label: serienLabel(s) + ' – Prognose',
            gruppe: gruppe,
            isPrognose: true,
            einheit: s.einheit,
            data: pr.punkte.map(function (p) { return { x: p.t, y: p.wert }; }),
            yAxisID: achse(s),
            borderColor: f,
            backgroundColor: f,
            borderWidth: 2.4,
            borderDash: [8, 6],
            cubicInterpolationMode: 'monotone',
            pointRadius: 0,
            pointHoverRadius: 6,
            fill: false
          });
        }
      }
    });

    var gezeigteIds = new Set(serien.map(function (s) { return s.meterId; }));
    var ohneDaten = ids.filter(function (id) { return !gezeigteIds.has(id); }).map(function (id) {
      var z = zaehlerListe.find(function (x) { return x.id === id; });
      return z ? z.name + ' (Nr. ' + z.nummer + ')' : 'Zähler ' + id;
    });
    var hinweise = [];
    if (ohneDaten.length) hinweise.push('Keine Messwerte' + ((vonFeld.value || bisFeld.value) ? ' im gewählten Zeitraum' : '') + ' für: ' + ohneDaten.join(', ') + '.');
    if (vorjahrBox.checked && !(vonFeld.value && bisFeld.value)) hinweise.push('Für den Vorjahresvergleich bitte „Von“ und „Bis“ wählen.');
    prognoseNotizen.forEach(function (n) { hinweise.push(n); });
    hinweisBox.textContent = hinweise.join(' ');

    if (datasets.length === 0) { leeren(hinweise.length ? hinweise[0] : 'Keine Messwerte vorhanden.'); hinweisBox.textContent = hinweise.join(' '); return; }

    leerBox.classList.add('verborgen');
    if (chart) chart.destroy();

    // Schriftgröße folgt der Basisschrift des Designs (z. B. „Hoher Kontrast“).
    var basisPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    Chart.defaults.font.size = Math.round(basisPx * 0.82);
    // Zählerstände sind nie negativ: die Achse bleibt bei 0 begrenzt.
    // (Das eingebaute „grace“ würde sonst bei Werten nahe 0 unter 0 rutschen.)
    function untereGrenze(achsenId) {
      var werte = [];
      datasets.forEach(function (d) {
        if (d.yAxisID === achsenId) d.data.forEach(function (p) { werte.push(p.y); });
      });
      if (!werte.length) return undefined;
      var lo = Math.min.apply(null, werte), hi = Math.max.apply(null, werte);
      return lo - (hi - lo) * 0.05 < 0 ? 0 : undefined;
    }
    var textFarbe = cssVar('--farbe-text-schwach');
    var gitter = cssVar('--farbe-rand');
    var skalen = {
      x: {
        type: 'linear',
        ticks: { color: textFarbe, maxTicksLimit: 8, callback: function (v) { return new Date(v).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' }); } },
        grid: { color: gitter }
      },
      y: {
        position: 'left', grace: '5%', min: untereGrenze('y'),
        title: { display: true, text: einheiten[0] || 'Zählerstand', color: textFarbe },
        ticks: { color: textFarbe, callback: function (v) { return zahl.format(v); } }, grid: { color: gitter }
      }
    };
    if (einheiten.length > 1) {
      skalen.y2 = {
        position: 'right', grace: '5%', min: untereGrenze('y2'),
        title: { display: true, text: einheiten[1], color: textFarbe },
        ticks: { color: textFarbe, callback: function (v) { return zahl.format(v); } }, grid: { drawOnChartArea: false, color: gitter }
      };
    }

    chart = new Chart(document.getElementById('zaehler-chart'), {
      type: 'line',
      data: { datasets: datasets },
      plugins: [hilfsPlugin],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: animationen(),
        zaehlwerkPrognose: hatPrognose,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        scales: skalen,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: cssVar('--farbe-text'), usePointStyle: true, pointStyleWidth: 10, boxHeight: 10, padding: 16,
              filter: function (item, data) { return !data.datasets[item.datasetIndex].isPrognose; }
            },
            onClick: function (e, item, legend) {
              var c = legend.chart;
              var g = c.data.datasets[item.datasetIndex].gruppe;
              var sichtbar = c.isDatasetVisible(item.datasetIndex);
              c.data.datasets.forEach(function (d, i) { if (d.gruppe === g) c.setDatasetVisibility(i, !sichtbar); });
              c.update();
            }
          },
          tooltip: {
            callbacks: {
              title: function (items) { return items.length ? datum(items[0].parsed.x) : ''; },
              label: function (item) {
                var d = item.dataset;
                var text = d.label + ': ' + zahl.format(item.parsed.y) + ' ' + d.einheit;
                var p = item.raw && item.raw.p;
                if (d.isPrognose) text += ' (Prognose)';
                else if (p && p.geschaetzt) text += ' (geschätzt)';
                else if (p && p.anomalie) text += ' (Stand gesunken, Verbrauch nicht ermittelbar)';
                return text;
              },
              afterLabel: function (item) {
                var p = item.raw && item.raw.p;
                if (p && p.verbrauch !== null && p.verbrauch !== undefined) return 'Verbrauch seit vorheriger Ablesung: ' + zahl.format(p.verbrauch) + ' ' + item.dataset.einheit;
                return '';
              }
            }
          }
        }
      }
    });

    zeichnePrognoseKacheln(basis, farbIndex);
    zeichneVerbrauchstabelle(serien);
  }

  /* ------------------------------------------------------------------
     Prognose-Kacheln und Verbrauchstabelle
     ------------------------------------------------------------------ */
  function zeichnePrognoseKacheln(basis, farbIndex) {
    kachelBox.textContent = '';
    var mitPrognose = basis.filter(function (s) { return s.prognose; });
    document.getElementById('prognose-karte').classList.toggle('verborgen', mitPrognose.length === 0);
    mitPrognose.forEach(function (s) {
      var pr = s.prognose;
      var key = s.meterId + '|' + (s.richtung || s.teil || '');
      var kachel = el('div', { class: 'prognose-kachel' });
      kachel.style.setProperty('--kachel-farbe', farbIndex[key]);
      kachel.appendChild(el('div', { text: serienLabel(s) }));
      if (!pr.moeglich) {
        kachel.appendChild(el('p', { class: 'text-schwach', text: 'Keine Prognose: ' + (pr.grund || 'nicht genug Daten.') }));
      } else {
        var ende = pr.punkte[pr.punkte.length - 1];
        kachel.appendChild(el('strong', { text: zahl2.format(pr.endwert) + ' ' + s.einheit }));
        var zeile = el('div', { class: 'text-schwach', text: 'voraussichtlicher Stand am ' + datum(ende.t) + ' (+' + zahl2.format(pr.zuwachs) + ' ' + s.einheit + ', ca. ' + zahl2.format(pr.zuwachs / pr.monate) + ' pro Monat)' });
        if (pr.grob) zeile.appendChild(el('span', { class: 'chip chip-warnung', text: 'grobe Schätzung' }));
        kachel.appendChild(zeile);
        var liste = el('ul');
        [pr.methode].concat(pr.einschraenkungen || []).forEach(function (t) { if (t) liste.appendChild(el('li', { text: t })); });
        kachel.appendChild(el('details', {}, [el('summary', { text: 'Methode und Grundlagen' }), liste]));
      }
      kachelBox.appendChild(kachel);
    });
  }

  function zeichneVerbrauchstabelle(serien) {
    verbrauchTabelle.textContent = '';
    var zeilen = [];
    serien.forEach(function (s) {
      s.punkte.forEach(function (p) {
        if (p.vorT === null || p.vorT === undefined) return;
        zeilen.push({ s: s, p: p });
      });
    });
    if (zeilen.length === 0) {
      verbrauchTabelle.appendChild(el('p', { class: 'text-schwach', text: 'Keine Verbrauchswerte im gewählten Zeitraum (es werden mindestens zwei Messungen desselben Zählers benötigt).' }));
      return;
    }
    var kopf = el('tr', {}, ['Zähler', 'Zählernummer', 'Zeitraum', 'Verbrauch', 'Hinweis'].map(function (t) { return el('th', { text: t }); }));
    var body = el('tbody');
    zeilen.forEach(function (z) {
      var teil = z.s.teilLabel ? ' (' + z.s.teilLabel + ')' : '';
      var wert = el('td');
      if (z.p.anomalie) wert.appendChild(el('span', { class: 'text-fehler', text: 'nicht ermittelbar' }));
      else if (z.p.verbrauch !== null) wert.textContent = zahl.format(z.p.verbrauch) + ' ' + z.s.einheit;
      else wert.textContent = '-';
      var hinweise = [];
      if (z.p.geschaetzt) hinweise.push('geschätzt');
      if (z.s.vorjahr) hinweise.push('Vorjahr');
      body.appendChild(el('tr', {}, [
        el('td', { text: z.s.zaehlerName + teil }),
        el('td', { text: z.s.zaehlerNummer }),
        el('td', { text: datum(z.p.vorT) + ' – ' + datum(z.p.t) }),
        wert,
        el('td', { text: hinweise.join(', ') })
      ]));
    });
    verbrauchTabelle.appendChild(el('div', { class: 'tabelle-wrap' }, [el('table', { class: 'tabelle' }, [el('thead', {}, [kopf]), body])]));
  }

  /* ------------------------------------------------------------------
     Weitere Prognose: freier Zeitraum je Zählerart (bisherige Funktion)
     ------------------------------------------------------------------ */
  document.getElementById('prognose-laden').addEventListener('click', async function () {
    var meterTypeId = document.getElementById('prognose-typ').value;
    var tage = document.getElementById('prognose-tage').value;
    var ziel = document.getElementById('prognose-ergebnis');
    ziel.textContent = '';
    var p;
    try {
      var res = await fetch('/api/diagramme/prognose?meterTypeId=' + encodeURIComponent(meterTypeId) + '&tage=' + encodeURIComponent(tage), { credentials: 'same-origin' });
      p = await res.json();
    } catch (err) {
      ziel.appendChild(el('p', { class: 'text-fehler', text: 'Die Prognose konnte nicht berechnet werden.' }));
      return;
    }
    if (!p.moeglich) {
      ziel.appendChild(el('p', { class: 'text-schwach', text: 'Keine Prognose möglich: ' + (p.einschraenkungen ? p.einschraenkungen.join(' ') : 'nicht genug Daten.') }));
      return;
    }
    if (p.grob) ziel.appendChild(el('p', { class: 'chip chip-warnung', text: 'GROBE SCHÄTZUNG' }));
    ziel.appendChild(el('p', { text: 'Methode: ' + p.methode + ' – Datengrundlage: ' + p.datengrundlage }));
    ziel.appendChild(el('p', { text: 'Prognose für ' + p.prognoseTage + ' Tage: ' + zahl2.format(p.prognoseWert) + ' (ca. ' + zahl.format(p.avgProTag) + ' pro Tag im Schnitt)' }));
    ziel.appendChild(el('p', p.vorjahresvergleich
      ? { text: 'Vorjahresvergleich (gleicher Zeitraum vor einem Jahr): ' + zahl2.format(p.vorjahresvergleich.wert) + ' (' + p.vorjahresvergleich.intervalle + ' Messintervall(e))' }
      : { class: 'text-schwach', text: 'Kein Vorjahreszeitraum mit Daten verfügbar.' }));
    var liste = el('ul', { class: 'text-schwach' });
    (p.einschraenkungen || []).forEach(function (e) { liste.appendChild(el('li', { text: e })); });
    ziel.appendChild(liste);
  });

  // Design gewechselt: Diagrammfarben neu aus den Tokens lesen.
  window.addEventListener('thema-geaendert', function () {
    if (letzteDaten && chart) zeichne(letzteDaten, Array.from(gewaehlt));
  });

  /* ------------------------------------------------------------------
     Start
     ------------------------------------------------------------------ */
  (async function start() {
    document.getElementById('prognose-karte').classList.add('verborgen');
    try {
      var res = await fetch('/api/diagramme/zaehler', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      zaehlerListe = (await res.json()).zaehler || [];
    } catch (err) {
      auswahlBox.textContent = '';
      auswahlBox.appendChild(el('p', { class: 'text-fehler', text: 'Die Zählerliste konnte nicht geladen werden.' }));
      return;
    }
    // Vorauswahl: bis zu drei aktive Zähler mit Messwerten aus der ersten
    // Zählerart, für die es Daten gibt - so ist beim Öffnen gleich etwas zu sehen.
    // Aus der Übersicht verlinkter Zähler (?zaehler=ID) hat Vorrang.
    var wunsch = Number(new URLSearchParams(window.location.search).get('zaehler'));
    var erste = zaehlerListe.some(function (z) { return z.id === wunsch; }) ? (gewaehlt.add(wunsch), null) : zaehlerListe.find(function (z) { return z.aktiv && z.messwerte > 0; });
    if (erste) {
      zaehlerListe.filter(function (z) { return z.typId === erste.typId && z.aktiv && z.messwerte > 0; })
        .slice(0, 3).forEach(function (z) { gewaehlt.add(z.id); });
    }
    zeichneAuswahl();
    laden();
  })();
})();
