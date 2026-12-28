# Lokale Integration und Prüfung – 26.10.2026

Die lange Matrix wurde auf Wunsch beendet. Es gibt keine vollständige Full-Freigabe.

## Integrierter Stand

- `origin/master` war bereits aktuell.
- `feature/review-24102026` wurde ohne Konflikte in `master` integriert.
- `feature/orphaned-annotation-cleanup` wurde ohne Konflikte integriert. `fix/orphaned-annotations` zeigt auf denselben Commit `3f31e3b` und ist damit ebenfalls enthalten.
- Alle Änderungen bleiben lokal; kein Push wurde ausgeführt.

## Behobene Fehler

Mit den Branches integriert:

- Öffentliche Löschrechte gingen durch ein zusätzlich mitgesendetes Receipt verloren.
- Fehlende ETags verursachten unkontrollierte Fehler statt einer kontrollierten Konfliktantwort.
- Die Ordnerübersicht lud Kommentare pro Datei einzeln; die Zählung erfolgt jetzt gesammelt.
- CSV-Antworten ohne eigenen Zeitstempel übernahmen den Thread-Zeitstempel nicht.
- Verwaiste Annotationen und Medienstatus waren nicht gezielt erkennbar bzw. aufräumbar; dafür gibt es jetzt Service, Repair-Bericht und OCC-Kommando mit Dry-Run.

Bei der lokalen Prüfung behoben:

- Zu knappe Gesamtbudgets für Polling-/Entwurfserhalt und Passwortwechsel: gezielt auf 90 Sekunden gesetzt.
- Der Freigabe-Test wartete auf DOMContentLoaded statt auf die benötigte Sidebar und den Freigabestatus. Die konkreten UI-Prüfungen bleiben erhalten.
- Der Browser-Runner brach beim ersten fehlerhaften Browserfall ab. Er sammelt jetzt die Ergebnisse aller gewählten Engines und URL-Pfade, bevor die Phase fehlschlägt.
- Native Firefox-Starts scheitern auf diesem Mac an Sandbox-/Grafikproblemen. Ein optionaler lokaler Docker-Firefox ist dokumentiert und erfolgreich geprüft. Chromium und WebKit bleiben nativ; Linux-ARM-Chromium kann die H.264-Fixtures nicht decodieren.

## Neuer kurzer Standard

`npm run test:local` oder `make test` führt die lokale Alltagsprüfung aus. Gemessene Laufzeit dieses Rechners: **13,7 Sekunden**, erfolgreich.

Enthalten sind 119 Frontend-Tests, sieben Tooling-Tests, beide Typechecks, ESLint, Stylelint und die Syntaxprüfung von 54 PHP-Dateien. Docker, Browsermatrix, Paketbau und Upgrades gehören nicht zum lokalen Standard. Die langen Profile bleiben explizite Befehle; sie wurden hier nicht erneut gestartet.

## Bereits erhobene Ergebnisse

- Produktionsbuild, Paketprüfung und reproduzierbare Archive: erfolgreich.
- Backend NC33/NC34, jeweils PHP 8.2/8.3/8.4/8.5 × SQLite/MariaDB/PostgreSQL: alle 24 Kombinationen erfolgreich, insgesamt 1.440 Testausführungen. Der NC34-Lauf entstand vor den späteren Änderungen an Testkonfiguration und E2E-Tests; PHP-Anwendungscode und PHP-Tests blieben seit dem Merge unverändert.
- Letzter großer Browserlauf auf `678efd8`: sechs vollständige Browser/Pfad-Kombinationen für NC33, 152 bestanden, zwei Fehler und zwei erwartete iPhone-Vollbild-Skips. Firefox/Root, WebKit/Root, Mobile Chromium/Root, Mobile WebKit/Root und Chromium/Subpath sind grün. Firefox/Subpath war beim Abbruch noch nicht vollständig abgeschlossen.
- NC34-Browsermatrix und Upgrade-Prüfungen wurden im abschließenden Lauf nicht mehr ausgeführt.

## Offen

Im letzten NC33-Chromium/Root-Lauf traten während einer starken Systemlastspitze zwei Abbrüche auf:

1. „only authenticated team members can approve a version“: Nextcloud-Viewer erschien nicht innerhalb des Zeitlimits.
2. „opens a media file and switches sidebar to Annotations“: Timeout beim Laden der Login-Seite im Worker-Setup.

Beide Szenarien bestanden in anderen lokalen Durchläufen. Das spricht für lastabhängige Instabilität; ein fehlerfreier abschließender Wiederholungslauf ist damit nicht nachgewiesen. Die vollständige Matrix wird daher ausdrücklich nicht als grün bewertet.

Die Matrixprozesse und ihre temporären Container/Volumes wurden beendet bzw. entfernt. Bereits vorhandene Preview-Daten und andere Anwendungen wurden nicht verändert.

## Nachweise

Die ausführlichen, nicht versionierten Ergebnisse liegen unter `build/`:

- `local-quick-final.log`
- `full-phase-status.txt`
- `full-browser-final-nc33.log`
- `acceptance/full/browser-nc33/nc33-browser/`
- `acceptance/full/backend-nc33/nc33-php/results.json`
- `diagnostics/first-matrix/backend-nc34/nc34-php/results.json`

Für den manuellen lokalen Start siehe `docs/LOCAL-PREVIEW.md`. Das gebaute App-Paket liegt unter `build/deploy/nextcloud-media-annotations.zip`.
