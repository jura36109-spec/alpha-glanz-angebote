# Alpha-Glanz · Angebote & Rechnungen

PWA für ALPHA-GLANZ Gebäudereinigung (Reichertshofen) — Baustein „Angebote" von Start klar.
Läuft im Browser, auf dem Handy installierbar, offline.

## Dateien

| Datei | Was |
|---|---|
| `index.html` | Oberfläche + CSS |
| `app.js` | Zustand, Rechnung, Ansichten |
| `pdf.js` | PDF-Schreiber (eigener, ohne Bibliothek) |
| `sw.js` | Service Worker (App liegt im Cache → offline) |
| `manifest.webmanifest` | PWA-Angaben (Name, Icon, Farbe) |
| `icons/` | App-Symbol (192, 512) |
| `test/` | Prüfwerkzeuge und Testbilder — **nicht mit ausliefern** |

## Auf den Server

Alles außer `test/` hochladen, **HTTPS** muss sein (sonst kein Installieren, kein Offline).

```
index.html  app.js  pdf.js  sw.js  manifest.webmanifest  icons/
```

Danach am Handy die Adresse öffnen → Chrome bietet „Installieren" an (bzw. „Zum Startbildschirm").

**Ohne Server:** `index.html` per Doppelklick/Chrome öffnen geht auch — dann rechnet und
druckt die App, aber Installieren und Offline-Cache fehlen.

## Bedienung

1. **Einstellungen** — Firma, Zahlen (Verrechnungssatz, Lohn, Material/Fahrt/Verwaltung),
   Faktoren, Zahlungsziel, Gültigkeit, Logo. Einmal eintragen.
2. **Objekte** — Objekt anlegen: Name, Auftraggeber, Adresse, Fläche, Zustand, Zugang, Fotos.
3. **Neues Angebot** → Objekt wählen → Leistungen ankreuzen (Fläche, Frequenz, **Personen**) → Preis erscheint → PDF teilen.
4. **Angebot → Rechnung daraus machen** → eigene Nummer (2026-001 …) → PDF teilen.

## Sicherung

Einstellungen → **Sicherung erstellen** → eine Datei (`alpha-glanz-sicherung-2026-12-16.json`)
mit Firmendaten, Objekten, Angeboten, Rechnungen und Fotos. Per WhatsApp/Drive aufbewahren
oder auf ein neues Handy schicken → dort **Sicherung einlesen**. Die aktuellen Daten werden
dabei ersetzt.

## Wo die Daten liegen

Alles auf dem Gerät: Einstellungen und Belege in `localStorage`, Fotos in IndexedDB.
Kein Server, kein Konto, keine Übertragung. Ein anderes Gerät hat eigene Daten —
es gibt (noch) keine Synchronisierung.

## Rechnung — was drin steht

Nummer (2026-001, fortlaufend je Jahr), Datum, Leistungsdatum, Empfänger,
Leistungsbeschreibung, Menge, Einzelpreis, Netto, USt 19 %, Brutto, Zahlungsziel,
Steuernummer/USt-ID, IBAN. Bei Kleinunternehmer: „Gemäß § 19 UStG wird keine
Umsatzsteuer berechnet."

Fehlt Steuernummer/USt-ID oder IBAN, warnt die App auf der Rechnungsseite.

## Prüfen

```bash
# Server starten
python3 -m http.server 8123 --bind 127.0.0.1

# In Chrome öffnen, dann Fernsteuerung
adb forward tcp:9222 localabstract:chrome_devtools_remote
python3 test/cdp.py "document.title"
```

Getestet am 16.12.2026: kompletter Weg (Einstellungen → Objekt → Foto → Leistungen →
Angebot → Rechnung → PDF) mit pypdf gegengelesen; Zahlen von Hand nachgerechnet.
