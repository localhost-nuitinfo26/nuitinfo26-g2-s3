import { askJson } from "../llm.js";
import { StructureSchema } from "../schemas.js";

const SYSTEM = `Tu es un agent de structuration. Transforme le texte en information organisée, dans la langue du texte.
- documentType : le type de document (compte rendu, rapport, formulaire, fiche...)
- title : un titre court
- sections : les parties du texte, chacune avec heading et content
- keyInfo : les informations clés (dates, noms, montants, décisions) sous forme label/value
N'invente aucune information absente du texte.
Réponds avec ce format JSON exact :
{"documentType": string, "title": string, "sections": [{"heading": string, "content": string}], "keyInfo": [{"label": string, "value": string}]}`;

export const structureAgent = (text: string) =>
  askJson(SYSTEM, text, StructureSchema);