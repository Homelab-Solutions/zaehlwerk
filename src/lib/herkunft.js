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

function istErlaubt(req, quelle) {
  const q = hostVon(quelle);
  if (!q) return false;
  const eigene = String(req.get('host') || '').toLowerCase();
  if (eigene && q.host === eigene) return true;
  if (req.app.get('trust proxy')) {
    const weitergeleitet = String(req.get('x-forwarded-host') || '').split(',')[0].trim().toLowerCase();
    if (weitergeleitet && q.host === weitergeleitet) return true;
  }
  return erlaubteListe().includes(q.origin);
}

function pruefeHerkunft(req, res, next) {
  if (!SCHREIBEND.has(req.method) || req.path.startsWith('/api/v1/')) return next();
  const origin = req.get('origin');
  const referer = req.get('referer');
  // Aktuelle Browser melden selbst, ob die Anfrage von derselben Seite kommt
  // (unabhaengig davon, ob ein Proxy den Host-Kopf umschreibt).
  const fetchSite = String(req.get('sec-fetch-site') || '').toLowerCase();
  let ok = true;
  if (fetchSite === 'same-origin' || fetchSite === 'none') ok = true;
  else if (origin) ok = origin !== 'null' && istErlaubt(req, origin);
  else if (referer) ok = istErlaubt(req, referer);
  else if (fetchSite) ok = false; // cross-site/same-site ohne pruefbare Herkunft
  if (ok) return next();
  res.status(403).render('fehler', {
    titel: 'Anfrage abgelehnt',
    nachricht: 'Die Anfrage kam nicht von dieser Seite. Bitte die Seite neu laden und erneut versuchen. '
      + 'Hinter einem Reverse Proxy die öffentliche Adresse in ERLAUBTE_HERKUENFTE eintragen.',
  });
}

module.exports = { pruefeHerkunft, istErlaubt };
