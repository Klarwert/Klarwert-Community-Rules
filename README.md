# Klarwert Community Rules

Gemeinsam gepflegte Händler und Bankformate für [Klarwert](https://github.com/Klarwert/Klarwert), das
Haushaltsbuch, das auf deinem eigenen Computer bleibt.

| Was | Ordner | Wozu |
|---|---|---|
| Händler | [`merchants/`](merchants/) | „REWE Markt“ landet von selbst bei Lebensmittel und Getränke. |
| Bankformate | [`bank-profiles/`](bank-profiles/) | Klarwert weiß, welche Spalte im Kontoauszug deiner Bank was bedeutet. |

## Mitmachen

Du musst dafür nicht programmieren. Am einfachsten geht es direkt in der App: **Feedback → Händler
vorschlagen** oder **Feedback → Bankdatei vorschlagen**. Alternativ gibt es hier
[zwei kurze Formulare](https://github.com/Klarwert/Klarwert-Community-Rules/issues/new/choose).

Alles Weitere steht in [CONTRIBUTING.md](CONTRIBUTING.md).

## Was geteilt wird, und was nie

Geteilt werden nur Namen von Händlern mit ihrer Kategorie und der Aufbau von Bankdateien. Nie
hierher gehören Beträge, Buchungen, IBANs, E-Mail-Adressen und Namen von Privatpersonen. Eine
automatische Prüfung lehnt vieles davon ab, und jeden Beitrag liest vorher ein Mensch.

## So kommen die Daten in die App

In Klarwert unter **Einstellungen → Daten & App → Händler und Bankformate der Community** auf
„Suchen“ klicken. Wer dort „Updates von selbst suchen“ einschaltet, bekommt Neues einmal pro Woche.
Die App lädt dabei nur zwei Dateien herunter und überträgt nichts über dich. Was du selbst angepasst
hast, bleibt unverändert.

Die App liest ausschließlich den Branch `stable`. Dorthin kommt nur, was geprüft und von einem
Menschen freigegeben wurde. Änderungen auf `main` erreichen noch niemanden.

## Warum hier nur wenige Händler stehen

Klarwert bringt über 400 Händler schon mit
([Liste](https://github.com/Klarwert/Klarwert/blob/main/src/db/seedMerchants.ts)). Hier steht, was
seit der letzten Version dazugekommen oder besser geworden ist. Eine Kopie der ganzen Liste wäre
schädlich: Ein Eintrag von hier ersetzt den mitgelieferten, eine alte Kopie würde also spätere
Verbesserungen in der App wieder überschreiben.

## Lizenz

Alle Daten stehen unter [CC0 1.0](LICENSE). Du darfst sie ohne Bedingungen verwenden, verändern und
weitergeben. Mit deinem Beitrag stimmst du dem zu.
