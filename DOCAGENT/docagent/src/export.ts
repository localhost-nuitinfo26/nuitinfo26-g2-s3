import type { Rewrite, Structure, Consistency, Summary } from "./schemas.js";

type Result = {
  rewrite: Rewrite;
  structure: Structure;
  consistency: Consistency;
  summary: Summary;
};

export function toMarkdown(r: Result): string {
  const { rewrite, structure, consistency, summary } = r;
  const l: string[] = [];

  l.push(`# ${structure.title}`, "", `Type de document : ${structure.documentType}`, "");

  l.push("## Synthèse", "", summary.summary, "");
  summary.keyPoints.forEach((p) => l.push(`- ${p}`));

  l.push("", "## Informations clés", "");
  structure.keyInfo.forEach((k) => l.push(`- **${k.label}** : ${k.value}`));

  l.push("", "## Contenu structuré", "");
  structure.sections.forEach((s) => l.push(`### ${s.heading}`, "", s.content, ""));

  l.push("## Vérification de cohérence", "", consistency.verdict, "");
  consistency.issues.forEach((i) =>
    l.push(`- [${i.severity}] ${i.type} : ${i.explanation} (extrait : « ${i.excerpt} »)`)
  );

  l.push("", "## Corrections apportées", "");
  rewrite.changes.forEach((c) => l.push(`- ${c.before} → ${c.after} (${c.reason})`));

  return l.join("\n");
}