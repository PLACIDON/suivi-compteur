# Alerte Coupure 237 — prompt de refonte, version nettoyée

Version corrigée du prompt « Refonte complète » reçu le 12 décembre 2026.
Les passages dangereux pour le projet ont été retirés ou corrigés (voir la fin du document).

---

## Directive générale

Tu interviens sur le projet EXISTANT Alerte Coupure 237 : une application web installable (PWA) en HTML, CSS et JavaScript, hébergée sur GitHub Pages, avec Supabase (Auth, REST, fonctions SQL, fonctions Edge) et un Service Worker.
Ne change pas de technologie, ne migre vers aucune plateforme externe, n'ajoute aucun framework.
Garde ses principes fondateurs :

- **L'application marche sans compte et sans réseau.** Le compte reste facultatif : il sert seulement à sauvegarder et à recevoir les bilans par e-mail.
- **Le minimum de données personnelles.** Pour un compte : une adresse e-mail et un mot de passe, rien d'autre d'obligatoire.
- **Aucune ressource chargée depuis un site extérieur** (polices, icônes, bibliothèques) : tout est servi par le site lui-même, pour le fonctionnement hors ligne et pour la protection de la page (Content-Security-Policy).

## 1. Identité visuelle : blanc et vert

- Base blanche, surfaces en dégradés très légers de blanc et de gris.
- Vert profond et lisible comme couleur d'accent (boutons principaux, éléments sélectionnés, états positifs), sans vert fluo.
- Couleurs fonctionnelles : vert = normal, orange = attention, rouge = alerte, gris = secondaire.
- Le thème sombre reste disponible.
- Effets « verre » discrets, réservés aux éléments flottants (en-tête, menus, fenêtres). La lecture passe avant l'effet.

## 2. Page de présentation (presentation.html)

- Ordre : accroche, aperçu du produit, problèmes, solutions, fonctionnalités, démonstrations, comment ça marche, avantages, FAQ, appel final, pied de page.
- Maquettes construites en HTML et CSS, animées doucement. Les chiffres affichés sont marqués « données de démonstration ».
- Animations CSS légères déclenchées par IntersectionObserver ; respect du réglage « réduire les animations ».
- Bouton principal : **« Ouvrir l'application »** (aucun compte exigé). La création de compte est présentée comme facultative.
- Ne rien inventer : ni statistique, ni témoignage, ni certification, ni fonctionnalité.

## 3. Compte (facultatif)

- Formulaire existant amélioré, sans nouveau champ obligatoire :
  - afficher ou masquer le mot de passe ;
  - indicateur de robustesse et critères clairement affichés ;
  - confirmation du mot de passe à l'inscription, refus si les deux diffèrent ;
  - erreurs affichées à côté du champ concerné, sans effacer le reste.
- Vérification réelle de l'adresse par Supabase Auth (déjà en place, avec renvoi du lien).
- Pas de téléphone obligatoire, pas d'adresse postale, pas de SMS.

## 4. Tableau de bord et menu

- Menu plus léger : intitulés simples, regroupés par thème ; icônes seulement quand elles aident (menu replié, barre du bas sur téléphone).
- Informations essentielles en premier : crédit, consommation, recharges, alertes.
- Graphiques alimentés par les vraies données ; vrais états vides avec une action pour commencer.
- Aucune fonctionnalité existante supprimée.

## 5. Exigences techniques

- Mobile d'abord ; aucun débordement horizontal.
- Ne pas ralentir le chargement.
- Ne jamais exposer de clé secrète dans le navigateur ; conserver les règles d'accès (RLS) de la base.
- Tester sur téléphone et ordinateur, en français et en anglais, avant de publier.
- Ne déclarer opérationnel que ce qui a été testé.

---

## Ce qui a été retiré du prompt d'origine, et pourquoi

| Demande d'origine | Problème |
|---|---|
| Reconstruire l'application sur **Base44** | Plateforme commerciale extérieure : perte du fonctionnement hors ligne et du contrôle du code, données déplacées chez un tiers, coût possible. Contredisait aussi la consigne « ne change pas de stack ». |
| **Inscription obligatoire** depuis le bouton principal, « espace privé » | L'application marche sans compte ; les conditions d'utilisation le promettent. |
| **Nom, prénom, téléphone, adresse complète** obligatoires | Collecte de données inutile, contraire à la politique de confidentialité, plus grave en cas de fuite. |
| **Vérification par SMS** | Coût à chaque envoi, prestataire à ajouter, abus possibles par des robots. |
| Polices, icônes et bibliothèques « comme DocSaaS » | Chargées depuis l'extérieur, elles cassent le mode hors ligne et la protection de la page. DocSaaS n'est pas accessible. |
