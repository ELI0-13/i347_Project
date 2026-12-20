# Flatlined — module 347

Groupe : Daniel Funcasta Belinchon, Esteban Bugna, Elio Recupero.

Flatlined est un jeu de tir vu de dessus. On ne tire qu'en rythme avec la musique. Technologies : TypeScript, Phaser 3, Vite, API Node. Les scores et les comptes sont dans des fichiers JSON (pas de MySQL).

On a deux environnements Docker : **dev** et **prod**. Dans la charte, "test" = **dev**.

## Fonctionnalités

- Modes Survivor, Roguelike et Duel (WebSocket `/api/pvp/ws`)
- Comptes (`/api/account`) et classements (`/api/leaderboard`)
- 2 musiques du jeu dans les deux images : Samurai et Cyberpsychosis
- 2 autres musiques TBO seulement en **dev** : Corgi et The Dead Don't Dice
- Console cheat : **8+9** (ou pavé **5+6**)

Le duel marche en dev et en prod. Il faut être sur la même pile (deux onglets en 5173, ou deux en 8080).

## Architecture

| Conteneur | Image | Base | Rôle | Port PC |
|---|---|---|---|---|
| `front` dev | `theblueonedc/flatlined-front:dev` | `node:22-alpine` | Vite, hot reload | **5173** |
| `api` dev | `theblueonedc/flatlined-api:dev` | `node:22-alpine` | API Node + nodemon | **4000** |
| `front` prod | `theblueonedc/flatlined-front:prod` | `nginx:1.27-alpine` | nginx sert `dist-prod/`, proxy `/api` | **8080** |
| `api` prod | `theblueonedc/flatlined-api:prod` | `node:22-alpine` | même API, user `node`, pas de port PC | — |

`nginx` et `node` viennent de Docker Hub, on ne les republie pas.

```
Navigateur
  dev  :5173  front (Vite)  --> api:4173
  prod :8080  front (nginx) --> api:4173
                                 |
                               volume /data
                               (leaderboard.json, accounts.json, duel-stats.json)
```

En dev le code du PC est monté dans le conteneur. En prod le code est dans l'image. Les JSON de prod sont dans le volume `flatlined-prod_api_data`. `docker compose down` les garde, `down -v` les efface.

Compte Hub : **theblueonedc**

## Lancer le projet

Il faut Docker Desktop. Les commandes se lancent dans le dossier du projet.

### Avec les images Hub (sans rebuild)

```bash
docker compose -f compose.prod.yaml pull
docker compose -f compose.prod.yaml up -d
```

Jeu prod : http://localhost:8080

```bash
docker compose -f compose.dev.yaml pull
docker compose -f compose.dev.yaml up -d
```

Jeu dev : http://localhost:5173

### Rebuild local

```bash
npm ci
npm run build:prod-dist
docker compose -f compose.dev.yaml up --build
```

Puis dans un autre terminal :

```bash
docker compose -f compose.prod.yaml up -d --build
```

Sans Node, on peut builder `dist-prod/` dans le conteneur dev :

```bash
docker compose -f compose.dev.yaml run --rm --no-deps front npm run build:prod-dist
```

Arrêt :

```bash
docker compose -f compose.dev.yaml down
docker compose -f compose.prod.yaml down
```

Sous PowerShell, utiliser `curl.exe` pour les tests.

`npm run build:prod-dist` écrit `dist-prod/` avec les flags prod. A relancer avant de reconstruire l'image front prod.

## Différences dev / prod

| | Dev | Prod |
|---|---|---|
| Musiques de test | Corgi et The Dead Don't Dice sont dans l'image | absentes, il reste Samurai et Cyberpsychosis |
| Console 8+9 | oui, sans compte | non. `/api/admin` répond 404 |
| Classement | offline (503) | en ligne (200) |

Pas besoin de compte admin pour la démo : en dev, 8+9 ouvre la console. En prod le classement se lit sans login. Dans les scores on peut voir `TEST_ACCOUNT`.

### Musiques

Dans les deux images :

- `Samurai - TBO.wav`
- `Cyberpsychosis - TBO.mp3`
- effets `Gun/` et `Misc/`

Seulement en dev :

- `Corgi - TBO.wav`
- `The Dead Dont Dice Ost - TBO.wav`

La liste est dans `docker/test-music.txt`.

## Comment vérifier

**Musiques**

```bash
docker run --rm --entrypoint sh theblueonedc/flatlined-front:dev -c "ls -l '/app/public/assets/audio/Corgi - TBO.wav'"
docker run --rm --entrypoint sh theblueonedc/flatlined-front:prod -c "ls '/usr/share/nginx/html/assets/audio/Corgi - TBO.wav'"
```

La 2e commande doit rater : le fichier n'est pas dans l'image prod.

```bash
curl.exe -o NUL -w "dev corgi %{http_code}\n" "http://localhost:5173/assets/audio/Corgi%20-%20TBO.wav"
curl.exe -o NUL -w "prod corgi %{http_code}\n" "http://localhost:8080/assets/audio/Corgi%20-%20TBO.wav"
curl.exe -o NUL -w "prod tbo %{http_code}\n" "http://localhost:8080/assets/audio/Cyberpsychosis%20-%20TBO.mp3"
```

Attendu : 200, 404, 200.

**Console admin**

```bash
curl.exe http://localhost:5173/env-flags.json
curl.exe http://localhost:8080/env-flags.json
curl.exe -i http://localhost:4000/api/admin/access
curl.exe -i http://localhost:8080/api/admin/access
```

- dev : `adminConsole` et `testMusic` à true. `/api/admin/access` en 200 (`allowed: false` si on n'est pas connecté)
- prod : les deux flags à false. `/api/admin/access` en 404

Dans le jeu :

- dev http://localhost:5173 : badge rose `ENV: dev · ADMIN ON`. En Survivor, **8+9** ouvre la console
- prod http://localhost:8080 : pas de badge, 8+9 ne fait rien

```bash
docker run --rm --entrypoint sh theblueonedc/flatlined-front:prod -c "grep -c 'Hold Numpad' /usr/share/nginx/html/assets/*.js || echo absente"
```

**Classement**

```bash
curl.exe http://localhost:4000/api/health
curl.exe -i http://localhost:4000/api/leaderboard/health
curl.exe http://localhost:8080/api/health
curl.exe -i "http://localhost:8080/api/leaderboard?mode=survivor&difficulty=medium"
curl.exe -i http://localhost:4173/api/health
```

- dev health : `leaderboard: offline`, `adminApi: enabled`
- dev leaderboard/health : 503. Le menu affiche "Leaderboard offline"
- prod health : `leaderboard: live`, `adminApi: disabled`
- prod leaderboard : 200
- localhost:4173 : ne répond pas, l'API prod n'est pas ouverte sur le PC

## Docker Hub

- https://hub.docker.com/r/theblueonedc/flatlined-front (`dev` et `prod`)
- https://hub.docker.com/r/theblueonedc/flatlined-api (`dev` et `prod`)

Pour repousser :

```bash
docker login
docker compose -f compose.dev.yaml build
docker compose -f compose.dev.yaml push
docker compose -f compose.prod.yaml build
docker compose -f compose.prod.yaml push
```

Sur un autre PC : cloner le dépôt, puis `pull` et `up -d` comme plus haut. Pas besoin de recompiler la prod.
