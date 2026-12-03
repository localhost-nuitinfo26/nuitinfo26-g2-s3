window.DocAgent = {
  async analyze(text, baseUrl = "") {
    const res = await fetch(baseUrl + "/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erreur d'analyse.");
    return data; // { rewrite, structure, consistency, summary, markdown }
  },
};