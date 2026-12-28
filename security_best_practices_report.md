# Stabilitäts- und Sicherheitsprüfung

Stand: 11. Oktober 2026 · Commit: `d43cf94` · App: 0.9.4

## Umsetzungsstand

Die Befunde 1–3 wurden anschließend umgesetzt. Änderungen, GitHub-Ursachenanalyse und aktuelle Testnachweise stehen in [SECURITY-FIXES-2026-10-11.md](docs/SECURITY-FIXES-2026-10-11.md). Die folgenden Befunde dokumentieren den Zustand vor diesen Korrekturen; Punkte 4–6 bleiben offen.

## Ergebnis

Sechs konkrete Befunde: eine hoch priorisierte Offenlegung von Freigabe-Tokens und fünf mittlere Risiken für Archivintegrität, konkurrierende Schreibzugriffe, Fehlerbehandlung und Skalierung. Die ersten beiden sollten zuerst behoben werden. Anwendungscode wurde bei dieser Prüfung nicht verändert.

Grundlage ist eine statische Prüfung der Controller, Services, Mapper, Migrationen und zentralen Frontend-Pfade, ergänzt um lokale Tests. Die Backend-Szenarien unten sind aus dem Code abgeleitet, nicht gegen einen laufenden Nextcloud-Server reproduziert. Der verwendete Security-Skill enthält JavaScript-/Vue-Leitlinien; für PHP/Nextcloud enthält er keine spezifischen Referenzregeln.

## Hohe Priorität

### 1. Freigabe-Tokens werden an interne Leser ausgegeben

**Regel:** Geheimnisse nicht in allgemeinen API-Antworten offenlegen. **Schwere:** Hoch.

**Stellen:** `lib/Db/Annotation.php:81`, `lib/Controller/AnnotationApiController.php:95`, `lib/Db/AnnotationMapper.php:18`.

**Beleg:** `jsonSerialize()` enthält `'shareToken' => $this->shareToken`. Die interne Listen-API benötigt nur Leserecht und lädt alle Kommentare der Datei, einschließlich Kommentaren anderer öffentlicher Freigaben.

**Auswirkung:** Ein interner Leser erhält fremde öffentliche Freigabe-Tokens, sobald darüber kommentiert wurde. Bei einem aktiven Link ohne Passwort kann er diesen außerhalb seines Benutzerzugangs weiterverwenden oder weitergeben; ein solcher Link bleibt gegebenenfalls auch nach Entzug seines internen Zugangs nutzbar. Falls der Link stärkere Rechte besitzt, kann der Leser diese übernehmen. Das Token allein umgeht kein zusätzliches Freigabepasswort.

**Vorschlag:** Antwortobjekte nach Zugriffskontext erzeugen und rohe Tokens entfernen. Für die öffentlichen UI-Prüfungen auf Zugehörigkeit genügt z. B. `belongsToCurrentShare`; passende Aktionsrechte können explizit zurückgegeben werden. Die bisherigen Vergleiche in `src/sidebar/sidebarView.ts:302`, `:414` und `:498` entsprechend ersetzen, statt das Feld ersatzlos zu entfernen.

**Regressionstest:** Datei intern nur lesbar freigeben, zusätzlich einen separaten öffentlichen Link anlegen und darüber kommentieren. Die interne Kommentarantwort darf dessen Token an keiner Stelle enthalten; öffentliche Bearbeitung und Löschung mit Receipt müssen weiter funktionieren.

**Einordnung:** Die Bedeutung von Tokens für öffentliche Dateizugriffe ist auch in der [Nextcloud-WebDAV-Dokumentation](https://docs.nextcloud.com/server/stable/developer_manual/client_apis/WebDAV/basic.html) beschrieben. Die konkrete Offenlegung oben folgt aus dem Repository-Code.

## Mittlere Priorität

### 2. Öffentliche Löschung verändert archivierte Reviews

**Regel:** Schreibschutz für archivierte Versionen serverseitig durchsetzen. **Schwere:** Mittel.

**Stelle:** `lib/Controller/PublicAnnotationApiController.php:192–216`.

**Beleg:** `destroy()` prüft Datei, Token und Receipt bzw. Moderationsrecht, ruft anschließend jedoch `delete($id)` ohne Vergleich von `getMediaVersion()` mit der aktuellen Medienversion auf. `update()` im selben Controller und die interne Löschroute führen diesen Vergleich aus.

**Auswirkung:** Nach Austausch einer Datei kann ein Gast mit einem alten Receipt seinen archivierten Kommentar mitsamt Antworten löschen. Auch ein berechtigter öffentlicher Moderator kann mit einer bekannten alten ID das Archiv verändern. Das widerspricht dem dokumentierten schreibgeschützten Archiv.

**Vorschlag:** Vor der Löschung denselben Versionsvergleich wie bei den übrigen Mutationen durchführen und `409 Conflict` zurückgeben. Die Archivregel möglichst zentral für alle Mutationen implementieren.

**Regressionstest:** Kommentar in Version A anlegen, Datei durch Version B ersetzen und alte ID mit gültigem Receipt sowie separat mit Moderationsrechten löschen wollen. Beide Aufrufe müssen 409 liefern und alle Datensätze unverändert lassen.

### 3. Parallele Statuswechsel können gelöschte Kommentare wieder aktivieren

**Regel:** Zustandsübergänge atomar validieren und schreiben. **Schwere:** Mittel.

**Stellen:** `lib/Service/AnnotationService.php:127–143`, `lib/Service/AnnotationService.php:153–165`; vorgezogene Prüfungen in `lib/Controller/AnnotationApiController.php`, Methoden `resolve()` und `reopen()`.

**Beleg:** Der Controller prüft `status !== deleted`; anschließend liest der Service den Datensatz erneut und setzt ohne weitere Zustandsprüfung `accepted` oder `open`.

**Auswirkung:** Request A besteht die Controllerprüfung. Request B löscht den Kommentar. Request A liest anschließend den nun gelöschten Datensatz und aktiviert ihn wieder. Auch eine zusätzliche einfache Serviceprüfung würde ein Rennen zwischen Lesen und Schreiben nicht vollständig beseitigen.

**Vorschlag:** Bedingtes SQL-Update mit erlaubtem Ausgangszustand und Revisionszähler; bei null betroffenen Zeilen einen Konflikt zurückgeben. Alternativ eine Transaktion mit geeigneter Zeilensperre. Löschen, Antworten und Statuswechsel müssen dieselbe Synchronisationsstrategie verwenden.

**Regressionstest:** Zwei unabhängige Datenbankverbindungen mit kontrollierter Reihenfolge zwischen Lesen, Löschen und Statusänderung. Nach erfolgreichem Löschen darf keine konkurrierende Statusänderung den Datensatz reaktivieren. Ergänzend Antworten während einer Root-Löschung prüfen.

### 4. Erstmalige Speicherung des Reviewstatus ist nicht konkurrierungssicher

**Regel:** Gleichzeitiges Anlegen desselben fachlichen Datensatzes behandeln. **Schwere:** Mittel.

**Stellen:** `lib/Service/MediaStatusService.php:13–21,44–45`, `lib/Migration/Version000900Date20261010000000.php:30`.

**Beleg:** `get()` liefert bei fehlender Zeile ein neues Objekt. `save()` wählt danach allein anhand der fehlenden ID `insert()`. Die Tabelle erzwingt einen eindeutigen Schlüssel für `(file_id, media_version)`.

**Auswirkung:** Zwei erste Status-/Editoränderungen können beide einen fehlenden Datensatz sehen. Der zweite Insert verletzt dann den eindeutigen Schlüssel und erzeugt einen Fehler statt eines kontrollierten Konflikts. Der Index verhindert Duplikate, aber der Service behandelt den erwartbaren Konflikt nicht.

**Vorschlag:** Datenbankübergreifend unterstütztes atomisches Anlegen/Upsert oder gezieltes Abfangen des Unique-Konflikts mit erneutem Laden und begrenztem Wiederholungsversuch. Für konkurrierende Änderungen derselben Felder zusätzlich eine erwartete Revision verwenden; keine beliebigen DB-Fehler blind wiederholen.

**Regressionstest:** Status und Editor einer bisher ungespeicherten Medienversion gleichzeitig setzen, auf MariaDB und PostgreSQL. Genau eine Zeile muss entstehen; kein unkontrollierter 500-Fehler.

### 5. Benachrichtigungsfehler können erfolgreiches Speichern als Fehler melden

**Regel:** Optionale Nebenwirkungen dürfen den Speicherausgang nicht verfälschen. **Schwere:** Mittel.

**Stellen:** `lib/Service/MediaAnnotationsNotificationService.php:21,44`, `lib/Service/NotificationRecipientResolver.php:41`, `lib/Controller/PublicAnnotationApiController.php:145–167`.

**Beleg:** Die Ermittlung des Empfängers erfolgt vor dem `try` der Benachrichtigungsmethoden. `latestEditor()` greift dort auf die DB zu, ebenfalls außerhalb des Resolver-`try`. Die Controller rufen Benachrichtigungen erst nach dem Speichern auf.

**Auswirkung:** Scheitert dieser nachgelagerte DB-Zugriff, erhält der Client einen Fehler, obwohl sein Kommentar schon gespeichert wurde. Bei Gästen wird dann das bereits erzeugte Receipt nicht ausgeliefert. Ein Wiederholungsversuch kann einen zweiten Kommentar erzeugen.

**Vorschlag:** Auch die Empfängerermittlung in die Fehlerbehandlung der optionalen Benachrichtigung aufnehmen. Kommentar und Receipt-Hash gemeinsam atomar speichern; für robuste Wiederholungen einen Idempotenzschlüssel vorsehen. Bei höheren Anforderungen Benachrichtigungen über eine transaktionale Outbox zustellen.

**Regressionstest:** Nach erfolgreicher Speicherung einen Fehler bei der Empfängerermittlung simulieren. Die API muss weiterhin den gespeicherten Kommentar und das Receipt ausgeben; der Benachrichtigungsfehler wird protokolliert.

### 6. Ordnerübersicht lädt alle Kommentare statt aggregierter Zähler

**Regel:** Ressourcenverbrauch von Listenendpunkten begrenzen. **Schwere:** Mittel; lastabhängig.

**Stellen:** `lib/Controller/StatusApiController.php:154–162`, `lib/Db/AnnotationMapper.php:18–34,70–93`.

**Beleg:** Für jede Mediendatei lädt `overview()` sämtliche nicht gelöschten Kommentare einschließlich Texten und Zeichnungen, um danach offene Root-Kommentare in PHP zu zählen. Statusabfragen kommen je Datei hinzu. Auch Kommentarlisten besitzen keine Seitengrenze.

**Auswirkung:** Große Projektordner verursachen viele DB-Abfragen und unnötige Datenübertragung zur Anwendung. Große Kommentarverläufe belasten zusätzlich Browser und wiederholte Polling-Abfragen. Ein konkreter Ausfall wurde nicht durch einen Lasttest nachgewiesen.

**Vorschlag:** Offene Root-Kommentare per `COUNT`/`GROUP BY` für die zugänglichen Dateien aggregieren, Statusdaten gesammelt laden und die Ordnerübersicht paginieren. Kommentarlisten über stabile Cursor auf Root-Ebene paginieren und Antworten konsistent zuordnen. Zugriffsprüfungen pro Datei beibehalten.

**Regressionstest:** Große Ordner und lange Kommentarverläufe als Lastfixture; Queryanzahl, Antwortgröße und Laufzeit messen. Aggregierte Ergebnisse müssen dieselben Rechte- und Versionsgrenzen einhalten.

## Bereits vorhandene Schutzmaßnahmen

- Parametrisierte QueryBuilder-Abfragen in den geprüften Mappern.
- Serverseitige Datei- und Freigaberechte; Passwortbindung an die aktuelle Freigabesitzung sowie Ablaufprüfung.
- Öffentliche Schreibratenlimits, Text-/Payloadgrenzen und zufällige, gehasht gespeicherte Lösch-Receipts.
- In den geprüften Frontend-Pfaden keine erkennbare direkte Einschleusung von Kommentartext in HTML. Gefundene `innerHTML`-Zuweisungen sind Leerungen oder feste Markups.
- CSV-Export neutralisiert Formelpräfixe; Polling besitzt Fehler-Backoff und Abbruchbehandlung.

Die dokumentierte Sichtbarkeit interner Kommentare und gelöschter Kommentare ist eine bewusste Produkteigenschaft und wird hier nicht als neue Sicherheitslücke eingeordnet. Ebenso ist browserseitige Receipt-Speicherung Teil des gewählten Gastmodells.

## Validierung und Grenzen

- `npm test` unter der projektspezifischen Node-Version **24.19.0**: **105/105 Tests, 18/18 Dateien bestanden**.
- `npm run typecheck`, `npm run typecheck:e2e`, ESLint mit null erlaubten Warnungen: bestanden (auf lokalem Node 26.11.1).
- PHP-Syntaxprüfung der PHP-Dateien in `lib`, `appinfo`, `templates`, `tests`: bestanden mit PHP 8.5.11.
- Ein vorangegangener direkter Vitest-Lauf unter nicht unterstütztem Node 26 scheiterte in 19 Sidebar-Tests. Der Wiederholungslauf unter der verlangten Version 24.19.0 war vollständig erfolgreich; daraus wird kein Produktfehler abgeleitet.
- Backend-Unit-/Integrationstests und Browser-E2E nicht ausgeführt: Docker-Daemon nicht erreichbar; PHP-Tests benötigen den Nextcloud-Testbootstrap.
- `npm audit --omit=dev` konnte wegen `ENOTFOUND registry.npmjs.org` keine Advisories abrufen. Deshalb keine Aussage über aktuelle bekannte Abhängigkeitslücken.
- Keine Prüfung einer produktiven Instanz, ihrer Header, Reverse-Proxy-Regeln oder tatsächlichen Last; keine vollständige Penetrationsprüfung.

## Empfohlene Umsetzung

1. Token-Offenlegung schließen und Archivschutz beim öffentlichen Löschen ergänzen, jeweils mit gezielten API-Regressionstests.
2. Atomare Zustandswechsel und konkurrierungssicheres Anlegen des Reviewstatus implementieren; mit mehreren DB-Verbindungen testen.
3. Speichererfolg von Benachrichtigungsfehlern entkoppeln und Kommentar-/Receipt-Speicherung absichern.
4. Listenabfragen aggregieren und paginieren; danach Lastmessung sowie den vorgesehenen Nextcloud-33/34-Testlauf durchführen.
