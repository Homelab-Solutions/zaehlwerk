// Gemeinsame Seitenlogik ohne Inline-Skripte (Voraussetzung fuer die
// Content-Security-Policy "script-src 'self'"). Wird in jeder Seite geladen.
(function () {
  // Design-Auswahl an alle Auswahllisten binden
  if (window.ZaehlwerkThema) {
    document.querySelectorAll('.design-select').forEach(function (sel) { window.ZaehlwerkThema.binde(sel); });
  }

  // Rueckfrage vor Loeschaktionen: <form data-bestaetigen="Text">
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.hasAttribute('data-kein-absenden')) { e.preventDefault(); return; }
    var text = form.getAttribute('data-bestaetigen');
    if (text && !window.confirm(text)) e.preventDefault();
  });

  // Datenbankwechsel: MariaDB-Felder nur bei Ziel MariaDB zeigen
  var zielTreiber = document.getElementById('ziel_treiber');
  var mariadbFelder = document.getElementById('mariadb-felder');
  if (zielTreiber && mariadbFelder) {
    zielTreiber.addEventListener('change', function () {
      mariadbFelder.style.display = zielTreiber.value === 'mariadb' ? 'block' : 'none';
    });
  }

  // Zaehlerformular (neu/bearbeiten)
  var zaehlerForm = document.querySelector('[data-zaehler-formular]');
  if (zaehlerForm) {
    var istNeu = zaehlerForm.getAttribute('data-zaehler-formular') === 'neu';
    var betreiberSelect = document.getElementById('betreiber_typ');
    var benachrichtigenBox = document.getElementById('eichfrist_benachrichtigen');
    var meterTypeSelect = document.getElementById('meter_type_id');
    var einheitSelect = document.getElementById('unit');
    if (istNeu && betreiberSelect && benachrichtigenBox) {
      betreiberSelect.addEventListener('change', function () {
        benachrichtigenBox.checked = betreiberSelect.value !== 'energieversorger';
      });
    }
    // Die Einheit folgt beim Wechsel der Zaehlerart deren Einheit.
    if (meterTypeSelect && einheitSelect) {
      meterTypeSelect.addEventListener('change', function () {
        var einheit = meterTypeSelect.options[meterTypeSelect.selectedIndex].getAttribute('data-einheit');
        if (einheit) einheitSelect.value = einheit;
      });
    }
    // Vorgabe "Vom Versorger betrieben" der Zaehlerart fuer neue Zaehler uebernehmen
    if (istNeu && meterTypeSelect && betreiberSelect) {
      meterTypeSelect.addEventListener('change', function () {
        var option = meterTypeSelect.options[meterTypeSelect.selectedIndex];
        var standard = option && option.getAttribute('data-betreiber-versorger-standard') === '1';
        betreiberSelect.value = standard ? 'energieversorger' : 'eigentuemer';
        betreiberSelect.dispatchEvent(new Event('change'));
      });
    }
  }

  // Neue Zaehlerart: Waermemengenzaehler ist immer kWh
  var waermeKombiBox = document.querySelector('[data-zaehlerart-neu] #waerme_kombi');
  var unitSelect = document.getElementById('unit');
  if (waermeKombiBox && unitSelect) {
    waermeKombiBox.addEventListener('change', function () {
      if (waermeKombiBox.checked) { unitSelect.value = 'kWh'; unitSelect.disabled = true; }
      else { unitSelect.disabled = false; }
    });
  }
})();
