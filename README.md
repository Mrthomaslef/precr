# PréCR — Pré-compte-rendu IA (Radiologie B, Hôpital Cochin)

Équivalent personnel de Rad AI Omni : le radiologue dicte ou tape **uniquement les anomalies**, l'IA (Claude Opus 5.5) rédige le **compte-rendu complet** au format des trames Cochin (indication, technique, résultats avec structures normales, conclusion hiérarchisée) et liste les **points à vérifier** avant signature.

- Web-app : https://mrthomaslef.github.io/precr/
- Trames : `data/templates.js` (genou, épaule, rachis lombaire et cervical, bassin/hanches/sacro-iliaques, tumeur osseuse, tumeur des tissus mous, suivi post-RI, trame libre). Chaque trame est modifiable dans l'app (« Ma trame », stockage local).
- Relais : `worker/` (Cloudflare Worker) ; garde la clé API secrète et exige un code d'accès.

## Confidentialité
Aucune donnée patient (nom, date de naissance, IPP) ne doit être saisie. L'app bloque avec confirmation les motifs identifiants détectés. Rien n'est stocké côté serveur ; le brouillon reste dans l'onglet (sessionStorage).

> Brouillon généré par IA, non certifié dispositif médical : relecture et validation par le radiologue obligatoires.

## Déploiement du relais
```bash
cd worker && npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put ACCESS_CODE
npx wrangler deploy
```
