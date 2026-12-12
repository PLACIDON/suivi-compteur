# Publier Alerte Coupure 237 sur le Google Play Store

L'application Android est une **TWA** (Trusted Web Activity) : une coque Android qui ouvre l'application en ligne
`https://placidon.github.io/suivi-compteur/` en plein écran, sans barre d'adresse. Conséquence pratique : chaque mise à
jour publiée sur le site arrive aussi dans l'application Android, **sans republier sur le Play Store** (il ne faut
republier que pour changer le nom, l'icône ou les couleurs de la coque).

Ce dossier contient tout ce que demande la fiche Play Store :

| Fichier | Usage dans la Play Console |
|---|---|
| `icone-512.png` | Icône de l'application (512 × 512) |
| `banniere-fr.png`, `banniere-en.png` | Image de présentation (« feature graphic », 1024 × 500) |
| `captures/fr-*.png`, `captures/en-*.png` | Captures d'écran du téléphone (8 par langue, 1080 × 2160, données de démonstration) |
| `FICHE-PLAY-STORE.md` | Textes de la fiche, réponses aux questionnaires (sécurité des données, classification) |

---

## Étape 1 — Le compte développeur Google Play (vous seul)

1. Allez sur <https://play.google.com/console/signup> avec le compte Google qui possédera l'application.
2. Choisissez un compte **personnel**, payez les **25 $** (une seule fois) et faites la vérification d'identité
   (pièce d'identité ; Google demande aussi de confirmer le compte depuis un téléphone Android).
3. Attendez la validation (de quelques heures à quelques jours).

> Règle Google pour les comptes personnels récents : avant de pouvoir publier pour tout le monde, l'application doit
> passer un **test fermé avec au moins 12 testeurs pendant 14 jours d'affilée**. Préparez dès maintenant une liste de
> 12 adresses Gmail (famille, collègues) qui acceptent d'installer l'application et de la garder 14 jours.

## Étape 2 — Fabriquer l'application Android (PWABuilder, dans votre navigateur)

1. Ouvrez <https://www.pwabuilder.com> et entrez l'adresse : `https://placidon.github.io/suivi-compteur/`
2. Touchez **Package For Stores**, puis **Android** › **Generate Package** (ou « Options » avant de générer).
3. Réglez les options ainsi :

   | Option | Valeur |
   |---|---|
   | Package ID | `io.github.placidon.alertecoupure` (définitif : il ne pourra plus jamais changer) |
   | App name | `Alerte Coupure 237` |
   | Launcher name | `Coupure 237` |
   | App version / version code | `1.0.0` / `1` (à augmenter à chaque nouvel envoi de la coque) |
   | Host / Start URL | `placidon.github.io` / `/suivi-compteur/index.html` |
   | Theme color / Background color | `#FFFFFF` / `#FFFFFF` |
   | Status bar / Navigation color | `#FFFFFF` |
   | Display mode | Standalone |
   | Notifications | **activé** (« Enable notification delegation ») |
   | Location delegation | activé |
   | Signing key | **Create new** — notez vous-même le mot de passe proposé |

4. Téléchargez le fichier ZIP. Il contient :
   - le fichier **`.aab`** à envoyer au Play Store ;
   - **`signing.keystore`** et **`signing-key-info.txt`** : la clé d'envoi et ses mots de passe ;
   - **`assetlinks.json`** : le fichier qui prouve que l'application et le site vont ensemble.

> **Gardez le ZIP en lieu sûr (et une copie ailleurs, par exemple sur une clé USB).** Sans `signing.keystore` et
> son mot de passe, vous ne pourrez plus envoyer de mise à jour de la coque. Ne le mettez **jamais** dans le dépôt
> GitHub, ne l'envoyez à personne, ne me donnez pas les mots de passe.

## Étape 3 — Créer l'application dans la Play Console

1. Play Console › **Créer une application** : nom `Alerte Coupure 237`, langue par défaut **Français (France)** ou
   **Français**, type **Application**, **Gratuite**. Cochez les déclarations.
2. **Configurer l'application** (tableau de bord) : remplissez chaque rubrique avec `FICHE-PLAY-STORE.md`
   (accès, annonces, classification, public cible, sécurité des données, application gouvernementale, fonctions
   financières, santé, politique de confidentialité).
3. **Fiche principale du Play Store** : textes de `FICHE-PLAY-STORE.md`, icône, bannière et captures de ce dossier.
   Ajoutez la traduction **anglaise** avec les fichiers `en`.
4. **Tests › Test fermé** : créez une version, envoyez le `.aab`, ajoutez la liste des 12 testeurs, envoyez en examen.
   Acceptez **la signature d'application par Google Play** (proposée automatiquement).

## Étape 4 — Relier le site et l'application (sans cela, une barre d'adresse s'affiche en haut)

1. Dans la Play Console : **Tester et publier › Configuration › Intégrité de l'application › Signature de
   l'application**. Copiez l'**empreinte du certificat SHA-256** de la clé de signature de l'application.
2. Envoyez-moi **seulement ces deux empreintes SHA-256** (celle de la Play Console et celle de `signing-key-info.txt`) :
   ce ne sont pas des secrets. Je prépare le fichier `assetlinks.json` avec les deux.
3. Ce fichier doit être servi à la racine du domaine :
   `https://placidon.github.io/.well-known/assetlinks.json`. Il faut pour cela un second dépôt GitHub public nommé
   **`PLACIDON.github.io`** (avec le fichier `.well-known/assetlinks.json` et un fichier vide `.nojekyll`).
   Je peux le créer quand vous me le demandez.
4. Vérification : <https://developers.google.com/digital-asset-links/tools/generator> (domaine `placidon.github.io`,
   package `io.github.placidon.alertecoupure`, empreinte SHA-256) doit répondre « linked ».

## Étape 5 — Publication

1. Les 12 testeurs installent l'application par le lien du test fermé et la gardent **14 jours**.
2. Ensuite : Play Console › **Demander l'accès à la production**, répondez aux questions sur le test, puis créez une
   version de **production** (le même `.aab` suffit) et envoyez-la en examen (souvent 1 à 7 jours).

## À savoir

- **Notifications** : elles marchent dans l'application Android comme dans le navigateur (délégation activée à
  l'étape 2). Android 13 et plus demande l'autorisation la première fois.
- **Caméra et position** : demandées par l'application au moment de l'usage, comme aujourd'hui.
- **Nom et image** : la fiche ne doit jamais laisser croire à une application officielle. Ne mettez ni « ENEO » ni
  « Socadel » dans le titre, ni leur logo ; la description dit clairement que l'application est indépendante.
- **Liens à donner à Google** :
  - politique de confidentialité : `https://placidon.github.io/suivi-compteur/index.html?page=donnees`
  - suppression du compte et des données : `https://placidon.github.io/suivi-compteur/index.html?page=donnees`
    (rubrique « Pour tout effacer »)
  - conditions d'utilisation : `https://placidon.github.io/suivi-compteur/index.html?page=conditions`
