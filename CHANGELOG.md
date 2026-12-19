# Changelog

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
