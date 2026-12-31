# Zählwerk

Zählerstände eines Hauses (auch mit Mietwohnung) erfassen und auswerten: Wasser, Heizung, Gas und Strom. Übersicht mit Verbrauch, Diagramme mit Vorjahresvergleich und Prognose, Statistik, Import/Export, Eichfrist-Erinnerung per E-Mail. Läuft als Docker-Container mit SQLite (optional MariaDB).

![Zählwerk](docs/screenshots/titelbild-zaehlwerk.png)
## Funktionen

- Übersicht je Zählergruppe (z. B. Haupthaus, Mietwohnung) mit Stand, Datum und Verbrauch; Klick zeigt Verlauf, Schätzung für heute und 6-Monats-Prognose.
- Messwerte erfassen (am Telefon), optional mit Foto und KI-Erkennung (OpenAI-kompatibel, Anthropic oder Ollama).
- Diagramme je Zähler mit Mehrfachauswahl, Vorjahresvergleich, Statistik je Zählerart.
- Zählerverwaltung mit Eichfristen, Zählerwechsel, eigene Zählerarten und Gruppen.
- Benutzer mit Rechten je Zählergruppe, Registrierung (vom Administrator schaltbar, Freigabe nötig).
- Import/Export (JSON, CSV, Excel), Vollbackup mit Wiederherstellung, Wechsel SQLite ↔ MariaDB in der Oberfläche.
- Sicherheit: Erstzugang mit Pflichtwechsel, 2FA (Authenticator-App, Wiederherstellungscodes), Schutz gegen fremde Formulare (CSRF), Content-Security-Policy, Begrenzung der Anmeldeversuche, Sperre gegen Suchläufe und Rateversuche von außen (interne Netze nie; Entsperren: Adresse in `data/entsperren.txt` schreiben), Grenze für Kontoanträge.
- Sieben Designs (Dunkel, Hell, Grau, Hoher Kontrast, Natur, Neon, Automatisch), für Telefon und Desktop.

## Schnellstart

```sh
docker run -d --name zaehlwerk -p 3008:3008 \
  -v /pfad/zu/zaehlwerk-daten:/app/data \
  ghcr.io/homelab-solutions/zaehlwerk:latest
```

Dann `http://<server>:3008` öffnen und mit **admin** / **admin** anmelden. Beim ersten Anmelden muss ein eigenes Passwort gesetzt werden. Danach unter **Zählerverwaltung** die Zähler anlegen und unter **Messwerte erfassen** Stände eintragen.

Unraid: Vorlage `templates/zaehlwerk.xml` (Community Applications).

## Einstellungen

Fast alles wird in der Oberfläche unter **Administration** eingestellt (Benutzer, Gruppen, Zählerarten, SMTP, KI, Backup, Datenbank, Lese-API). Umgebungsvariablen, alle optional:

| Variable | Bedeutung |
|---|---|
| `PORT` | Port der Weboberfläche (Standard 3008) |
| `DB_DRIVER` | `sqlite` (Standard) oder `mariadb`, dann `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` |
| `ADMIN_INITIAL_EMAIL`, `ADMIN_INITIAL_PASSWORD` | Statt `admin`/`admin` ein eigenes erstes Konto anlegen |
| `TRUST_PROXY` | Hinter einem Reverse Proxy: `1` (Anzahl der Proxys) |
| `HINTER_PROXY` | `0`, wenn `X-Forwarded-For` eines internen Proxys nicht ausgewertet werden soll (Schutz vor Suchläufen) |
| `SESSION_COOKIE_SECURE` | `true`, wenn nur per HTTPS zugegriffen wird |
| `ERLAUBTE_HERKUENFTE` | Nur nötig, wenn der Proxy den Host-Kopf umschreibt: öffentliche Adresse, z. B. `https://zaehler.example.org` |
| `PRODUCT_NAME` | Angezeigter Name (Standard „Zählwerk“) |
| `PUID`, `PGID` | Benutzer/Gruppe für die Daten (Standard 99:100) |
| `SESSION_SECRET`, `ENCRYPTION_KEY` | Werden sonst einmalig erzeugt und unter `data/secrets.json` gespeichert |

## Betrieb als Container

- **Daten:** alles liegt unter `/app/data` (Datenbank, Fotos, Vorlagen, Schlüssel). Diesen Ordner einbinden.
- **Update:** neues Image ziehen und den Container neu erstellen (`docker compose pull && docker compose up -d`). Datenbank-Änderungen laufen beim Start automatisch.
- **Sicherung:** in der Oberfläche **Administration → Vollbackup** (ZIP mit allen Tabellen und Fotos; enthält Passwort-Hashes und den Schlüssel, sicher aufbewahren). Alternativ den Datenordner bei gestopptem Container kopieren.
- **Wiederherstellen:** **Administration → Vollbackup → Wiederherstellen**: Datei hochladen, automatische Sicherheitskopie des aktuellen Stands herunterladen, ausdrücklich bestätigen.
- **Zurück auf eine ältere Version:** Image mit dem Versions-Tag verwenden (z. B. `:1.3.2`); vorher ein Vollbackup machen.
- **Hinter HTTPS-Proxy:** `TRUST_PROXY=1` und `SESSION_COOKIE_SECURE=true` setzen.

## Passwort vergessen / Notfall

- Benutzer: der Administrator setzt unter **Administration → Benutzer** ein neues Passwort (muss beim nächsten Anmelden geändert werden) oder setzt 2FA zurück.
- Administrator: im Container
  `docker exec -it zaehlwerk node src/werkzeuge/passwort-zuruecksetzen.js <E-Mail oder admin> "<neues Passwort>"`
  Danach anmelden und das Passwort ändern. Alle anderen Anmeldungen des Kontos werden beendet.

## Bilder

| Bild | Inhalt |
|---|---|
| ![Dashboard](docs/screenshots/01-dashboard.png) | Aktuelle Zählerstände und Verbrauch seit der letzten Ablesung |
| ![Messwerte erfassen](docs/screenshots/02-messwerte-erfassen.png) | Erfassung eines Messwerts |
| ![Diagramme](docs/screenshots/03-diagramme.png) | Verlauf je Zähler mit Prognose und Vorjahresvergleich |
| ![Zählerverwaltung](docs/screenshots/04-zaehlerverwaltung.png) | Zähler mit Gruppe, Nummer und Eichfrist |
| ![Messwerte-Tabelle](docs/screenshots/05-admin-messwerte.png) | Messwerte prüfen und bearbeiten |
| ![Statistik](docs/screenshots/06-statistik.png) | Jahresverbrauch je Zählerart |
| ![Telefon](docs/screenshots/07-dashboard-telefon.png) | Übersicht auf dem Telefon |

## Mehr

Ausführliche Beschreibung (Import/Export-Format, Lese-API, Datenbankwechsel, Vollbackup im Detail): [docs/HANDBUCH.md](docs/HANDBUCH.md). Unraid: [docs/UNRAID.md](docs/UNRAID.md). Änderungen: [CHANGELOG.md](CHANGELOG.md).

Entwicklung: `npm ci`, `npm start`; Tests: `node --test test/` (eigene Testinstanz mit SQLite im Temp-Ordner).

## English summary

Zählwerk records and analyses meter readings (water, heating, gas, electricity): dashboard, charts with forecast, statistics, import/export, backup/restore, 2FA. Run the image, open port 3008 and sign in with `admin`/`admin` (a new password is required on first login).

## Lizenz und Support

MIT-Lizenz, siehe `LICENSE`. Support: GitHub-Issues oder info@mildenberger.ms
