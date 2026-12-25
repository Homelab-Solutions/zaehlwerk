// Schutz gegen Cross-Site-Request-Forgery: Schreibende Anfragen (POST, PUT, PATCH,
// DELETE) muessen von derselben Adresse kommen. Browser senden dazu Origin bzw.
// Referer und Sec-Fetch-Site mit. Fehlen alle (z. B. Skripte ohne Browser), wird nicht blockiert; das
// Sitzungs-Cookie ist zusaetzlich SameSite=Lax.
// Hinter einem Reverse Proxy, der den Host-Kopf umschreibt, die oeffentliche Adresse
// in ERLAUBTE_HERKUENFTE eintragen (Komma-Liste, z. B. https://zaehler.example.org).

const SCHREIBEND = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function erlaubteListe() {
  return String(process.env.ERLAUBTE_HERKUENFTE || '')
    .split(',')
    .map((x) => x.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
}

function hostVon(wert) {
  try {
    const u = new URL(wert);
    return { host: u.host.toLowerCase(), origin: u.origin.toLowerCase() };
  } catch {
    return null;
  }
}

function hostname(h) {
  return String(h || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
}

// Browser koennen Anfrage-Koepfe wie Host/X-Forwarded-Host nicht frei setzen; ein
// Angreifer-Formular kann sie also nicht faelschen. Daher werden sie auch ohne
// TRUST_PROXY als Zeugen der eigenen Adresse akzeptiert (mit und ohne Proxy).
function eigeneHosts(req) {
  const liste = [req.get('host')];
  for (const k of ['x-forwarded-host', 'x-original-host', 'x-forwarded-server']) {
    String(req.get(k) || '').split(',').forEach((x) => liste.push(x));
  }
  const fw = String(req.get('forwarded') || '').match(/host="?([^;,"\s]+)/i);
  if (fw) liste.push(fw[1]);
  return liste.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
}

function istErlaubt(req, quelle) {
  const q = hostVon(quelle);
  if (!q) return false;
  const hosts = eigeneHosts(req);
  if (hosts.includes(q.host)) return true;
  // Port-Umsetzung (Unraid-Portzuordnung, Proxy auf 443/80): gleicher Rechnername genuegt.
  if (hosts.some((h) => hostname(h) === hostname(q.host))) return true;
  return erlaubteListe().includes(q.origin);
}

function pruefeHerkunft(req, res, next) {
  if (!SCHREIBEND.has(req.method) || req.path.startsWith('/api/v1/')) return next();
  const origin = req.get('origin');
  const referer = req.get('referer');
  // Aktuelle Browser melden selbst, ob die Anfrage von derselben Seite kommt
  // (unabhaengig davon, ob ein Proxy den Host-Kopf umschreibt).
  const fetchSite = String(req.get('sec-fetch-site') || '').toLowerCase();
  // Nur eindeutig fremde Seiten blockieren (Browser meldet cross-site). Alles andere
  // (Proxy, Portzuordnung, Vorschau im Dashboard, fehlende Kopfzeilen) wird zugelassen;
  // zusaetzlich schuetzt das SameSite=Lax-Cookie.
  let ok = true;
  if (fetchSite === 'cross-site') {
    ok = origin && origin !== 'null' ? istErlaubt(req, origin)
      : (referer ? istErlaubt(req, referer) : false);
  } else if (fetchSite === 'same-origin' || fetchSite === 'none' || fetchSite === 'same-site') ok = true;
  else if (origin && origin !== 'null') ok = true;
  if (ok) return next();
  res.status(403).render('fehler', {
    titel: 'Anfrage abgelehnt',
    nachricht: 'Die Anfrage kam nicht von dieser Seite. Bitte die Seite neu laden und erneut versuchen. '
      + 'Hinter einem Reverse Proxy die öffentliche Adresse in ERLAUBTE_HERKUENFTE eintragen.',
  });
}

module.exports = { pruefeHerkunft, istErlaubt };
