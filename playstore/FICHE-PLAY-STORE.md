# Fiche Play Store et questionnaires — Alerte Coupure 237

## 1. Textes de la fiche

### Français (langue par défaut)

**Nom de l'application** (30 caractères max) :
`Alerte Coupure 237`

**Description courte** (80 caractères max) :
`Coupures annoncées dans votre quartier et crédit de votre compteur prépayé.`

**Description complète** :

```
Alerte Coupure 237 vous aide à suivre deux choses au même endroit : les coupures d'électricité annoncées dans votre quartier, et le crédit de votre compteur prépayé.

Application indépendante : ce n'est pas un service de la Socadel, de l'ARSEL ni de l'État.

COUPURES
• Le programme des coupures annoncées pour votre quartier, avec un compte à rebours.
• « Coupé chez moi » : signalez une coupure en un geste et voyez combien de voisins la signalent aussi (anonyme).
• Alertes par notification ou par e-mail, si vous le souhaitez.

COMPTEUR PRÉPAYÉ
• Crédit estimé en kWh et date à laquelle il sera épuisé, à votre rythme de consommation.
• Recharges : le SMS de paiement se colle directement ; conseil pour recharger au meilleur prix selon les tranches.
• Relevés du boîtier (801, 15.8.0 et les autres codes), lus avec la caméra ou saisis à la main.
• Simulateur : combien de kWh pour une somme donnée.
• Appareils : ce que consomme chaque appareil, et ce qui fait couper le compteur.

ET AUSSI
• Rapports PDF (consommation, coupures) à garder ou à envoyer.
• Assistant IA pour vos questions sur l'électricité, avec vos propres chiffres.
• « Mes droits d'abonné » : l'essentiel de ce que disent la loi et le règlement de service.
• Français, anglais et pidgin. Thème clair ou sombre.

VOS DONNÉES
• Pas de compte obligatoire : tout fonctionne sans inscription et sans réseau, et vos données restent dans votre téléphone.
• Un compte facultatif sert seulement à sauvegarder vos données en ligne.
• Aucune publicité, aucune donnée vendue.

Les chiffres affichés sont des estimations calculées à partir de ce que vous saisissez : seul l'écran du boîtier fait foi.
```

### English

**App name**: `Alerte Coupure 237`

**Short description**:
`Announced power cuts in your area and your prepaid meter credit, in one place.`

**Full description**:

```
Alerte Coupure 237 helps you follow two things in one place: the power cuts announced in your neighbourhood, and the credit on your prepaid meter.

Independent app: it is not a service of Socadel, ARSEL or the State.

POWER CUTS
• The schedule of announced cuts for your neighbourhood, with a countdown.
• “Cut at my place”: report a cut in one tap and see how many neighbours report it too (anonymous).
• Alerts by notification or by e-mail, if you wish.

PREPAID METER
• Estimated credit in kWh and the date it will run out, at your usage rate.
• Top-ups: paste the payment SMS directly; advice to top up at the best price according to the price bands.
• Keypad readings (801, 15.8.0 and other codes), read with the camera or typed by hand.
• Simulator: how many kWh for a given amount.
• Appliances: what each appliance uses, and what makes the meter cut off.

ALSO
• PDF reports (consumption, cuts) to keep or send.
• AI assistant for your electricity questions, using your own figures.
• “My rights as a customer”: the essentials of the law and the service rules.
• French, English and Pidgin. Light or dark theme.

YOUR DATA
• No account required: everything works without signing up and offline, and your data stays on your phone.
• An optional account is only used to back up your data online.
• No ads, no data sold.

The figures shown are estimates computed from what you enter: only the keypad screen is authoritative.
```

**Catégorie** : Outils (Tools) — ou Maison (House & Home).
**Coordonnées** : adresse e-mail du développeur (obligatoire, visible sur la fiche) — à choisir par vous ;
site web : `https://placidon.github.io/suivi-compteur/presentation.html`.
**Politique de confidentialité** : `https://placidon.github.io/suivi-compteur/index.html?page=donnees`

---

## 2. Rubriques « Configurer l'application »

| Rubrique | Réponse |
|---|---|
| Accès à l'application | **Toutes les fonctionnalités sont disponibles sans restriction** (aucun compte n'est nécessaire). |
| Annonces | **Non**, l'application ne contient pas d'annonces. |
| Classification du contenu | Questionnaire IARC, catégorie « Utilitaire, productivité, communication ou autre » : répondre **Non** partout (pas de violence, sexe, langage, drogues, jeux d'argent). Pour « les utilisateurs peuvent-ils interagir ou échanger du contenu ? » : **Non** (les signalements sont anonymes et seulement comptés). Pour « partage de la position avec d'autres utilisateurs » : **Non**. |
| Public cible | **18 ans et plus** (l'application ne vise pas les enfants). |
| Application d'actualités | **Non**. |
| Application gouvernementale | **Non** (l'application est indépendante). |
| Fonctionnalités financières | **Aucune** (pas de paiement, prêt, ni portefeuille ; les recharges se font ailleurs). |
| Santé | **Aucune**. |
| Identifiant publicitaire | **Non**, l'application n'utilise pas l'identifiant publicitaire. |

---

## 3. Sécurité des données (Data safety)

**Questions générales**

| Question | Réponse |
|---|---|
| L'application collecte-t-elle ou partage-t-elle des données ? | **Oui** (seulement pour les fonctions en ligne facultatives). |
| Les données sont-elles chiffrées en transit ? | **Oui** (HTTPS). |
| Les utilisateurs peuvent-ils demander la suppression de leurs données ? | **Oui** — dans l'application (Compte › « Supprimer mon compte ») ; lien web : `https://placidon.github.io/suivi-compteur/index.html?page=donnees` |
| Partage avec des tiers | **Non** : Supabase (serveur), Google Gmail (envoi des e-mails) et Anthropic (IA) sont des **prestataires** qui traitent les données pour le compte de l'application, ce qui ne compte pas comme un partage. |

**Données collectées** (toutes **facultatives** : l'application marche sans) :

| Type de données (Play) | Collecté | Éphémère | Finalité | Quand |
|---|---|---|---|---|
| Informations personnelles › **Adresse e-mail** | Oui | Non | Fonctionnement de l'application ; gestion du compte ; communications du développeur (alertes demandées) | Compte, alertes de coupure par e-mail, rapports envoyés |
| Informations personnelles › **Nom** | Oui | Non | Fonctionnement de l'application | Nom et coordonnées de la lettre, dans la sauvegarde du compte |
| Position › **Position approximative** | Oui | Non | Fonctionnement de l'application ; analyses | Ville et quartier choisis, envoyés avec les signalements « Coupé / Revenu » et les alertes ; la ville seule avec le comptage quotidien. (La position GPS de « Me localiser » reste dans le téléphone : elle n'est pas collectée.) |
| Photos et vidéos › **Photos** | Oui | **Oui** | Fonctionnement de l'application | Seulement « Reconnaître l'appareil » et « Lire avec l'IA », après accord à chaque photo ; non gardées |
| Activité dans les applis › **Autre contenu généré par l'utilisateur** | Oui | Non | Fonctionnement de l'application ; gestion du compte ; **communications du développeur** | Sauvegarde en ligne (compteurs, recharges, relevés, réglages) ; questions à l'assistant IA (éphémères) ; messages « Donner mon avis » (lus seulement par le développeur, jamais publiés) |
| Informations personnelles › **Numéro de téléphone** | Oui (facultatif) | Non | **Communications du développeur** | Seulement si l'utilisateur l'écrit dans « Pour vous répondre » de « Donner mon avis » (numéro WhatsApp ou e-mail) |
| Identifiants de l'appareil ou autres › **ID de l'appareil ou autres ID** | Oui | Non | Fonctionnement de l'application ; prévention des abus ; **analyses** | Numéro tiré au hasard (signalements, limite de 10 questions IA par jour, comptage anonyme des utilisateurs une fois par jour) et adresse technique des notifications |
| Activité dans les applis › **Interactions avec l'application** | Oui | Non | **Analyses** | Une ouverture par jour : jour, ville choisie, langue, application installée ou navigateur (totaux vus par l'administrateur seul, effacés après 13 mois) |

Données **non** collectées : contacts, messages, données financières, santé, audio, fichiers, historique de navigation,
identifiant publicitaire.

---

## 4. Liens utiles à garder

- Politique de confidentialité : `https://placidon.github.io/suivi-compteur/index.html?page=donnees`
- Conditions d'utilisation : `https://placidon.github.io/suivi-compteur/index.html?page=conditions`
- Présentation (site web de la fiche) : `https://placidon.github.io/suivi-compteur/presentation.html`
