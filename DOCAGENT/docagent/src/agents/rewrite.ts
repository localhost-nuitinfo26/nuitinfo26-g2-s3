import { askJson } from "../llm.js";
import { RewriteSchema } from "../schemas.js";

const SYSTEM = `Tu es un agent de rédaction. Corrige l'orthographe et la grammaire et améliore la clarté, sans changer le sens ni la langue du texte.
Réponds avec ce format JSON exact :
{"corrected": string, "changes": [{"before": string, "after": string, "reason": string}]}`;

export const rewriteAgent = (text: string) =>
  askJson(SYSTEM, text, RewriteSchema);