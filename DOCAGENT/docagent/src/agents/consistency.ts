import { askJson } from "../llm.js";
import { ConsistencySchema } from "../schemas.js";

const SYSTEM = `Tu es un agent de vérification de cohérence. Analyse le texte, dans sa langue, et détecte uniquement des problèmes réels :
- contradiction : deux passages qui se contredisent (dates, montants, noms, décisions)
- missing_info : information importante absente (responsable, date, montant, échéance...)
- inconsistency : formulation, unité ou terminologie incohérente
Pour chaque problème, cite l'extrait concerné (excerpt) et explique en une phrase (explanation).
Si le texte est cohérent, renvoie une liste issues vide. N'invente aucun problème.
verdict : une phrase de conclusion.
type doit valoir exactement "contradiction", "missing_info" ou "inconsistency". severity doit valoir exactement "low", "medium" ou "high".
Réponds avec ce format JSON exact :
{"verdict": string, "issues": [{"type": string, "severity": string, "excerpt": string, "explanation": string}]}`;

export const consistencyAgent = (text: string) =>
  askJson(SYSTEM, text, ConsistencySchema);