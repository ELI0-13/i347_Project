# Démarches — conteneurisation de Flatlined (M347)

Document pour Daniel, Elio et Esteban. Il décrit ce qui a été fait sur la branche `cursor/conteneurisation-m347-67c2`, à partir de `WEBSITE` (`caff73a`), pour pouvoir l'expliquer en classe. Les commandes ont été exécutées sur une VM Linux avec Docker 29.1.3. Sur le PC de la prof (Windows 11, Docker Desktop), les mêmes commandes s'utilisent ; en PowerShell il faut écrire `curl.exe`.

## 1. Ce qu'on a lu avant de toucher au code

- La consigne (`consigne`, 12 pages). Option bonus : **docker-compose, sans build multi-stage**. Deux environnements, différences **visibles**, README qui dit comment les vérifier, images maison sur Docker Hub (une repo par service, tags = environnements). Les images officielles (`nginx`, `node`) ne sont pas republiées. Le code de l'application n'est pas noté.
- La charte du groupe : Phaser, nginx, API Node, environnements test et prod, différences « leaderboard live/offline » et « panneau admin/cheat en test ». MySQL est écrit dans la charte ; on ne l'a pas ajouté (voir §3).
- Le guide `Guide_conteneurisation_Flatlined.md`. Il a servi de plan. Plusieurs points ont été revérifiés et corrigés (§2).

## 2. Ce que le code de `WEBSITE` fait vraiment

| Sujet | Constat |
|---|---|
| Front | Phaser 3 + TypeScript + Vite. `npm run dev` = port 5173. `npm run build` = `tsc` puis `vite build` puis `scripts/setup-dist-assets.mjs`. |
| API | Déjà là, en **Node pur** (`node:http`), pas Express. Fichiers `scripts/account-api.mjs`, `leaderboard-api.mjs`, `pvp-api.mjs` (WebSocket `ws`), `mailer.mjs`. `scripts/serve.mjs` sert **à la fois** `dist/` et l'API (port 4173). En `npm run dev`, Vite charge l'API dans le même process. |
| Données | Pas de MySQL. `FLATLINED_DATA_DIR` (sinon `~/.flatlined-data`). Au premier lancement, `data/leaderboard.json` du dépôt est copié dans ce dossier. `GET /api/leaderboard/health` renvoie `{ "ok": true }`. Le client (`checkLeaderboardOnline`) affiche « Leaderboard offline » si la réponse n'est pas OK. |
| Console | `src/ui/AdminConsole.ts`, ouverte par **8+9** ou pavé **5+6**, branchée dans `GameScene`, `RoguelikeScene`, `SurvivorScene`. L'accès passe par `AdminAccessService` (compte admin). Bouton ADMIN du menu : `MenuAdminButton` / `MenuAdminPanel`. Routes `/api/admin/*` dans `leaderboard-api.mjs`. |
| Musiques du jeu | Deux pistes built-in dans `SongRegistry.ts` : `Samurai - TBO.wav`, `Cyberpsychosis - TBO.mp3`. Effets dans `public/assets/audio/Gun` et `Misc`. |
| Musiques de test | Deux autres pistes TBO (`Corgi`, `The Dead Don't Dice`), listées dans `src/data/example-imports/*.json` et assemblées par `bundledExampleImports.ts`. Présentes en **dev** seulement. |
| Taille | `public/assets/audio` ≈ 494 Mo. `dist/` versionné ≈ 400 Mo (doublon, **avec** les flac). `assets/` à la racine ≈ 100 Mo (ancien dossier, Vite ne le sert pas). |

Corrections par rapport au guide :

- Le guide proposait de **supprimer** les flac pour alléger. Ici la différence demandée est l'inverse : **dev les contient, prod ne les contient pas**.
- Le guide laissait la console dans le JavaScript prod et affichait « No admin access ». La demande est qu'elle soit **absente** en prod, côté jeu **et** côté routes `/api/admin`.
- Le guide rangeait le jeu dans un dossier `app/` d'un autre dépôt. Ici les fichiers Docker sont à la **racine de Flatlined**, pour que `docker compose` marche sur cette branche. La copie vers `ELI0-13/i347_Project` est un script à part (`scripts/export-vers-groupe.mjs`).
- `data/leaderboard.json` est bien dans git (le `.gitignore` le cite, mais le fichier avait déjà été commité : Git le suit encore). Le premier démarrage de l'API s'en sert comme graine.

## 3. Décisions

1. **Quatre images maison, un seul `FROM` chacune** (pas de multi-stage).
   - `docker/front/Dockerfile.dev` : `node:22-alpine`, Vite.
   - `docker/front/Dockerfile.prod` : `nginx:1.27-alpine`, copie `dist-prod/`.
   - `docker/api/Dockerfile.dev` : `node:22-alpine`, nodemon.
   - `docker/api/Dockerfile.prod` : `node:22-alpine`, `npm ci --omit=dev`, utilisateur `node`.
2. **Pas de MySQL.** Réécrire les stores JSON n'apporte pas de point. Les JSON sont dans un volume nommé monté sur `/data` (`FLATLINED_DATA_DIR`). C'est la notion de volume du cours. La charte autorise d'adapter.
3. **API séparée de `serve.mjs`.** `scripts/api-server.mjs` ne sert aucun fichier statique. En prod, nginx sert le jeu et proxifie `/api` (y compris le WebSocket). En dev, Vite proxifie `/api` vers le service `api` quand `API_PROXY_TARGET` est défini. Sans cette variable (un `npm run dev` sur le PC), l'API reste dans Vite, comme avant.
4. **`dist-prod/` à part de `dist/`.** Le `dist/` versionné contient les flac de test. Le build prod écrit dans `dist-prod/` (gitignoré) et **enlève** ces flac. L'image nginx ne copie que `dist-prod/`. Ainsi les fichiers ne sont dans aucune couche de l'image prod (un `rm` après un `COPY` les laisserait dans une couche précédente, et l'image resterait lourde).
5. **Flags.**
   - Front, figés par Vite : `VITE_APP_ENV`, `VITE_ADMIN_CONSOLE`, `VITE_INCLUDE_TEST_MUSIC`.
   - API, lus au démarrage : `APP_ENV`, `LEADERBOARD_ENABLED`, `ADMIN_API_ENABLED`, `FLATLINED_DATA_DIR`.
   - Fichiers `docker/env.development` et `docker/env.production`. Ce ne sont pas des `.env` de Vite : le script `scripts/build-prod-dist.mjs` charge le fichier prod, et Compose passe les variables dev au runtime.
   - Si la variable n'est **pas** définie, le jeu local ne change pas (console = compte admin, musiques d'exemple présentes, classement en ligne, routes admin présentes).

## 4. Fichiers créés

| Fichier | Rôle |
|---|---|
| `compose.dev.yaml` | Pile dev. Bind mount du code, volume anonyme sur `/app/node_modules`, volume nommé `api_data`, port 5173 et 4000, healthchecks. |
| `compose.prod.yaml` | Pile prod. Pas de port sur l'API, `restart: unless-stopped`, nginx attend que l'API soit healthy. |
| `docker/front/Dockerfile.dev` | Image front dev. `npm ci`, copie du source et de `public/` (donc les flac). Le `RUN` final vérifie que les 9 musiques de test **et** les pistes TBO sont là. |
| `docker/front/Dockerfile.prod` | Image front prod. Copie `nginx.conf` et `dist-prod/`. Le `RUN` échoue si `env-flags.json` n'annonce pas `adminConsole: false` / `testMusic: false`, ou si un flac de test est présent, ou si une piste TBO manque. |
| `docker/front/nginx.conf` | Fichiers statiques, proxy `/api/` vers `http://api:4173`, en-têtes WebSocket, 404 si le fichier n'existe pas (pas de repli sur `index.html`, sinon un `.flac` manquant renverrait la page du jeu). |
| `docker/api/Dockerfile.dev` | API + nodemon `--legacy-watch` (le polling voit les changements à travers un bind mount, y compris sous Windows). |
| `docker/api/Dockerfile.prod` | API de prod, user `node`, dossier `/data` créé avec ce propriétaire (un volume neuf reprend ces droits). |
| `docker/env.development` | Valeurs dev : console on, musiques de test on, classement off, routes admin on. |
| `docker/env.production` | Valeurs prod : l'inverse pour la console, les musiques et le classement ; routes admin off. |
| `docker/test-music.txt` | Les 9 noms de fichiers. Même liste dans les Dockerfiles (boucle `while read`) et, pour le strip, les JSON `src/data/example-imports/`. |
| `.dockerignore` | Exclut `.git`, `node_modules`, `.env`, le dossier legacy `/assets` et `/dist` (celui qui contient les flac). **N'exclut pas** `dist-prod/` ni `public/`. Le slash devant `assets` et `dist` limite la règle à la racine : `public/assets` reste dans le contexte. |
| `scripts/api-server.mjs` | Process de l'API. `GET /api/health` répond toujours 200 avec `env`, `leaderboard` et `adminApi`. Le reste est délégué aux middlewares existants. Arrêt sur SIGTERM (ce que `docker stop` envoie). |
| `scripts/build-prod-dist.mjs` | Efface `dist-prod/`, charge `docker/env.production`, lance `tsc`, `vite build`, `setup-dist-assets.mjs`. |
| `scripts/env-flags-api.test.mjs` | Teste le 503 du classement et le 404 admin, et vérifie que sans variable le comportement d'origine reste. |
| `scripts/export-vers-groupe.mjs` | Copie le projet dans un clone de `i347_Project`. |
| `README.m347.md` | README français demandé par la consigne (devient `README.md` dans le dépôt de groupe). |
| `docs/DEMARCHES.md` | Ce fichier. |

`nodemon` a été ajouté aux `devDependencies` (`package.json` + `package-lock.json`). `npm run build:prod-dist` et `npm run api` ont été ajoutés aux scripts. `.gitignore` ignore `dist-prod/`. `.env.example` documente `DOCKERHUB_USER`.

## 5. Modifications du code du jeu

### Classement et routes admin — `scripts/leaderboard-api.mjs`

Après le traitement `OPTIONS`, deux gardes :

- `ADMIN_API_ENABLED=false` → toute URL `/api/admin...` répond **404** `{ "error": "admin_disabled" }`. Le code de `handleAdmin` n'est pas appelé.
- `LEADERBOARD_ENABLED=false` → toute URL `/api/leaderboard...` (y compris `/health`) répond **503** `{ "reason": "leaderboard_offline" }`.

`checkLeaderboardOnline` dans `src/systems/LeaderboardService.ts` considère hors ligne toute réponse qui n'est pas HTTP 200 avec `ok: true`. Le 503 déclenche donc le texte déjà présent : « Leaderboard offline — scores save when the server is online. » Aucun changement du composant d'affichage.

### Console absente du bundle prod

Vite remplace `import.meta.env.VITE_*` au build. Quand la valeur est la chaîne `false`, on redirige des modules entiers vers une version vide (alias dans `vite.config.ts`) :

- `createAdminConsole.enabled.ts` → `createAdminConsole.disabled.ts` (retourne `null`, n'importe pas `AdminConsole.ts`).
- `createMenuAdmin.enabled.ts` → `createMenuAdmin.disabled.ts` (pas de bouton ADMIN, pas de panneau de modération).

`GameScene`, `SurvivorScene` et `RoguelikeScene` appellent `createAdminConsole(...)`. Le champ `adminConsole` peut être `null` ; les tests `isOpen()` passent par `?.`. En prod la classe n'est pas dans le fichier JS (vérifié : la chaîne `Hold Numpad` est introuvable).

En dev, `VITE_ADMIN_CONSOLE=true`. `AdminAccessService.refreshAdminAccess` renvoie tout de suite un accès autorisé, sans compte. Les touches 8+9 ouvrent la console. Les routes `/api/admin` restent là (HTTP 200) ; sans session, `allowed` est `false`, parce que les actions de modération (ban, etc.) demandent toujours un vrai compte. La console de triche, elle, est côté client.

`src/main.ts` ajoute un badge rose seulement si `VITE_APP_ENV=dev`.

`src/config/buildFlags.ts` et `src/vite-env.d.ts` portent les types et les lectures de flags.

### Musiques de test absentes du bundle prod

`bundledExampleImports.ts` réexporte le catalogue. Quand `VITE_INCLUDE_TEST_MUSIC=false`, l'alias pointe vers `bundledExampleImports.empty.ts` (tableau vide). Les JSON d'exemple et les noms « Persona 5 » / « Ado » ne sont pas dans le JS prod (vérifié).

`setup-dist-assets.mjs` : si `INCLUDE_TEST_MUSIC=false`, après la copie de `public/assets/audio` vers le dossier de build, il **supprime** les fichiers listés par `src/data/example-imports/`. Les pistes TBO et les effets restent. Le dossier de sortie est `FLATLINED_DIST_DIR` ou `dist`.

### Vite dans Docker — `vite.config.ts`

- `API_PROXY_TARGET` (ex. `http://api:4173`) : Vite n'embarque plus l'API, il proxifie `/api` (WebSocket compris) et écoute sur `0.0.0.0`.
- `WATCH_POLLING=true` : le hot reload fonctionne avec un bind mount.
- Plugin qui sert `/env-flags.json` en dev et l'écrit dans le build. C'est le fichier que l'on `curl` pour montrer l'environnement sans lancer une partie.

## 6. Contenu des Compose, à savoir expliquer ligne par ligne

### Dev

- `name: flatlined-dev` isole le projet (réseau, volumes, noms de conteneurs).
- `build.args` et `environment` répètent les flags. Les `ARG` deviennent les `ENV` par défaut de l'image. `environment` les réapplique au `up` (on peut les montrer avec `docker inspect`).
- `image: ${DOCKERHUB_USER:-votrecompte}/flatlined-front:dev` : le tag est prêt pour `docker compose push`. `votrecompte` est le placeholder tant que `DOCKERHUB_USER` n'est pas défini.
- Volume `.:/app` : bind mount, le code du PC. Volume anonyme `/app/node_modules` : garde les modules installés dans l'image (Linux). Sans ça, le bind mount cacherait `node_modules` avec le dossier du PC, souvent vide ou compilé pour Windows.
- Volume `./scripts:/app/scripts` sur l'API : nodemon relance l'API quand on édite un script.
- Volume nommé `api_data` → `/data`.
- `depends_on` avec `condition: service_healthy` : Vite démarre quand `/api/health` répond.
- Healthcheck front : `fetch` de `/env-flags.json`. Healthcheck API : `fetch` de `/api/health`. On utilise `node`, présent dans l'image ; `wget` n'est pas dans `node:alpine`.

### Prod

- Pas de clé `ports` sur `api`. `docker port flatlined-prod-api-1` ne renvoie rien. `curl localhost:4173` échoue. Nginx, sur le même réseau Compose, joint `api:4173`.
- `restart: unless-stopped` sur les deux services.
- Healthcheck nginx : `wget` (présent dans `nginx:1.27-alpine`) sur `http://127.0.0.1/`.
- Le front prod n'a pas de build-arg de flags : ils sont déjà dans le JavaScript de `dist-prod/`. Le Dockerfile refuse un mauvais dossier.

## 7. Commandes exécutées et résultats

Préparation du bundle prod (sur l'hôte, Node 22) :

```bash
npm ci
npm test                  # 43 tests, 0 échec (y compris env-flags-api.test.mjs)
npm run build:prod-dist
```

Contrôle du dossier `dist-prod/` avant Docker :

- `env-flags.json` : `{ "env": "prod", "adminConsole": false, "testMusic": false }`.
- Les 9 flac de test absents. Restent les flac **d'effets** (reload, cheers, etc.) : ce ne sont pas des musiques d'exemple.
- Les 4 pistes TBO présentes.
- Dans `dist-prod/assets/*.js` : aucune occurrence de `Hold Numpad`, `No admin access`, `Life Will Change`, `Persona 5`, `Search an account by username`.

Build des images :

```bash
docker compose -f compose.dev.yaml build
docker compose -f compose.prod.yaml build
```

Les `RUN` de contrôle dans les Dockerfiles ont réussi (les builds auraient échoué sinon). Tailles obtenues :

| Image | Taille |
|---|---|
| `votrecompte/flatlined-front:dev` | 1,6 Go |
| `votrecompte/flatlined-front:prod` | 273 Mo |
| `votrecompte/flatlined-api:dev` | 572 Mo |
| `votrecompte/flatlined-api:prod` | 483 Mo |

L'API reste grosse parce que `phaser` est une `dependency` du `package.json` du jeu : `npm ci` l'installe même si le process API ne s'en sert pas. On n'a pas déplacé cette dépendance, pour ne pas changer l'installation hors Docker.

Lancement des deux piles en même temps :

```bash
docker compose -f compose.dev.yaml up -d
docker compose -f compose.prod.yaml up -d
```

Les quatre conteneurs sont passés **healthy**.

Résultats HTTP (après correction réseau, voir le piège §9) :

| Requête | Résultat |
|---|---|
| `GET :4000/api/health` | 200 `{"ok":true,"env":"dev","leaderboard":"offline","adminApi":"enabled"}` |
| `GET :4000/api/leaderboard/health` | **503** `leaderboard_offline` |
| `GET :5173/api/leaderboard/health` (proxy Vite) | **503** même corps |
| `GET :4000/api/admin/access` | **200** `{allowed:false,...}` (route présente, pas de session) |
| `GET :5173/env-flags.json` | `adminConsole: true`, `testMusic: true` |
| `GET :5173/assets/audio/踊-ado.flac` | **200** |
| `GET :5173/assets/audio/Cyberpsychosis - TBO.mp3` | **200** |
| `GET :8080/api/health` | 200 `{"env":"prod","leaderboard":"live","adminApi":"disabled"}` |
| `GET :8080/api/leaderboard/health` | **200** `{ok:true}` |
| `GET :8080/api/leaderboard?mode=survivor&difficulty=medium` | **200**, entrée `TEST_ACCOUNT`, score 51925 (copiée depuis `data/leaderboard.json` vers le volume) |
| `GET :8080/api/admin/users/ban` | **404** `admin_disabled` |
| `GET :8080/env-flags.json` | `adminConsole: false`, `testMusic: false` |
| `GET :8080/.../踊-ado.flac` | **404** |
| `GET :8080/.../Cyberpsychosis - TBO.mp3` | **200** |
| `GET :8080/assets/audio/Gun/good_gun.mp3` | **200** |
| `GET :4173/api/health` | connexion refusée |

Inspection des images **sans** bind mount :

```text
docker run --rm --entrypoint sh ...front:dev  → /app/public/assets/audio/踊-ado.flac (49 829 038 octets)
docker run --rm --entrypoint sh ...front:prod → fichier ado absent, Samurai - TBO.wav présent, grep Hold Numpad = 0
```

`docker inspect` du conteneur API prod : `restart=unless-stopped`, `user=node`, health `healthy`. `/data` contient `leaderboard.json` et `accounts.json`, propriétaire `node`.

Aucun `docker push` n'a été fait.

## 8. Copie vers https://github.com/ELI0-13/i347_Project

```bash
git clone https://github.com/ELI0-13/i347_Project.git
node scripts/export-vers-groupe.mjs ./i347_Project
cd i347_Project
npm ci
npm run build:prod-dist
```

Puis les commandes du README. Le script :

- copie la racine de Flatlined ;
- n'embarque pas `.git`, `node_modules`, `dist`, `dist-prod`, le dossier legacy `assets/`, ni `.env` ;
- écrit ce guide français dans `README.md` ;
- garde le README anglais du jeu dans `docs/README-jeu.md` ;
- supprime le fichier `dockerfile` vide s'il est à la racine du dépôt de groupe.

Les ~494 Mo de `public/assets/audio` font partie de la copie : l'image dev en a besoin. Prévoir un clone et un build longs. Inviter le compte `vgepsic` si le dépôt de groupe est privé.

À l'oral, ouvrir les fichiers dans l'ordre : `compose.dev.yaml`, `compose.prod.yaml`, un Dockerfile (montrer le seul `FROM` et le `RUN` de contrôle des musiques), puis enchaîner les `curl` du README.

## 9. Pièges rencontrés

| Problème | Explication |
|---|---|
| Alias Vite | Un `find` regex ne remplace que le texte qui matche. `createMenuAdmin.enabled` seul laissait le préfixe `../ui/` et cassait le build. Le regex couvre maintenant **tout** le chemin (`^.*createMenuAdmin\.enabled`). |
| `dist/` versionné | Il contient déjà les flac. L'image prod copie `dist-prod/`, jamais `dist/`. `.dockerignore` exclut `/dist`. |
| Effacer un fichier dans un `RUN` après `COPY` | Le fichier disparaît du système de fichiers final mais reste dans la couche `COPY`. L'image ne maigrit pas. D'où le strip **avant** le `docker build`, et un `RUN` qui **échoue** si le fichier est là, au lieu de le supprimer. |
| Healthcheck du classement | `/api/leaderboard/health` vaut 503 en dev. Le healthcheck utilise `/api/health`, qui reste 200. Sinon le conteneur dev serait marqué unhealthy alors que c'est le comportement voulu. |
| `localhost` dans un healthcheck Alpine | On a mis `127.0.0.1`. Sous Alpine, `localhost` peut résoudre en IPv6 alors que le serveur écoute en IPv4. |
| Réseau entre conteneurs sur **cette** VM | `iptables-legacy` avait la politique FORWARD à DROP. Nginx et Vite voyaient l'API (le DNS `api` marchait) mais le TCP expirait (504). `iptables-legacy -P FORWARD ACCEPT` a rétabli le trafic. **Docker Desktop sur Windows 11 n'a pas ce réglage.** Si un 504 apparaît quand même : `docker compose ps` (les deux healthy ?), puis depuis le conteneur front `wget -T 5 -qO- http://api:4173/api/health`. |
| Droits sur `/data` | L'API prod tourne en `node`. Le `Dockerfile` fait `chown node:node /data` avant `USER node`. Un volume neuf hérite de ce propriétaire. |
| `npm ci` « lock out of sync » | `nodemon` a été installé avec `npm install`, et le `package-lock.json` est commité avec. |
| Musiques et Docker Hub public | Voir l'avertissement dans `README.m347.md`. L'image front dev embarque les flac sous droit d'auteur. |
| Bind mount et musiques | `.:/app` en dev **cache** le `/app` de l'image par le dossier du PC. Le PC a aussi les flac, donc le jeu les sert. Pour prouver que l'**image** les contient, utiliser `docker run --rm --entrypoint` **sans** volume, comme dans le README. |

## 10. Ce qui n'a pas été fait

- Pas de push Docker Hub (placeholder `votrecompte`).
- Pas de fusion dans `WEBSITE` : la branche est proposée en pull request.
- Pas d'essai au navigateur des touches 8+9 (pas de session graphique fiable ici). La preuve prod est le JavaScript : la chaîne de la console n'y est pas, et `env-flags.json` dit `adminConsole: false`. La preuve dev est le flag `true`, le badge dans `src/main.ts`, et le module `createAdminConsole.enabled.ts` qui fait `new AdminConsole`.
- Pas de MySQL, pas de multi-stage, pas de republication de `nginx` ni de `node`.
