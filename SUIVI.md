# PréCR — Journal de suivi

Pré-compte-rendu radiologique par IA pour la Radiologie B (Cochin) : vous dictez les anomalies, Claude rédige le CR complet selon vos CR types.

## Où ça tourne

- **Outil du quotidien** : projet **« PréCR - Pré-compte-rendu R »** sur claude.ai (compte abonné, pas de clé API). Une seule conversation : collez l'indication (ou « nouveau »), dictez, relisez.
- **Ce dossier** : les textes de référence du projet claude.ai.
  - `PROJET_CLAUDE.md` = « Instructions du projet » (à recoller sur claude.ai après modification, ≤ 16 000 caractères).
  - `PROJET_CLAUDE_description.md` = champ « Sur quoi souhaitez-vous travailler ? » (≤ 8 000).
  - `CR_TYPES_RADIO_B.md` = fichier de trames déposé dans les Fichiers du projet (privé, non publié sur GitHub).
  - `REVISION_HEBDO.md` = consigne de la révision hebdomadaire.
- **Trames** : projet T3 **« CR types »** (`~/.t3/projects/cr-types`), copie du Drive « 01 - Cochin (en cours)/CR type ». Bouton « Mettre à jour depuis le Drive » puis remplacer le fichier dans PréCR.
- Web-app autonome (`index.html`, `worker/`) : prête mais non branchée (nécessiterait une clé API).

## Ce que fait PréCR aujourd'hui

1. Un patient à la fois : indication collée ou « nouveau » = nouveau patient ; en-tête « — Patient n° X · examen côté — ».
2. Identité jamais recopiée (nom, date de naissance, IPP, médecins des trames → [opérateur]).
3. CR types personnels (114 : IRM, écho, scanner, interventionnel, infiltrations) prioritaires ; 20 anciennes trames IRM en complément.
4. N'invente aucune anomalie ; [à préciser] pour une mesure manquante.
5. Négatifs pertinents : ce qui n'est pas dicté est normal ; ajoute seulement les normales utiles à l'indication, reprises des CR types ; la conclusion répond à la question clinique.
6. Mise en page Carestream : titre et intitulés en gras, reste en texte normal.
7. Points à vérifier en fin de CR (dont « Négatifs ajoutés : … »).
8. Apprentissage : toute correction qui vaut pour la suite est enregistrée dans la mémoire du projet (« Retenu : … ») ; « version finale : » et « retiens : » aussi.
9. Fil long : rien à faire, Claude repart seul à neuf en gardant la mémoire.
10. « relis : » + votre CR : relecture avant signature (côté, cohérence résultat/conclusion, mesures, question clinique, fautes), sans réécrire.
11. Comparaison dictée (« comparé au … ») : ligne « Comparaison : », évolution de chaque anomalie, conclusion qui commence par l'évolution globale.

## Améliorations automatiques

- Chaque dimanche ~19 h 34 : révision du style dans le projet claude.ai.
- Chaque lundi 7 h 30 : veille T3 « Veille amélioration PréCR » (propositions seulement, rien n'est modifié sans accord).

## Historique

- 26/11/2026 : création du projet claude.ai, consignes, check-lists tumorales, apprentissage du style, révision hebdo, mise en page en gras (PACS Carestream).
- 28/11/2026 : 114 CR types personnels depuis le Drive (projet T3 « CR types ») ; corrections enregistrées automatiquement ; négatifs pertinents repris des CR types ; retrait du rappel de fil long.
- 30/11/2026 (veille hebdo) : mode « relis : » et comparaison pour tous les examens ; consigne de veille mise à jour. Non retenu : dictée iPhone (à essayer librement).

## Idées en attente

- Trames d'arthro-IRM et de radiographies à déposer sur le Drive (« 01 - Cochin (en cours)/CR type »).

- Tester le copier-coller vers Carestream (sélection à la souris) ; si le gras saute, bouton de copie en texte enrichi.
- Brancher la web-app si une clé API devient disponible.
