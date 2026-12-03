import "dotenv/config";
import { z } from "zod";
import { askJson } from "./llm.js";

const result = await askJson(
  "Tu es un assistant. Format : {\"reponse\": string}",
  "Dis bonjour en une phrase.",
  z.object({ reponse: z.string() })
);
console.log(result);