# Design – Zählwerk

Stand 2026-11-19. Gilt für `public/css/style.css`, `public/js/thema.js`, `public/js/diagramme.js`, `public/js/dashboard.js`.

## Grundregeln
- Farben nur als Tokens (`--farbe-*`, `--kopf-*`, `--chart-1…6`); ein Satz je Design unter `html[data-thema="…"]`.
- Standard ist **Dunkel**. Ohne gespeicherte Wahl oder bei gesperrtem Browser-Speicher gilt Dunkel.
- Textpaare ≥ 4,5:1, Akzent gegen Fläche ≥ 3:1 (je Design gerechnet; Diagrammfarben ≥ 3:1 gegen die Karte).
- Sichtbarer Fokusring (`:focus-visible`, Farbe `--fokus`), Bedienelemente ≥ 44 px.
- Bewegung ist Zugabe: bei `prefers-reduced-motion: reduce` keine Animation (CSS und Diagramm).
- Telefon ≤ 720 px: kleinere Ränder, Tabellen scrollen seitlich, Menü ≤ 860 px einklappbar.

## Designs und Zielgruppen
| Design | Zielgruppe / Zweck |
|---|---|
| Dunkel (Standard) | Allgemein, Abendnutzung, warmes Dunkel mit Türkis-Akzent |
| Hell – Papier | Büro/Tageslicht, gedruckte Optik |
| Grau – neutral | zurückhaltend, mittlere Helligkeit |
| Hoher Kontrast | Sehschwäche/Senioren: Schwarz/Weiß/Gelb, 118 % Schrift, 2 px Ränder |
| Natur | ruhig, freundlich, Familie; Grün, große Rundungen |
| Neon | Technikaffine; Glühen, Magenta/Cyan |
| Automatisch | folgt der Systemeinstellung (Hell/Dunkel) |

## Offen / nicht geprüft
- Die Zuordnung zu Zielgruppen ist ein Vorschlag, keine Nutzerbefragung.
- Keine Prüfung auf echten Geräten, nur Firefox headless (Fensterbreite mindestens 500 px).
- Die Design-Wahl gilt je Browser, nicht je Benutzerkonto.
- Die Bilder unter `docs/screenshots/` zeigen noch das frühere Aussehen.
