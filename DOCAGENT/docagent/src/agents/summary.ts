import { askJson } from "../llm.js";
import { SummarySchema } from "../schemas.js";

const SYSTEM = `Tu es un agent de synthèse. Résume le texte dans sa langue.
- summary : un résumé de 2 à 3 phrases
- keyPoints : 3 à 5 points essentiels, courts
N'invente aucune information absente du texte.
Réponds avec ce format JSON exact :
{"summary": string, "keyPoints": [string]}`;

export const summaryAgent = (text: string) =>
  askJson(SYSTEM, text, SummarySchema);