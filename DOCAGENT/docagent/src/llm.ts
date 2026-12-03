import { z } from "zod";

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("Aucun JSON dans la réponse");
  return JSON.parse(text.slice(start, end + 1));
}

export async function askJson<T>(
  system: string,
  user: string,
  schema: z.ZodType<T>
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-20b",
          temperature: 0.2,
          max_completion_tokens: 4000,
          reasoning_effort: "low",
          messages: [
            { role: "system", content: system + "\nRéponds uniquement avec un objet JSON valide, sans texte autour." },
            { role: "user", content: user },
          ],
        }),
      });
      if (!r.ok) throw new Error(`Groq ${r.status}: ${await r.text()}`);
      const data = (await r.json()) as any;
      const text = data.choices?.[0]?.message?.content ?? "";
      return schema.parse(extractJson(text));
    } catch (e) {
      lastError = e;
      console.warn(`Tentative ${attempt} échouée :`, (e as Error).message);
    }
  }
  throw lastError;
}