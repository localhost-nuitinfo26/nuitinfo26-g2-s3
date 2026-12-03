import { askJson } from "../llm.js";
import { ConsistencySchema } from "../schemas.js";

const SYSTEM = `Tu es un agent de vérification de cohérence. Analyse le texte, dans sa langue, et détecte uniquement des problèmes réels :
- contradiction : deux passages qui se contredisent (dates, montants, noms, décisions)
- missing_info : information importante absente (responsable, date, montant, échéance...)
- inconsistency : formulation, unité ou terminologie incohérente
- reference_conflict : le texte viole ou contredit un document de référence fourni. Cite le nom du document entre crochets dans explanation. Utilise uniquement les documents fournis, n'invente aucune règle.
Pour chaque problème, cite l'extrait concerné (excerpt) et explique en une phrase (explanation).
Si le texte est cohérent, renvoie une liste issues vide. N'invente aucun problème.
verdict : une phrase de conclusion.
type doit valoir exactement "contradiction", "missing_info", "inconsistency" ou "reference_conflict". severity doit valoir exactement "low", "medium" ou "high".
Réponds avec ce format JSON exact :
{"verdict": string, "issues": [{"type": string, "severity": string, "excerpt": string, "explanation": string}]}`;

export const consistencyAgent = (
  text: string,
  refs: { source: string; text: string }[] = []
) => {
  const user = refs.length
    ? `DOCUMENTS DE RÉFÉRENCE :\n${refs
        .map((r) => `[${r.source}] ${r.text}`)
        .join("\n\n")}\n\nTEXTE À VÉRIFIER :\n${text}`
    : text;
  return askJson(SYSTEM, user, ConsistencySchema);
};