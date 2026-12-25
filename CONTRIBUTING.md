# Mitmachen

Schön, dass du helfen willst! Es gibt drei Wege, vom einfachsten zum technischsten. Für alle brauchst
du ein kostenloses Konto bei GitHub, denn Beiträge sind öffentlich.

**Bitte nie einfügen:** Beträge, Buchungen, IBANs, E-Mail-Adressen, Namen von Privatpersonen (auch
nicht deine Vermieterin) und keine echte Zeile aus deinem Kontoauszug.

## 1. In der App (am einfachsten)

**Händler:** Links unten auf **Feedback → Händler vorschlagen**. Klarwert zeigt deine eigenen und
angepassten Händler, du wählst aus und klickst auf „Auf GitHub vorschlagen“. Denselben Dialog findest
du unter **Kategorien → Händler** im Menü „⋯“ als „Eigene Händler vorschlagen“.

**Bank:** Links unten auf **Feedback → Bankdatei vorschlagen** und eine Datei wählen, die du bei
deiner Bank heruntergeladen hast. Klarwert liest nur die Namen der Spalten und erfindet die
Beispielzeile selbst. Deine Buchungen bleiben auf deinem Computer.

In beiden Fällen öffnet sich GitHub mit einem fertigen Text. Du siehst alles noch einmal und schickst
es selbst ab.

## 2. Mit einem Formular

[Formular öffnen](https://github.com/Klarwert/Klarwert-Community-Rules/issues/new/choose), „Händler
vorschlagen“ oder „Bank vorschlagen“ wählen und ausfüllen.

## 3. Mit einer eigenen Änderung (Pull Request)

Für alle, die GitHub kennen. In der App führt „Direkt als Änderung einreichen“ zu einer fertig
ausgefüllten Datei. Von Hand geht es so:

Ein Händler ist eine Datei `merchants/<kurzname>.json`, zum Beispiel
[`merchants/rewe.json`](merchants/rewe.json):

```json
{
  "canonical_name": "mein_haendler",
  "display_name": "Mein Händler",
  "default_category_template_key": "lebenshaltung.lebensmittel_getraenke",
  "status": "active",
  "aliases": [{ "type": "name_fuzzy", "value": "mein haendler" }]
}
```

- `canonical_name` ist gleich dem Dateinamen: Kleinbuchstaben, Ziffern und Unterstriche. Bringt die
  App den Händler schon mit, muss es derselbe Kurzname sein, sonst gibt es ihn doppelt.
- `default_category_template_key` steht in [`schema/category-keys.json`](schema/category-keys.json).
  `null` ist für Dienste wie PayPal, hinter denen alles stecken kann.
- `aliases` sind die Schreibweisen auf dem Kontoauszug, Groß- und Kleinschreibung ist egal:

  | `type` | passt, wenn | wofür |
  |---|---|---|
  | `name_fuzzy` | der Name als ganzes Wort vorkommt | der Normalfall |
  | `name_exact` | dort genau dieser Name steht | alltägliche Wörter wie „Star“ oder „Otto“ |
  | `regex` | das Suchmuster passt | nur, wenn es anders nicht geht |

Ein Bankformat ist eine Datei in [`bank-profiles/`](bank-profiles/). Nimm eine vorhandene als Vorlage.
Alle Felder erklären die Dateien in [`schema/`](schema/).

Danach prüfen (braucht [Node.js](https://nodejs.org) ab Version 20) und einen Pull Request gegen
`main` öffnen:

```bash
npm ci
npm test
```

## Was danach passiert

Eine automatische Prüfung läuft, dann liest ein Mensch deinen Beitrag. Übernommen wird nichts von
selbst. In die Apps kommt er mit der nächsten Freigabe.

Bankformate prüfen wir besonders gründlich, denn vertauschte Spalten oder ein falsches Komma würden
Beträge verfälschen.

---

## Für Betreuende

### Beitrag übernehmen

```bash
gh issue view 12 --json body --jq .body | node scripts/from-issue.mjs
```

Das Skript liest den Text aus der App oder dem Händler-Formular, prüft ihn und legt die Dateien an.
Eine angehängte Datei übergibst du mit ihrem Pfad: `node scripts/from-issue.mjs <Datei>`. Danach mit
`git diff` ansehen, auf einem eigenen Branch committen und als Pull Request öffnen. Das Bank-Formular
überträgst du von Hand.

Worauf achten: Ist es wirklich ein Händler und keine Privatperson? Stimmt die Kategorie für die
meisten? Ist der Name zu alltäglich für `name_fuzzy`? Bringt die App ihn schon unter einem anderen
Kurznamen mit?

### Freigeben

1. Auf GitHub **Actions → Freigeben → Run workflow** (Branch `main`).
2. Der Ablauf prüft, baut und schreibt nach `stable`. Die Zusammenfassung zeigt, was neu, geändert
   und zurückgezogen ist.

Die Apps finden den neuen Stand nach wenigen Minuten.

### Fehler zurücknehmen

Auf `main` korrigieren und neu freigeben. **Nie eine Datei löschen**, denn wer den Eintrag schon hat,
behält ihn dann. Zum Zurückziehen `"status": "deprecated"` setzen, die App schaltet den Händler dann
ab. Fehlt ein Eintrag, bricht die Freigabe mit einem Hinweis ab. Ein Bankformat lässt sich in der App
nicht zurückziehen, hier hilft nur eine korrigierte Fassung unter demselben Namen.

### `dist/` auf `main`

Diese beiden Dateien lesen nur noch die Versionen 0.1.x. Neuere Apps nehmen `stable`. Von selbst
ändert sich hier nichts mehr, wer mag, frischt sie mit `npm run build` auf.
