### 1. Ubicació i Stack Tècnic
- **Carpeta del projecte:** `C:\Users\valdi\Desktop\Nadal-Zombie-Showcase`
- **Backend:** Node.js + Express (`server.js`)
  - `multer` (en memòria) per rebre fitxers `.xlsx` des del panell d'administració.
  - `exceljs` per llegir els fulls Excel de manera segura.
  - Sessió autenticada amb cookie `HttpOnly` signada (HMAC-SHA256) i validació de credencials exclusivament al servidor.
- **Persistència:** Fitxer local `data/submissions.json` perquè les dades importades es mantinguin disponibles per a la vista pública encara que es reiniciï el servidor.
- **Frontend:** HTML5, CSS3 i JavaScript natiu servits des de `public/`, sense passos de compilació complexos (execució directa amb `npm start`).

---

### 2. Lectura de l'Excel (`Nadal_Zombie_lliurament.xlsx`)
En inspeccionar el fitxer adjunt, s'ha vist que:
- Les files **1–3** contenen el títol i les instruccions.
- La fila **5** conté les capçaleres (`Nom i cognoms` a la col. A, `URL de la web publicada` a la col. B).
- Les files **6–21** contenen els 16 alumnes (14 amb URL a GitHub Pages —inclosa una amb espai final— i 2 pendents sense URL: Claudi Alberola i Jorge Mas).

El parser:
- Detectarà automàticament la fila de capçaleres (`Nom i cognoms` / `URL...`) per no trencar-se si en un futur l'Excel té més o menys files d'introducció.
- Netejarà espais en blanc inicials/finals de noms i URLs.
- Validarà que les URLs tinguin format `http://` o `https://` segur (evitant esquemes perillosos com `javascript:`).

---

### 3. Autenticació i Zona d'Administració (`/admin`)
- **Accés restringit:** Formulari de login amb validació al servidor per a l'usuari `David` i contrasenya `q1W"e3R$` (sense exposar les credencials al codi del client).
- **Funcionalitats del panell admin:**
  - **Pujada d'Excel (`.xlsx`):** Zona de *drag & drop* o selector de fitxer per pujar el llistat i actualitzar la vista pública a l'instant.
  - **Comprovació d'enllaços:** Botó per verificar des del servidor si cada URL de GitHub Pages respon correctament (`200 OK`, `404`, error de connexió).
  - **Taula de resum:** Llistat amb l'estat de cada alumne, nombre total de webs actives vs. pendents, i possibilitat d'afegir/corregir una URL puntualment o esborrar/reemplaçar el llistat.
  - Botó de tancar sessió (`Logout`) i accés directe a la vista pública.

---

### 4. Vista Pública (`/`) — Estètica Nadal Zombie
- **Disseny temàtic:**
  - Paleta hivernal-infectada: fons fosc carbó/nit gelada, verd tòxic neó, vermell Nadal/sang i detalls en daurat oxidat.
  - Tipografia de títols terror-festius (`Creepster` / `Mountains of Christmas`) combinada amb tipografia neta per als noms i botons.
  - Neu cendrosa animada en segon pla, cintes de quarantena festiva i targetes amb marc "contaminat".
- **Navegació i filtres:**
  - Comptador de lliuraments (Total / Publicades / Pendents).
  - Cercador en temps real per nom d'alumne i filtre per estat (`Tots`, `Amb web`, `Pendents`).
- **Targetes i Vista Preliminar:**
  - **Alumnes amb URL:** Miniatura en viu de la seva web mitjançant un `<iframe>` escalat (`loading="lazy"`, `sandbox`) amb botó **"Ampliar vista prèvia"** (obre un modal gran interactiu per navegar-hi millor) i botó/enllaç directe **"Obrir web ↗"** en una pestanya nova.
  - **Alumnes sense URL:** Targeta temàtica d'estat *"Sense lliurament / Desaparegut al brot"*, mantenint-los visibles al llistat tal com has indicat.

---

### 5. Estructura de Fitxers Prevista
```text
C:\Users\valdi\Desktop\Nadal-Zombie-Showcase\
├── package.json
├── server.js
├── data/
│   └── submissions.json
└── public/
    ├── index.html          # Vista pública Nadal Zombie
    ├── admin.html          # Login i panell d'administració
    ├── styles.css          # Estètica Nadal Zombie compartida
    ├── app.js              # Lògica vista pública, filtres i modal
    └── admin.js            # Lògica login, pujada Excel i gestió
```

---

### 6. Verificació en Implementar
Un cop passat a implementació:
1. Instal·lar dependències (`npm install`) i arrencar el servidor local.
2. Comprovar que `/api/admin/*` rebutja peticions sense sessió i accepta el login amb `David` / `q1W"e3R$`.
3. Pujar `C:\Users\valdi\Desktop\Nadal_Zombie_lliurament.xlsx` al panell admin i verificar la lectura correcta dels 16 alumnes (amb accents catalans i neteja de l'espai sobrant).
4. Obrir la vista pública al navegador per validar l'estètica Nadal Zombie, les miniatures en `iframe`, el modal d'ampliació i les targetes pendents.
