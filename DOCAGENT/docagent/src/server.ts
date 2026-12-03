import "dotenv/config";
import express from "express";
import { rewriteAgent } from "./agents/rewrite.js";
import { structureAgent } from "./agents/structure.js";
import { consistencyAgent } from "./agents/consistency.js";
import { summaryAgent } from "./agents/summary.js";
import { toMarkdown } from "./export.js";
import { loadKnowledge, retrieve } from "./rag.js";

const app = express();
app.use(express.json());

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", process.env.ALLOWED_ORIGIN ?? "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(express.static("public"));

const MAX_CHARS = 10000;
console.log(loadKnowledge(), "extraits de référence chargés");

app.get("/api/health", (_req, res) => res.json({ ok: true }));

async function runPipeline(
  text: string,
  onStatus: (agent: string, status: "running" | "done") => void = () => {}
) {
  const run = async <T>(agent: string, fn: () => Promise<T>) => {
    onStatus(agent, "running");
    const result = await fn();
    onStatus(agent, "done");
    return result;
  };
  const rewrite = await run("rewrite", () => rewriteAgent(text));
  const refs = retrieve(rewrite.corrected);
  const [structure, consistency, summary] = await Promise.all([
    run("structure", () => structureAgent(rewrite.corrected)),
    run("consistency", () => consistencyAgent(rewrite.corrected, refs)),
    run("summary", () => summaryAgent(rewrite.corrected)),
  ]);
  const markdown = toMarkdown({ rewrite, structure, consistency, summary });
  const sources = [...new Set(refs.map((r) => r.source))];
  return { rewrite, structure, consistency, summary, markdown, sources };
}

app.post("/api/analyze", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  if (!text || text.length > MAX_CHARS) {
    return res.status(400).json({ error: "Texte vide ou trop long (max 10 000 caractères)." });
  }
  try {
    res.json(await runPipeline(text));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur d'analyse." });
  }
});

app.post("/api/analyze-stream", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  if (!text || text.length > MAX_CHARS) {
    return res.status(400).json({ error: "Texte vide ou trop long (max 10 000 caractères)." });
  }
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.flushHeaders();
  const send = (obj: unknown) => res.write(JSON.stringify(obj) + "\n");
  try {
    const data = await runPipeline(text, (agent, status) => send({ agent, status }));
    send({ type: "result", data });
  } catch (e) {
    console.error(e);
    send({ type: "error", error: "Erreur d'analyse." });
  }
  res.end();
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => console.log(`http://localhost:${PORT}`));