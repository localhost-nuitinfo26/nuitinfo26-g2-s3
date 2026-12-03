import "dotenv/config";
import express from "express";
import { rewriteAgent } from "./agents/rewrite.js";
import { structureAgent } from "./agents/structure.js";
import { consistencyAgent } from "./agents/consistency.js";
import { summaryAgent } from "./agents/summary.js";
import { toMarkdown } from "./export.js";

const app = express();
app.use(express.json());
app.use(express.static("public"));
app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/analyze", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  if (!text || text.length > 10000) {
    return res
      .status(400)
      .json({ error: "Texte vide ou trop long (max 10 000 caractères)." });
  }
  try {
const rewrite = await rewriteAgent(text);
const [structure, consistency, summary] = await Promise.all([
  structureAgent(rewrite.corrected),
  consistencyAgent(rewrite.corrected),
  summaryAgent(rewrite.corrected),
]);
const markdown = toMarkdown({ rewrite, structure, consistency, summary });
res.json({ rewrite, structure, consistency, summary, markdown }); } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur d'analyse." });
  }
});
app.post("/api/analyze-stream", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  if (!text || text.length > 10000) {
    return res
      .status(400)
      .json({ error: "Texte vide ou trop long (max 10 000 caractères)." });
  }

  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.flushHeaders();
  const send = (obj: unknown) => res.write(JSON.stringify(obj) + "\n");

  const run = async <T>(agent: string, fn: () => Promise<T>) => {
    send({ agent, status: "running" });
    const result = await fn();
    send({ agent, status: "done" });
    return result;
  };

  try {
    const rewrite = await run("rewrite", () => rewriteAgent(text));
    const [structure, consistency, summary] = await Promise.all([
      run("structure", () => structureAgent(rewrite.corrected)),
      run("consistency", () => consistencyAgent(rewrite.corrected)),
      run("summary", () => summaryAgent(rewrite.corrected)),
    ]);
    const markdown = toMarkdown({ rewrite, structure, consistency, summary });
    send({ type: "result", data: { rewrite, structure, consistency, summary, markdown } });
  } catch (e) {
    console.error(e);
    send({ type: "error", error: "Erreur d'analyse." });
  }
  res.end();
});
app.listen(3000, () => console.log("http://localhost:3000"));
