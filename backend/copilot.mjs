export async function askCopilot(prompt, state) {
  const query = String(prompt || "").trim().slice(0, 500);
  if (!query) return { reply: "Please enter a question.", source: "local" };

  if (process.env.BEDROCK_MODEL_ID) {
    try {
      const { BedrockRuntimeClient, ConverseCommand } = await import(
        "@aws-sdk/client-bedrock-runtime"
      );
      const client = new BedrockRuntimeClient({});
      const context = JSON.stringify({
        sites: state.sites.map((s) => ({
          name: s.name,
          type: s.type ? "shelter" : "hub",
          item: s.item,
          qty: s.n,
          urgent: !!s.urgent,
          occupied: s.occupied,
          beds: s.beds,
        })),
        activeRuns: state.runs.filter((r) => r.stage < 2).length,
        coldWave: !!state.settings?.coldWave,
      });
      const res = await client.send(
        new ConverseCommand({
          modelId: process.env.BEDROCK_MODEL_ID,
          system: [
            {
              text: "You are WarmRoute Copilot for Delhi winter relief logistics. Answer concisely using ONLY the provided live JSON state. Never fabricate quantities.",
            },
          ],
          messages: [
            {
              role: "user",
              content: [{ text: `Live state: ${context}\n\nQuestion: ${query}` }],
            },
          ],
        }),
      );
      const text = res.output?.message?.content?.[0]?.text;
      if (text) return { reply: text, source: "bedrock" };
    } catch {
      // Fall back to deterministic operational response if Bedrock is unavailable
    }
  }

  const low = query.toLowerCase();
  const hubs = state.sites.filter((s) => !s.type);
  const shelters = state.sites.filter((s) => s.type && s.n > 0);
  if (low.includes("fulfil") || low.includes("inventory")) {
    const items = [...new Set(state.sites.map((s) => s.item))];
    return {
      source: "local",
      reply: items
        .map((it) => {
          const sup = hubs.filter((s) => s.item === it).reduce((a, b) => a + b.n, 0);
          const dem = shelters.filter((s) => s.item === it).reduce((a, b) => a + b.n, 0);
          return `• ${it}: ${sup} available vs ${dem} needed (${sup >= dem ? "Sufficient, +" + (sup - dem) : "Shortage of " + (dem - sup)})`;
        })
        .join("\n"),
    };
  }
  const urgentList = shelters
    .slice()
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.n - a.n)
    .slice(0, 3);
  return {
    source: "local",
    reply: urgentList.length
      ? "Top shelters needing support:\n" +
        urgentList
          .map((s) => `• ${s.name}: ${s.n} ${s.item}${s.urgent ? " (Urgent)" : ""}`)
          .join("\n")
      : "All shelter requests are currently fulfilled.",
  };
}
