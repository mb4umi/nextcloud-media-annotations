# Nextcloud 35 — Anpassungen für diese App (Research)

**Aktueller Stand (2026-11-15):** Die deklarierte Kompatibilität reicht jetzt bis NC35; siehe [Verifikation auf dem aktuellen Hauptbranch](NC35-VALIDATION-2026-11-15.md). PHP 8.2 bleibt für NC33/NC34 erlaubt; NC35 verlangt selbst mindestens PHP 8.3. Die folgenden Preview- und Research-Notizen sind historisch, einschließlich ihrer noch offenen Prüfpunkte. Die automatisierte CI-Matrix bleibt NC33/NC34.

## Lokale Preview — 2026-10-26

- Persistente Docker-Preview `ma-nc35-preview` mit offiziellem, fest versioniertem `nextcloud:35.0.2-apache`, eigener MariaDB und eigenem Datenvolume.
- URL: `http://localhost:18090`; Demo: `demo / Demo-NC35-2026`; Admin: `admin / admin`.
- Start/Wiederverwendung: `NC_VERSION=35 NC_PREVIEW_FORCE_APP=1 bash scripts/ci/start-preview.sh`.
- Serverstatus 35.0.2, abgeschlossene Installation ohne Wartungsmodus/pending Upgrade, App 0.9.4 aktiviert. Admin-Anmeldung und Media-Annotations-Einstellungsseite funktionieren; Bild und Video sind für den Demo-Nutzer vorhanden.
- Ein automatischer Check mit dem bisherigen Checkbox-Rollen-Selektor fand das Steuerelement nicht. Die anschließende Seiten- und Screenshot-Prüfung bestätigt die vorhandene Rubrik und den aktivierten Schalter. Daraus wird keine vollständige automatisierte NC35-Abnahme abgeleitet.
- Die App wird hier ausdrücklich zur lokalen Erprobung mit `--force` aktiviert. Veröffentlichte Kompatibilität und CI-Matrix bleiben NC33/NC34. Die folgenden Research-Aussagen sind keine zusätzliche Zertifizierung.

Details und Container-Lebenszyklus: [LOCAL-PREVIEW.md](LOCAL-PREVIEW.md). Die vorhandenen NC33-/NC34-Previews und ihre Daten wurden dafür nicht verändert.

---

*Forschung, Stand 2026-10-24. Quellen: Nextcloud Developer Manual (Critical changes / New / Deprecations
für 35), `nextcloud/viewer@stable35`, `nextcloud/server` Release Notes.*

Kurzfassung: **Die App ist kaum betroffen.** Sie nutzt keine der entfernten APIs. Der einzige
zwingende Eingriff ist die Versionsdeklaration (`info.xml`) plus die CI-Matrix.

---

## 1. Pflicht — muss angepasst werden

### 1.1 PHP 8.2 fällt weg
Nextcloud 35 unterstützt PHP 8.2 nicht mehr, Mindestversion ist **8.3**
(aktuelle NC-35-Builds: 8.3 / 8.4 / 8.5).

- `appinfo/info.xml`: `<php min-version="8.2"/>` → **8.3**
- `scripts/ci/nextcloud-versions.json`: neuer Eintrag `"35"` mit `"php": ["8.3","8.4","8.5"]` — **8.2 streichen**

### 1.2 Nextcloud-Versionsbereich
`appinfo/info.xml` deklariert aktuell:

```xml
<nextcloud min-version="33" max-version="34"/>
```

→ `max-version="35"` (min-version bleibt 33, wenn ältere NC weiter unterstützt werden sollen).
Ohne diese Änderung lässt NC 35 die App nicht installieren.

---

## 2. Geprüft — kein Eingriff nötig

| NC-35-Änderung | Status in dieser App |
|---|---|
| Globale JS-Aliasse entfernt (`oc_appswebroots`, `oc_config`, `oc_current_user`, `oc_debug`, `oc_defaults`, `oc_isadmin`, `oc_requesttoken`, `oc_webroot`, `OCDialogs`) | **nicht verwendet** |
| Globale Bibliotheken entfernt (`_`/underscore, `Clipboard`, `ClipboardJS`, `dav`, `moment`) | **nicht verwendet** |
| Symfony Console 6 → 7: `execute()` braucht `: int` | **keine** occ-Commands vorhanden |
| DBAL: `Type::lookupName()` → `$column->getType()->getName()`, `Column::setOptions()` / `setType()` aus der Public API entfernt | **kein DBAL** — die Migrationen nutzen keine Doctrine-Typen; das einzige `setType`-Vorkommen ist `$event->setType(Application::APP_ID)` (Activity-Event, nichts mit DBAL zu tun) |
| `\OCP\IPreview::registerProvider` entfernt | **nicht verwendet** |
| `\OCP\Remote\*` (ICredentials, IInstance, IUser, …) entfernt | **nicht verwendet** |
| `IRootFolder` implementiert `OC\Hooks\Emitter` nicht mehr | **keine** Hooks verwendet |
| `OCP\Collaboration\AutoComplete\AutoCompleteEvent` entfernt | **nicht verwendet** |
| `phpseclib` 2 → 3 (`\phpseclib3`) | **nicht verwendet** |

Die App hängt ausschließlich an `@nextcloud/{axios,event-bus,files,l10n,paths,router,sharing}` —
keines davon ist von den Entfernungen betroffen.

---

## 3. Datenbank-Matrix (CI)

NC 35 fällt zurück auf:

- **MariaDB 10.6** → Mindestversion jetzt **10.11 LTS**
- **MySQL 8.0** → Mindestversion jetzt **8.4 LTS**

Neu unterstützt: **MariaDB 12.3** und **MySQL 9.7**.

Zwei Hinweise fürs Testen:

- **MariaDB 12+** parst `GROUP BY` strenger. Konstrukte wie
  `SELECT a, CAST(b AS CHAR) AS b FROM t GROUP BY a, CAST(b AS CHAR)` brechen, weil das
  `GROUP BY` auf den Alias `b` verweist. Gegenmaßnahme laut Doku: Subquery.
  *Für diese App unkritisch* — die neue `countOpenRootsByFileIds`-Query gruppelt über
  Spalten, nicht über Aliase.
- **MySQL 9+** deprecatet MD5. → `OCP\DB\QueryBuilder\IFunctionBuilder::md5` ist in NC 35
  deprecated. Diese App nutzt `md5()` nicht.

---

## 4. Viewer-Integrationsfläche (das eigentliche Risiko)

Diese App hängt an vier Viewer-Selektoren (`src/overlays/overlayViewerDom.ts`):

| Selektor | Vorkommen im Code | NC 35 (`viewer@stable35`) |
|---|---|---|
| `.viewer__file--active` | 15 | **weiterhin vorhanden** (`src/views/Viewer.vue:152`) |
| `#viewer` | 12 | **weiterhin vorhanden** |
| `.viewer__file` | 10 | **weiterhin vorhanden** |
| `img.viewer__content` | 4 | **weiterhin vorhanden** |

**Kein Bruch.** Neu in NC 35 ist eine zusätzliche Wrapper-Ebene:

```html
<div class="viewer__file-wrapper">           <!-- NEU -->
  <component class="viewer__file viewer__file--active" ... />
</div>
```

Die App hängt am **inneren** Element (`.viewer__file--active`) und hängt ihren Canvas-Host als
Kind daran — das bleibt gleich. Weiterhin neu: `viewer__file-wrapper--hidden` (Preloading von
prev/next) und `viewer__hidden-fullscreen`.

Empfehlung: die CI-Matrix auf NC 35 fahren (Plattenplatz ist wieder da), um das Empfehlungen-Overlay
und die Fullscreen-Re-Parenting-Pfade gegen den echten Viewer-35-DOM zu prüfen. Das ist
Verifikation, kein Code-Eingriff.

---

## 5. Neue APIs — Chancen, keine Pflicht

- **`\OCP\Migration\IRepairStepExpensive`** (neu): Post-Migration-Repair-Schritte können als
  *expensive* markiert werden — sie laufen nur, wenn der Admin sie explizit anstößt.
  Relevant für `lib/Migration/Version000900Date20261010000000.php`, dessen Docblock von
  „preserve existing reviews against the file content present during upgrade“ spricht und der
  beim Storage-unavailable übersprungen wird. Bewertet: **sinnvoll, aber kein Fix.**
- **`\OCP\DB\QueryBuilder\ITypedQueryBuilder`** über `IDBConnection::getTypedQueryBuilder`
  (neu): typ-sichere Queries. Optional.
- **Attribut-basierte occ-Commands** (neu): ersetzt `OC\Core\Command\Base`. Optional;
  diese App hat ohnehin keine Commands.
- **TaskProcessing-Streaming**: irrelevant für diese App.

---

## 6. Offen / zu verifizieren

1. **CI-Matrix auf NC 35 fahren** — `scripts/ci/run-php-matrix.sh` mit einem `"35"`-Eintrag.
   Lokal stand PHPUnit zuletzt bei `OK (40 tests, 236 assertions)`; NC 34/35 ist ungeprüft.
2. **`info.xml` anpassen** (1.1 + 1.2) — ohne `max-version="35"` blockiert NC 35 die Installation.
3. **Viewer-35-DOM-Test** — die vier Selektoren sind stabil, aber die neue Wrapper-Ebene sollte
   gegen den echten Viewer geprüft werden (Punkt 4).
