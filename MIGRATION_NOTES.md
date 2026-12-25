# Notizen zu Umstellungen

## Dezember 2026: `stable` statt `main`

Bis Version 0.1.x hat die App `dist/` von `main` geladen, und ein Bot hat die Dateien dort nach jeder
Änderung neu gebaut. Ab 0.2.0 liest sie nur den Branch `stable`, den der Ablauf „Freigeben“ schreibt.
Der Bot ist weg, `main` lässt sich dadurch vollständig schützen. `dist/` bleibt auf `main` liegen,
damit ältere Versionen weiter etwas finden.

Die 16 vorhandenen Händler haben jetzt dieselben Kategorien und Schreibweisen wie die Liste, die die
App mitbringt. Vorher hätte ein Update „ALDI Markt Berlin“ wieder unbekannt gemacht, denn ein Eintrag
von hier ersetzt den mitgelieferten vollständig. Dazu kommt der genaue Name (`name_exact`), damit
„ALDI“ allein nicht bei ALDI TALK landet. Telekom und Vodafone stehen wie in der App unter Handy statt
Festnetz und Internet.

## August 2026: Kategorien aus der alten Vorlage

Die ersten Händler kamen aus `Klarwert/community-repo-template`. Keiner der Kategorie-Schlüssel dort
(z. B. `freizeit.shopping`) passte zur App, sie hätte die Händler ohne Kategorie angelegt, ohne etwas
zu melden. Seitdem prüft `npm run validate` jeden Schlüssel gegen
[`schema/category-keys.json`](schema/category-keys.json).
