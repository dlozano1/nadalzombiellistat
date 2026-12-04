# Nadal Zombie · Llistat de lliuraments

Aplicació web amb una **vista pública** dels lliuraments de la pràctica *Nadal
Zombie* i una **zona d'administració** protegida per contrasenya, des d'on es pot
pujar un fitxer Excel per regenerar el llistat.

## Requisits

- Node.js 18 o superior (provat amb Node 24).

## Arrencada

```bash
npm install
npm start
```

- Vista pública: <http://localhost:3000/>
- Administració: <http://localhost:3000/admin>

Per desenvolupament amb recàrrega automàtica:

```bash
npm run dev
```

## Configuració

Es pot ajustar amb variables d'entorn:

| Variable         | Valor per defecte        | Descripció                                   |
| ---------------- | ------------------------ | -------------------------------------------- |
| `PORT`           | `3000`                   | Port del servidor.                           |
| `HOST`           | `0.0.0.0`                | Interfície d'escolta.                        |
| `ADMIN_USER`     | `David`                  | Usuari de la zona d'administració.           |
| `ADMIN_PASSWORD` | *(definit al servidor)*  | Contrasenya de la zona d'administració.      |
| `SESSION_SECRET` | *(clau generada)*        | Clau HMAC per signar la cookie de sessió.    |

Si no es defineix `SESSION_SECRET`, se'n genera una automàticament i es desa a
`.secrets/session.key` (ignorada per Git).

## Format de l'Excel

El fitxer ha de ser `.xlsx` i contenir, en algun full, una taula amb:

| Nom i cognoms | URL de la web publicada        |
| ------------- | ------------------------------ |
| Nom, Cognom   | https://usuari.github.io/web/  |

- El parser detecta la fila de capçalera i ignora les files de títol o
  instruccions que hi hagi a sobre.
- Les URLs buides es mostren com a *pendents* a la vista pública.
- Pujar un Excel nou substitueix completament el llistat anterior.

## Funcionalitats

- **Vista pública** amb estètica Nadal Zombie, cercador, filtres per estat i
  miniatures en directe de cada web (iframe) amb modal d'ampliació.
- **Panell d'administració** amb pujada d'Excel per *drag & drop*, edició manual
  d'URLs, comprovació d'enllaços des del servidor i opció de buidar el llistat.
- **Persistència** a `data/submissions.json`.
- **Seguretat**: contrasenya validada al servidor, cookie de sessió `HttpOnly`
  signada amb HMAC, protecció bàsica contra CSRF i límit d'intents de login.

## Estructura

```text
.
├── server.js            # API, autenticació, parser d'Excel i fitxers estàtics
├── data/
│   └── submissions.json # Llistat persistent
├── public/
│   ├── index.html       # Vista pública
│   ├── admin.html       # Login i panell d'administració
│   ├── styles.css       # Estètica compartida
│   ├── app.js           # Lògica de la vista pública
│   ├── admin.js         # Lògica del panell
│   └── 404.html
└── PLAN.md
```
