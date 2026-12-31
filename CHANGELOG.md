# Changelog

## 1.6.0 - 2026-12-30

- Neu: **Schutz gegen Suchläufe und Rateversuche** – typische Angriffswege und viele Fehlanmeldungen sperren die öffentliche Adresse vorübergehend (interne Netze nie). Zeitlimits gegen langsame Verbindungen.
- Neu: Gesamtgrenze für Kontoanträge je Stunde (Standard 10), unter Administration → Benutzer einstellbar.
- Sicherheit: Foto-Upload prüft die Dateisignatur; CSV-Export gegen Tabellenformeln geschützt.

## 1.5.1 - 2026-12-25
- Neu: **Ruhe-Verschlüsselung**: Fotos (AES-256-GCM, Datei) und die Textspalten `bemerkung` (Zähler, Messwerte, Korrekturen), `admin_kommentar` und das Protokoll-Detail (`afe1:`) in der Datenbank. Schlüssel unter `data/.data-key` (liegt nicht in der Datenbank) oder per `DATA_KEY`; er ist in der Vollsicherung enthalten. Bestand wird beim Start verschlüsselt. Die Suche im Bemerkungstext der Messwerte entfällt. Nicht verschlüsselt: E-Mail-Adressen, Zählernummern, Messwerte (werden berechnet und gesucht).
- Fehler behoben: Anmeldung wurde mit „Anfrage abgelehnt“ blockiert (Herkunftsprüfung), wenn ein Proxy den Host-Kopf umschreibt, die Portzuordnung (z. B. Unraid) abweicht oder die App in der Dashboard-Vorschau läuft. Die Prüfung sperrt jetzt nur noch, was der Browser als fremde Seite (cross-site) meldet; Proxy- und Portfälle laufen ohne Einstellung. `ERLAUBTE_HERKUENFTE` ist nur noch für Sonderfälle nötig.

## 1.5.0 - 2026-12-25
- Neu: **Alles exportieren (verschlüsselt)** unter Administration (Standard „Export, Verschlüsselung, 2FA“): Einrichtung von Entschlüsselungsschlüssel und 12 Wiederherstellungs-Wörtern, ZIP mit AES-256 (Stammdaten, Messwerte, Fotos im Original, Konten ohne Passwort-Prüfwerte, Protokoll; CSV und JSON), 2FA-Code wenn aktiv, Begrenzung der Fehlversuche, Protokolleintrag. Schlüssel zurückholen oder neu setzen mit den Wörtern.
- Neu: dauerhafter Hinweis, solange die 2FA nicht eingerichtet ist.
- Sicherheit: mysql2 auf 3.27.0 (GHSA-f763-mv98-7rv9).
- Offen: Verschlüsselung der Datenbankfelder und versiegelte Vollbackups.

## 1.4.0 - 2026-12-20

- Sicherheit: Schutz gegen fremde Formulare (CSRF): schreibende Anfragen müssen von dieser Seite kommen (Sec-Fetch-Site, Origin/Referer; Proxy-Adressen über `ERLAUBTE_HERKUENFTE`).
- Sicherheit: Content-Security-Policy (`script-src 'self'`); alle Inline-Skripte und Inline-Ereignisse entfernt. Dabei behoben: Zählernummer bzw. Zählerart-Name in den Lösch-Rückfragen konnte Skript ausführen.
- Sicherheit: Dem Reverse Proxy wird nur noch mit `TRUST_PROXY` (oder `SESSION_COOKIE_SECURE=true`) vertraut; vorher ließ sich die Adresse für die Anmeldesperre per `X-Forwarded-For` fälschen.
- Sicherheit: Nach einem Passwortwechsel (selbst, durch den Administrator oder per Notfall-Werkzeug) enden alle anderen Anmeldungen des Kontos.
- Sicherheit: Anmeldung verrät über die Antwortzeit nicht mehr, ob ein Konto existiert; Längenbegrenzungen für Anmeldedaten und Formulare.
- Neu: Erstzugang `admin`/`admin` mit Hinweis auf der Anmeldeseite und Pflicht zum Passwortwechsel (statt Zufallspasswort im Log). Bestehende Installationen sind nicht betroffen.
- Neu: Eigenes Passwort ändern (Kopfzeile „Passwort“). Vom Administrator angelegte oder zurückgesetzte Passwörter müssen beim nächsten Anmelden geändert werden.
- Neu: 2FA – neue Wiederherstellungscodes erzeugen, Anzahl der übrigen Codes, Schlüssel in Vierergruppen.
- Anmeldesperre zählt nur noch Fehlversuche (vorher zählte jeder Aufruf der Anmeldeseite).
- Schneller: Kompression (gzip) und Zwischenspeicher für statische Dateien; Startseite mit allen Dateien 255 KB → 87 KB.
- Telefon/Touch: Zweit- und Textknöpfe mindestens 44 px hoch.
- Unraid-Vorlage: `DB_DRIVER`-Beschreibung korrigiert (`mariadb`), neue Proxy-Variablen. Kurze README, ausführliches Handbuch unter `docs/HANDBUCH.md`, Tests unter `test/`.

## 1.3.2 - 2026-12-18

- Sicherheit: Die Zählerliste auf der Messwert-Seite wird im `<script>` mit maskiertem `<` ausgegeben (verhindert, dass eine Zählernummer mit `</script>` Code in anderen Browsern ausführt).
- Docker: `HEALTHCHECK` im Dockerfile und `healthcheck` in der Entwicklungs-Compose-Datei (Abfrage von `/login`).

## 1.3.1 - 2026-12-18

- Sicherheit: `archiver` auf Version 8 und `minimatch` per `overrides` auf 11 aktualisiert (behebt die Funde bei `glob`), `better-sqlite3` auf 13 (nötig für Node 26). Basis-Image jetzt Node 26 (aktuelle LTS, Image baut `better-sqlite3` in einer Vorstufe); Vollbackup erzeugt und geprüft.

## 1.3.0 - 2026-12-18

- Selbstregistrierung: Der Administrator kann sie in der Verwaltung ein- und ausschalten (Standard: aus). Anträge sind erst nach Freigabe durch den Administrator nutzbar; Schutz durch Begrenzung je IP, verstecktes Feld und Mindestzeit; unbearbeitete Anträge verfallen nach 14 Tagen. Konten kann der Administrator weiterhin jederzeit selbst anlegen.
- Sicherheit: Abhängigkeiten aktualisiert (nodemailer, unzipper, csv-parse, uuid); schwere Paketfunde behoben.

## 1.2.0 - 2026-12-18

- Passwortfelder mit Auge-Symbol (anzeigen/verbergen).
- „Passwort vergessen?“: Hinweis auf der Anmeldeseite mit Anleitung zur Wiederherstellung auf dem Server, dazu ein Notfall-Werkzeug im Container.

## [1.1.0] - 2026-12-18

- Neu: Zwei-Faktor-Anmeldung (2FA) mit Authenticator-App (TOTP), QR-Code, einmaligen Wiederherstellungscodes und Notfall-Zurücksetzen durch den Administrator.
- Der Administrator kann 2FA für alle Benutzer verlangen.

## [1.0.3] - 2026-12-18

- Sicherheit: veraltete Abhängigkeiten aktualisiert, AES-GCM-Entschlüsselung mit fester Tag-Länge.

## [1.0.2] - 2026-12-16

- Support-Adresse info@mildenberger.ms in der README ergänzt.

## [1.0.1] - 2026-12-16

- Image-Bau: Basis-Image kommt aus dem Spiegel mirror.gcr.io, weil die Anmeldung bei Docker Hub auf GitHub scheiterte.

## [1.0.0] - 2026-12-16

- Erste Version mit veröffentlichbarem Container-Image und Unraid-Vorlage.
- Projekt, Image und Unraid-Vorlage heißen `zaehlwerk`.
