INVESTOR TRACKER - VERSIONE CORRETTA

Questa è la versione protetta con API Vercel.
La cartella api è necessaria: serve per non esporre la Master Key JSONBin e per far vedere a ogni investitore solo i propri dati.

STRUTTURA DA CARICARE NELLA ROOT DI GITHUB:

index.html
manifest.webmanifest
icon-192.png
icon-512.png
apple-touch-icon.png
logo.png
package.json
api/
  _shared.js
  login.js
  data.js
  action.js

NON caricare lo zip dentro GitHub.
Devi estrarre lo zip e caricare il contenuto.

VARIABILI VERCEL DA INSERIRE:

JSONBIN_BIN_ID=6a4ac123f5f4af5e2963a5b1
JSONBIN_MASTER_KEY=incolla_la_tua_X_MASTER_KEY
ADMIN_USERNAME=Andrea
ADMIN_PASSWORD=p@ssw0rd
ADMIN_NAME=EL RAIS MAESTRO ADMIN RE DITTATORE SUPREMO
SESSION_SECRET=metti_una_frase_lunga_casuale

LOGIN ADMIN:

Andrea
p@ssw0rd

NOTE:
- Gli investitori si creano direttamente dall'app.
- Ogni investitore vede solo i propri progetti e i propri importi.
- L'admin vede tutto.
- Il logo corretto è già integrato come icona app, Apple icon e favicon.
