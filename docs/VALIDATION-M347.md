# Validation M347 — Flatlined (préparation groupe)

**Groupe :** Daniel Funcasta Belinchon, Esteban Bugna, Elio Recupero  
**App :** Flatlined / Beatdown (Phaser 3 + TypeScript + Vite + API Node)  
**Option choisie :** bonus **docker-compose** (sans build multi-stage)  
**Environnements :** **dev** (= « test » dans la charte) et **prod**  
**Charte :** déjà rendue sur Moodle  
**Repo :** https://github.com/ELI0-13/i347_Project  
**Docker Hub :** compte `theblueonedc`

Ce document valide chaque point de la consigne, explique *comment* on y est arrivés, et sert de fiche pour la démo / questions.

---

## Synthèse notation

| Objectif | Poids | Statut | Preuve courte |
|---|---|---|---|
| 1. Conteneurisation | 30 % | OK | 4 Dockerfiles + `.dockerignore` |
| 2. 2 environnements | 30 % | OK | `compose.dev.yaml` / `compose.prod.yaml` + 3 différences visibles |
| 3. Docker Hub | 20 % | OK | 2 repos × tags `dev`/`prod` |
| 4. Présentation | 20 % | À préparer | Script §7 ci-dessous |
| Bonus compose | +10 % | OK | 2 fichiers compose, 1 seul `FROM` par image |

---

## 0. Cadre groupe & consignes générales

| Attente | Validé ? | Comment / où |
|---|---|---|
| Groupe 2–3 personnes | Oui | 3 : Daniel, Esteban, Elio |
| App au choix (perso ou existante) | Oui | Application personnelle Flatlined |
| Charte de travail Moodle | Oui | Déjà rendue (hors dépôt) |
| Respect délais / consignes | À finaliser | Push Git + lien Moodle si pas encore fait |
| Fonctionnel Windows 11 Intel | Prévu | Docker Desktop ; PowerShell → `curl.exe` |
| Code / complexité app non notés | Rappel | On note la **conteneurisation**, pas le jeu |

**Décision importante :** la charte mentionnait parfois MySQL. On a **gardé des JSON** dans un volume `/data` (pas de MySQL). La consigne note la conteneurisation ; réécrire la BD n’apporte pas de points. À dire à l’oral si on demande « pourquoi pas MySQL ? ».

---

## 1. Conteneurisation d’une application [30 %]

### Attentes → validation

| Attente | Validé ? | Détail |
|---|---|---|
| App conteneurisée | Oui | Front + API en images séparées |
| Fichier `.dockerignore` adapté | Oui | Racine : exclut `.git`, `node_modules`, `.env`, `/dist`, `/assets` legacy ; **garde** `public/` |
| Option bonus : compose **sans** multi-stage | Oui | Un seul `FROM` par Dockerfile |
| Images officielles non republieées | Oui | On part de `node:22-alpine` et `nginx:1.27-alpine` |

### Comment on y est arrivés

1. Inventaire de l’app existante : Vite (5173) + API Node (`scripts/*.mjs`) + données JSON.
2. Décision **2 services** (`front`, `api`) × **2 env** = **4 images maison**.
3. Dockerfiles placés sous `docker/front/` et `docker/api/` (suffixe `.dev` / `.prod`).
4. `.dockerignore` calibré pour ne pas envoyer `.env` / `node_modules` / le vieux `/dist` (qui pouvait contenir des assets inutiles au build).
5. Choix bonus : Compose + **pas** de multi-stage (chaque Dockerfile = un `FROM`).

### Fichiers clés à savoir ouvrir à l’oral

| Fichier | Ce qu’il faut pouvoir dire |
|---|---|
| `docker/front/Dockerfile.dev` | `FROM node:22-alpine` → `npm ci` → copie sources → vérifie musiques de test + TBO → `vite --host` |
| `docker/front/Dockerfile.prod` | `FROM nginx:1.27-alpine` → copie `dist-prod/` + `nginx.conf` → refuse le build si musiques de test encore là ou flags admin/test music incorrects |
| `docker/api/Dockerfile.dev` | Node + `nodemon --legacy-watch` (polling pour Windows / bind mount) |
| `docker/api/Dockerfile.prod` | `npm ci --omit=dev`, `USER node`, dossier `/data` |
| `docker/front/nginx.conf` | Statique + proxy `/api/` vers `http://api:4173` (WebSocket inclus) |
| `.dockerignore` | Réduit le contexte ; ne casse pas `public/assets` |

---

## 2. Déploiement dans 2 environnements [30 %]

### Attentes → validation

| Attente | Validé ? | Notre choix |
|---|---|---|
| 2 env différents | Oui | **dev** et **prod** (charte « test » = fichiers `dev`) |
| ≥ 2 caractéristiques différenciantes | Oui | **3** (voir tableau) |
| Effet **démontrable / visible** | Oui | HTTP + jeu + `docker run` sans volume |
| README explique comment vérifier | Oui | Section « Les trois différences » + commandes |

### Les 3 différences (à montrer)

| # | DEV | PROD | Comment vérifier (30 s) |
|---|---|---|---|
| 1. Musiques de test | `Corgi - TBO.wav` + `The Dead Dont Dice Ost - TBO.wav` dans l’image | Absentes | `curl` 5173 → 200 ; 8080 → 404 ; Cyberpsychosis prod → 200 |
| 2. Console admin | Présente, **sans compte** (`VITE_ADMIN_CONSOLE=true`) | Absente du JS ; `/api/admin` → 404 | Badge rose en haut ; 8+9 en jeu ; `env-flags.json` |
| 3. Classement | OFFLINE (`LEADERBOARD_ENABLED=false`) | LIVE | `/api/health` → `leaderboard: offline` vs `live` |

**Autres différences utiles à citer (bonus oral, pas obligatoires) :**

- Dev : code **modifiable** (bind mount `.:/app`) + hot reload.  
- Prod : code **figé** dans l’image ; API **sans port publié** (accès seulement via nginx :8080).  
- Prod : `restart: unless-stopped`, user `node`.

### Comment on y est arrivés

1. Flags front figés par Vite : `VITE_APP_ENV`, `VITE_ADMIN_CONSOLE`, `VITE_INCLUDE_TEST_MUSIC` (fichiers `docker/env.*` + args Compose).
2. Flags API au **runtime** : `LEADERBOARD_ENABLED`, `ADMIN_API_ENABLED`, `APP_ENV`.
3. Prod front : `npm run build:prod-dist` → écrit `dist-prod/` **sans** musiques de test (`setup-dist-assets.mjs` les strippe).
4. Alias Vite : si test music off → module `bundledExampleImports.empty.ts` (catalogue vide, pas de noms de pistes test dans le JS).
5. Admin console : module enabled/disabled selon flag → en prod la classe n’est même pas dans le bundle.
6. Musiques : on a retiré les titres copyrightés (Ado, etc.) et gardé **uniquement TBO** ; 2 pistes TBO restent **dev-only** pour conserver la différence visible.

### Ports à retenir

| Env | Front | API (hôte) |
|---|---|---|
| Dev | http://localhost:5173 | http://localhost:4000 → 4173 |
| Prod | http://localhost:8080 | **non publié** (via nginx `/api`) |

---

## 3. Partage Docker Hub [20 %] — option bonus

### Attentes → validation

| Attente | Validé ? | Détail |
|---|---|---|
| Dépôt(s) public(s) | Oui | Compte `theblueonedc` |
| Une repo par service construit | Oui | `flatlined-front` + `flatlined-api` |
| Tags = environnements | Oui | `dev` et `prod` sur chaque repo |
| Ne pas republier nginx/node | Oui | Référencés comme bases seulement |
| 2 fichiers compose dans le Git | Oui | `compose.dev.yaml`, `compose.prod.yaml` |
| Liens dans le README | Oui | Section Docker Hub |

### Liens (à mettre sur Moodle / à ouvrir en démo)

- https://hub.docker.com/r/theblueonedc/flatlined-front  
- https://hub.docker.com/r/theblueonedc/flatlined-api  

Images : `theblueonedc/flatlined-front:{dev|prod}` et `theblueonedc/flatlined-api:{dev|prod}`.

### Comment on y est arrivés

1. `DOCKERHUB_USER=theblueonedc` dans `.env` (non versionné) ; défaut Compose = `theblueonedc`.
2. `image:` dans les compose pointe déjà vers les tags Hub → `docker compose … build` puis `push`.
3. Vérifié via API Hub : tags `dev` et `prod` présents sur les deux repos.

### Copyright (point pertinent)

Anciennement : 9 `.flac` tiers dans l’image dev (~1,6 Go) → risque de redistribution publique.  
**Maintenant :** uniquement pistes TBO (TheBlueOne). Plus d’avertissement bloquant pour un Hub public.

---

## 4. Présentation [20 %]

### Format

- **5 min démo** + **3 min questions**  
- Pas de slides obligatoires : terminal + fichiers  
- Savoir expliquer **chaque ligne** utile des Dockerfiles / compose

### Contenu exigé → notre plan

| Point demandé | Où / quoi montrer |
|---|---|
| Objectif app | Jeu rythme / tir ; modes Survivor, Roguelike, Duel |
| Architecture | Tableau README : 2 conteneurs × 2 env, ports, volumes |
| Lancement 2 env + preuves | Script §7 |
| Images Docker Hub | Ouvrir les 2 URLs Hub |
| Expliquer le déploiement | Ouvrir `compose.*.yaml` + 1 Dockerfile |

---

## 5. Délivrables Moodle

| Attente | Statut | Action groupe |
|---|---|---|
| Sources (zip ou lien Git public / partagé `vgepsic`) | Repo groupe | Vérifier push à jour + accès `vgepsic` si privé |
| README : fonctionnalités | OK | `README.md` |
| README : install & exécution | OK | commandes compose |
| README : architecture (tech + Docker) | OK | tableau + schéma |
| README : 2 env + caractéristiques + vérif | OK | 3 différences + curls |
| README : droits d’accès (user/pwd, admin…) | OK | pas de MySQL ; admin = 8+9 en **dev** sans compte ; leaderboard prod lit JSON volume ; compte test visible `TEST_ACCOUNT` |
| Liens Docker Hub | OK | section Hub |
| Charte `.txt` | OK | déjà rendue |

**Attention :** les derniers changements (musiques TBO only, liens Hub, README) doivent être **commités + poussés** avant le rendu Moodle si ce n’est pas déjà fait.

---

## 6. Architecture en une phrase

> Le navigateur parle au **front** (Vite en dev, nginx en prod) ; le front proxifie `/api` vers le conteneur **api** ; en prod l’API n’expose aucun port sur le PC ; les JSON vivent dans un **volume** `/data`.

```
Navigateur
  ├─ :5173  front-dev (Vite)  ──/api──► api-dev:4173   (port hôte 4000)
  └─ :8080  front-prod (nginx)──/api──► api-prod:4173  (pas de port hôte)
                                         └─ volume → /data
```

---

## 7. Script de démo (≈ 5 minutes)

À répéter ensemble avant le passage. PowerShell : toujours `curl.exe`.

### Préparation (avant d’entrer)

```powershell
cd C:\Users\danie\Documents\GitHub\i347_Project
# Si dist-prod déjà OK et images Hub à jour, pull suffit côté prof :
docker compose -f compose.dev.yaml up -d
docker compose -f compose.prod.yaml up -d
```

Ou depuis Hub uniquement (prod) :

```powershell
docker compose -f compose.prod.yaml pull
docker compose -f compose.prod.yaml up -d
```

### Minute par minute (suggestion)

| Temps | Action | Phrase clé |
|---|---|---|
| 0:00–0:30 | Objectif app + groupe | « Jeu rythme Phaser ; on évalue la conteneurisation » |
| 0:30–1:30 | Ouvrir `compose.dev.yaml` + `compose.prod.yaml` | « 2 services, tags Hub, bind mount vs code figé » |
| 1:30–2:00 | Ouvrir 1 Dockerfile (ex. `Dockerfile.prod` front) | « Un seul FROM nginx ; contrôle des flags / musiques » |
| 2:00–3:30 | Preuves différences | Commandes ci-dessous |
| 3:30–4:15 | Navigateur :5173 vs :8080 | Badge / 8+9 / pas de badge |
| 4:15–5:00 | Docker Hub dans le navigateur | 2 repos, tags `dev`/`prod` |

### Commandes « preuves » (copier-coller)

```powershell
# Musiques
curl.exe -o NUL -w "dev corgi %{http_code}`n" "http://localhost:5173/assets/audio/Corgi%20-%20TBO.wav"
curl.exe -o NUL -w "prod corgi %{http_code}`n" "http://localhost:8080/assets/audio/Corgi%20-%20TBO.wav"
curl.exe -o NUL -w "prod cyber %{http_code}`n" "http://localhost:8080/assets/audio/Cyberpsychosis%20-%20TBO.mp3"
# Attendu : 200 / 404 / 200

# Flags + admin API
curl.exe http://localhost:5173/env-flags.json
curl.exe http://localhost:8080/env-flags.json
curl.exe -i http://localhost:4000/api/admin/access
curl.exe -i http://localhost:8080/api/admin/access

# Leaderboard
curl.exe http://localhost:4000/api/health
curl.exe http://localhost:8080/api/health

# Preuve image (sans bind mount)
docker run --rm --entrypoint sh theblueonedc/flatlined-front:dev -c "ls -l '/app/public/assets/audio/Corgi - TBO.wav'"
docker run --rm --entrypoint sh theblueonedc/flatlined-front:prod -c "ls '/usr/share/nginx/html/assets/audio/Corgi - TBO.wav'"
```

### Dans le jeu

1. http://localhost:5173 → badge `ENV: dev · ADMIN ON · TEST MUSIC ON` → Survivor → **8+9** → console.  
2. http://localhost:8080 → pas de badge → **8+9** ne fait rien.

---

## 8. Questions probables (préparer les réponses)

| Question | Réponse courte |
|---|---|
| Pourquoi pas multi-stage ? | Option bonus = compose **sans** multi-stage ; un `FROM` par image. |
| Pourquoi 4 images ? | Front + API, chacun en version dev et prod (tags différents). |
| Pourquoi nginx seulement en prod ? | Prod = fichiers statiques ; en dev Vite fait hot reload. |
| Pourquoi l’API prod n’a pas de port ? | Sécurité / réalisme : seul le reverse-proxy (nginx) est exposé. |
| Où sont les données ? | Volume nommé → `/data` (`leaderboard.json`, `accounts.json`, …). |
| Pourquoi pas MySQL ? | Consigne = conteneurisation ; JSON + volume suffisent ; charte adaptable. |
| Différence bind mount ? | Dev : `.:/app` = code du PC. Prod : fichiers copiés au build. |
| Comment la console disparaît en prod ? | Flag Vite + alias de module → code admin non inclus dans le bundle. |
| Comment les musiques test disparaissent ? | `INCLUDE_TEST_MUSIC=false` → `setup-dist-assets` les retire de `dist-prod/` ; Dockerfile.prod refuse le build si elles sont encore là. |
| Qui a le compte Hub ? | `theblueonedc` |

---

## 9. Fichiers « carte mentale » du dépôt

```
compose.dev.yaml / compose.prod.yaml     ← piles
docker/front/Dockerfile.* + nginx.conf   ← images front
docker/api/Dockerfile.*                  ← images API
docker/env.development|production        ← valeurs des flags
docker/test-music.txt                    ← liste musiques DEV-only
.dockerignore
scripts/build-prod-dist.mjs              ← génère dist-prod/
scripts/setup-dist-assets.mjs            ← strip musiques test en prod
scripts/api-server.mjs                   ← process API conteneur
src/systems/bundledExampleImports.*      ← catalogue musiques test
README.md                                ← livrable + preuves
docs/DEMARCHES.md                        ← historique technique détaillé
docs/VALIDATION-M347.md                  ← CE document
```

---

## 10. Checklist finale groupe (avant Moodle / oral)

- [x] Charte Moodle rendue  
- [x] Conteneurisation + `.dockerignore`  
- [x] Compose bonus, pas de multi-stage  
- [x] 2 env + ≥ 2 différences visibles documentées  
- [x] Images Hub `theblueonedc` tags `dev`/`prod`  
- [x] Liens Hub dans le README  
- [x] Musiques = TBO uniquement  
- [ ] **Commit + push** des derniers changements sur GitHub  
- [ ] Accès repo pour `vgepsic` si privé  
- [ ] Lien / zip déposé sur Moodle  
- [ ] Répétition démo 5 min (script §7)  
- [ ] Chaque membre sait expliquer au moins un Dockerfile + un compose  

---

## 11. Qui fait quoi à l’oral (proposition)

| Rôle | Personne | Contenu |
|---|---|---|
| Intro app + objectifs M347 | … | 30 s |
| Architecture + fichiers compose | … | 1 min |
| Live preuves (curl / navigateur) | … | 2 min |
| Docker Hub + conclusion | … | 1 min |
| Réponses questions | les 3 | §8 |

*(À remplir avec les prénoms avant le passage.)*

---

*Document généré pour la préparation M347 — à garder à côté du README pendant la démo.*
