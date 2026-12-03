# DocAgent

Assistant documentaire multi-agents, développé pour la Nuit de l'Info (défi « DocAgent »). Il analyse, corrige, structure et vérifie n'importe quel texte, et peut être intégré à toute application web.

**Démo en ligne :** https://TON-ADRESSE.onrender.com
(le service gratuit s'endort après 15 minutes d'inactivité : le premier chargement peut prendre environ une minute)

## Ce que fait DocAgent

| Agent | Rôle |
|---|---|
| Rédaction | Corrige les fautes, améliore la clarté, liste chaque changement |
| Structuration | Transforme le texte libre en JSON : type, titre, sections, informations clés |
| Cohérence | Détecte contradictions, informations manquantes, incohérences, et conflits avec les documents de référence (RAG) |
| Synthèse | Résumé et points essentiels, export du rapport en Markdown |

Un orchestrateur lance la rédaction, puis la structuration, la cohérence et la synthèse en parallèle. L'interface affiche l'état de chaque agent en direct.

## RAG léger

Les fichiers `.md` et `.txt` du dossier `knowledge/` servent de référence (règles, charte, glossaire). Les passages les plus pertinents sont retrouvés localement (score TF-IDF) et transmis à l'agent de cohérence. Aucun service payant ni base vectorielle.

## Lancer en local

```bash
npm install
cp .env.example .env     # puis renseigner GROQ_API_KEY (clé gratuite sur console.groq.com)
npm run dev
```

Ouvrir http://localhost:3000.

## Intégrer DocAgent dans une application

```ts
const res = await fetch("https://TON-ADRESSE.onrender.com/api/analyze", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ text: "Votre texte…" }),
});
const { rewrite, structure, consistency, summary, markdown } = await res.json();
```

- `POST /api/analyze` : résultat complet en JSON
- `POST /api/analyze-stream` : même résultat, avec l'état des agents en direct (NDJSON)
- `GET /api/health` : vérification du service

## Architecture

```
src/
├── server.ts        orchestrateur et routes
├── llm.ts           unique point d'appel au LLM (Groq), JSON validé avec zod
├── rag.ts           recherche dans knowledge/
├── export.ts        rapport Markdown
├── schemas.ts       schémas de validation
└── agents/          rewrite, structure, consistency, summary
public/              interface web et client docagent.js
knowledge/           documents de référence
```

## Choix techniques

- Node.js, TypeScript, Express
- LLM gratuit via Groq, sorties JSON validées avec zod, nouvelle tentative automatique en cas de réponse invalide
- Clé API uniquement côté serveur, longueur du texte limitée à 10 000 caractères

## Limites connues

- Niveau gratuit : quotas de requêtes limités, un texte déclenche 4 appels à l'IA
- Ne pas envoyer de documents confidentiels (niveau gratuit du fournisseur)
- Hébergement gratuit : démarrage à froid d'environ une minute