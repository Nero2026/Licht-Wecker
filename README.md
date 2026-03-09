# Licht-Wecker

Webapp plus Cloudflare-Worker fuer einen einfachen Licht-Wecker. Die App setzt genau eine Uhrzeit. Der Worker speichert sie und schaltet den vorhandenen `test-shelly` beim naechsten passenden Zeitpunkt ein.

## Aufbau

- `index.html`, `style.css`, `app.js`: mobile Webapp fuer das Handy
- `cloudflare-worker/`: Scheduler-API mit KV-Speicher und Cron-Job

## So funktioniert es

1. Auf dem Handy die Webapp oeffnen.
2. Uhrzeit setzen und speichern.
3. Der Worker berechnet den naechsten Zeitpunkt in `Europe/Zurich`.
4. Ein Cloudflare-Cron prueft jede Minute den Alarm.
5. Sobald die Zeit erreicht ist, ruft der Worker den vorhandenen Shelly-Proxy auf:
   `https://beleuchtung-secure-worker.remo-bossart.workers.dev/api/test-shelly/on`
6. Danach wird der Alarm automatisch deaktiviert.

## Frontend lokal testen

Eine einfache statische Vorschau reicht, zum Beispiel mit VS Code Live Server oder einem anderen kleinen Webserver. Wichtig: In `app.js` muss `API_BASE` auf die spaetere Worker-URL zeigen.

## Cloudflare Worker einrichten

1. In Cloudflare ein KV Namespace anlegen.
2. `cloudflare-worker/wrangler.toml.example` nach `cloudflare-worker/wrangler.toml` kopieren.
3. In `wrangler.toml` die echte KV-ID und deine GitHub-Pages-Origin eintragen.
4. Deployen:

```powershell
cd cloudflare-worker
npx wrangler deploy
```

## GitHub Pages

1. Dieses Projekt in ein GitHub-Repo pushen.
2. GitHub Pages fuer den Repo-Root aktivieren.
3. In `app.js` den Platzhalter bei `API_BASE` durch deine Worker-URL ersetzen.
4. Im Worker `ALLOWED_ORIGIN` auf deine GitHub-Pages-URL setzen, zum Beispiel:
   `https://deinname.github.io`

## Hinweise

- Der Alarm ist absichtlich einfach: genau eine Uhrzeit, genau ein naechster Lauf.
- Die Webapp selbst muss nicht offen bleiben. Der Cloudflare-Worker uebernimmt das Schalten.
- Wenn du spaeter mehrere Wecker oder einen Ein/Aus-Zeitraum willst, kann das auf dieser Basis erweitert werden.
