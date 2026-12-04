# Nadal Zombie · Llistat de lliuraments

Aplicació **100% estàtica** pensada per a GitHub Pages. Mostra una vista pública
amb els lliuraments de la pràctica *Nadal Zombie* i inclou un panell
d'administració que llegeix l'Excel dins del navegador i genera el JSON que
alimenta la web.

- **Vista pública:** <https://dlozano1.github.io/nadalzombiellistat/>
- **Administració:** <https://dlozano1.github.io/nadalzombiellistat/admin.html>

## Com funciona

No hi ha servidor ni base de dades. La vista pública llegeix directament el
fitxer [`data/submissions.json`](data/submissions.json).

El panell d'administració:

1. Valida un usuari i una contrasenya **al navegador** (només és una barrera
   visual; vegeu l'avís de seguretat).
2. Llegeix el fitxer `.xlsx` localment amb [SheetJS](https://sheetjs.com/): el
   fitxer no s'envia enlloc.
3. Desa els canvis com a esborrany al `localStorage` del navegador.
4. Permet **descarregar `submissions.json`** o copiar-lo al porta-retalls.

Per publicar els canvis cal substituir `data/submissions.json` al repositori i
fer commit. GitHub Pages reconstrueix el lloc automàticament.

## Actualitzar el llistat

1. Obre `admin.html` i entra-hi.
2. Arrossega el fitxer Excel o selecciona'l.
3. Revisa els noms i les URLs (pots editar-les a la taula).
4. Fes clic a **Descarrega submissions.json**.
5. Substitueix `data/submissions.json` pel fitxer descarregat.
6. Fes commit i push a `main`.

```bash
git add data/submissions.json
git commit -m "data: actualitza els lliuraments"
git push
```

> El botó **Restaura** descarta l'esborrany local i torna a carregar el JSON
> publicat.

## Format de l'Excel

El fitxer ha de ser `.xlsx` i contenir, en algun full, una taula amb:

| Nom i cognoms | URL de la web publicada        |
| ------------- | ------------------------------ |
| Nom, Cognom   | https://usuari.github.io/web/  |

- El lector detecta la fila de capçalera i ignora les files de títol o
  instruccions que hi hagi a sobre.
- Les URLs buides es mostren com a *pendents* a la vista pública.
- Una URL no vàlida es marca en vermell al panell i es converteix en pendent en
  generar el JSON.

## Avís de seguretat

Aquest projecte és estàtic: **el login de l'administració no protegeix res**.
La contrasenya es pot descobrir o saltar fàcilment, i qualsevol persona pot
editar el JSON si té accés al repositori. Serveix únicament per evitar accessos
accidentals. No hi publiquis informació sensible.

## Desenvolupament local

Com que la pàgina fa `fetch()` del JSON, cal servir-la per HTTP (no obrir
l'HTML amb doble clic):

```bash
python -m http.server 8000
```

Després obre <http://localhost:8000/>.

## Estructura

```text
.
├── index.html              # Vista pública
├── admin.html              # Login + panell d'administració
├── styles.css              # Estètica Nadal Zombie
├── app.js                  # Cercador, filtres, iframes, modal, neu
├── admin.js                # Login, lector Excel, esborrany i exportació JSON
├── 404.html                # Pàgina d'error personalitzada
├── data/
│   └── submissions.json    # Llistat publicat (font de veritat)
├── vendor/
│   └── xlsx.full.min.js    # SheetJS per llegir l'Excel al navegador
├── .nojekyll               # Evita el processament de Jekyll a GitHub Pages
└── opencode.json
```

## Publicació

GitHub Pages publica la branca `main` des de l'arrel del repositori. El fitxer
`.nojekyll` assegura que els fitxers se serveixin tal qual. No cal cap workflow
ni compilació.
