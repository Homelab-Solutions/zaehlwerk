// Design-Auswahl (Zählwerk). Wird synchron im <head> geladen, damit das Design
// vor dem ersten Zeichnen gesetzt ist (kein Aufblitzen). Gespeichert wird nur
// im Browser (localStorage, Schlüssel "zaehlwerk-thema"); ohne Eintrag oder bei
// gesperrtem Speicher gilt das Dunkel-Design.
(function () {
  var SCHLUESSEL = 'zaehlwerk-thema';
  var STANDARD = 'dunkel';
  var DESIGNS = [
    { id: 'dunkel', name: 'Dunkel (Standard)' },
    { id: 'hell', name: 'Hell – Papier' },
    { id: 'grau', name: 'Grau – neutral' },
    { id: 'kontrast', name: 'Hoher Kontrast – große Schrift' },
    { id: 'natur', name: 'Natur – ruhig und freundlich' },
    { id: 'neon', name: 'Neon – Technik' },
    { id: 'auto', name: 'Automatisch (System)' }
  ];
  var GUELTIG = DESIGNS.map(function (d) { return d.id; });

  function lese() {
    try {
      var w = localStorage.getItem(SCHLUESSEL);
      return GUELTIG.indexOf(w) >= 0 ? w : STANDARD;
    } catch (e) { return STANDARD; }
  }
  function schreibe(w) {
    try { localStorage.setItem(SCHLUESSEL, w); } catch (e) { /* Speicher gesperrt: nur für diese Sitzung */ }
  }
  var systemHell = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

  function wirksam(wahl) {
    if (wahl === 'auto') return systemHell && systemHell.matches ? 'hell' : 'dunkel';
    return wahl;
  }
  function anwenden(wahl) {
    var t = wirksam(wahl);
    document.documentElement.setAttribute('data-thema', t);
    try { window.dispatchEvent(new CustomEvent('thema-geaendert', { detail: { thema: t } })); } catch (e) { /* alter Browser */ }
  }

  var aktuell = lese();
  anwenden(aktuell);
  if (systemHell && systemHell.addEventListener) {
    systemHell.addEventListener('change', function () { if (aktuell === 'auto') anwenden('auto'); });
  }

  window.ZaehlwerkThema = {
    designs: DESIGNS,
    aktuell: function () { return aktuell; },
    setze: function (w) {
      if (GUELTIG.indexOf(w) < 0) return;
      aktuell = w;
      schreibe(w);
      anwenden(w);
    },
    // Bindet die Auswahlliste im Seitenkopf (nach dem Laden des DOM).
    binde: function (select) {
      if (!select) return;
      DESIGNS.forEach(function (d) {
        var o = document.createElement('option');
        o.value = d.id;
        o.textContent = d.name;
        select.appendChild(o);
      });
      select.value = aktuell;
      select.addEventListener('change', function () { window.ZaehlwerkThema.setze(select.value); });
    }
  };
})();
