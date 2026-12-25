# Sicherheit

## Eine Schwachstelle melden

Bitte nicht öffentlich, sondern über **Security → Report a vulnerability** in diesem Repository. Das
sehen nur die Betreuenden. Dazu gehören zum Beispiel ein Suchmuster, das die Prüfung umgeht, oder ein
Weg, ungeprüfte Daten nach `stable` zu bringen.

Es gilt immer nur der Stand auf `stable`. Fehler beheben wir mit einer neuen Freigabe.

## Was hier passieren könnte, und was davor schützt

Das Repository enthält nur Daten, keinen Code, den die App ausführt. Ein schlechter Eintrag könnte
Buchungen falsch einordnen, aber keine Beträge ändern und nichts auslesen.

| Risiko | Schutz |
|---|---|
| Ungeprüfte Daten gelangen in die Apps | Die App liest nur `stable`. Dorthin schreibt nur der Ablauf „Freigeben“, und den startet immer ein Mensch. |
| Ein Suchmuster friert die App ein | Nur einfache Muster sind erlaubt: keine Wiederholung von Gruppen, keine Rückverweise, wenige Wiederholungen. Die App prüft beim Laden noch einmal. |
| Ein Beitrag schleust Befehle ein | Kein Ablauf verarbeitet Texte aus Issues oder Titel von Pull Requests. `scripts/from-issue.mjs` läuft nur bei Betreuenden, liest den Text als Daten und schreibt nur geprüfte Einträge. |
| Ein Pull Request verändert das Repository | Die Prüfung läuft nur mit Leserechten. Schreiben darf allein der Schritt, der freigibt. |
| Fremder Code in den Abläufen | Alle Actions sind auf einen festen Commit gesetzt, Installationsskripte von npm-Paketen sind aus. |
| Persönliche Daten werden veröffentlicht | IBANs, E-Mail-Adressen und lange Nummern lehnt die Prüfung ab, in Beispielzeilen jede IBAN mit richtiger Prüfziffer. Namen von Personen erkennt sie nicht, darauf achtet der Mensch. |
| Ein Bankformat verfälscht Beträge | Beispielzeile, Datum und Zahlenformat müssen zusammenpassen, dazu kommt immer eine Prüfung von Hand. |
