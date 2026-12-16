/**
 * Is the configured model still real?
 *
 * OpenRouter's catalogue decays. Twice now a model has simply stopped being
 * served and the app reported it as an unhelpful failure: the assistant page
 * was dead for weeks because `recursive/flint-v1.0:free` had been withdrawn,
 * and the app's own fallback default `google/gemini-2.0-flash-lite-001` had
 * been withdrawn too, so there was nothing to fall back to.
 *
 * This answers the question in one command, and lists what is currently free
 * and can actually call tools -- which is a much shorter list than "free".
 *
 *   npm run check:models
 */
import { getAiConfig } from "@/lib/ai";

type Model = {
  id: string;
  context_length?: number;
  pricing?: Record<string, string>;
  supported_parameters?: string[];
};

const free = (m: Model) =>
  Number(m.pricing?.prompt ?? "1") === 0 && Number(m.pricing?.completion ?? "1") === 0;
const tools = (m: Model) => (m.supported_parameters ?? []).includes("tools");
const reasons = (m: Model) => (m.supported_parameters ?? []).includes("reasoning");

async function main() {
  const cfg = await getAiConfig();
  const or = cfg.providers.openrouter;
  if (!or?.apiKey) {
    console.log("No OpenRouter key configured; nothing to check.");
    return;
  }

  const res = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { Authorization: `Bearer ${or.apiKey}` },
  });
  if (!res.ok) {
    console.log(`Could not list models: ${res.status}`);
    process.exit(1);
  }
  const { data } = (await res.json()) as { data: Model[] };
  const live = new Set(data.map((m) => m.id));

  // The models this app would actually reach for, in the order it would.
  const wanted = [
    [or.model, "configured in Settings"],
    [or.spec.models.standard, "built-in default (standard)"],
    [or.spec.models.cheap, "built-in default (cheap)"],
  ].filter(([id]) => id) as [string, string][];

  console.log(`${data.length} models live on OpenRouter\n`);
  let dead = 0;
  for (const [id, why] of wanted) {
    const ok = live.has(id);
    if (!ok) dead++;
    console.log(`  ${ok ? "LIVE" : "DEAD"}  ${id}  (${why})`);
  }

  const usable = data.filter((m) => free(m) && tools(m));
  console.log(`\nFree models that support tool calling: ${usable.length}`);
  console.log("(an agentic chat needs tool calling; [reasoning] ones spend the");
  console.log(" output budget thinking and are far slower -- see PLAN.md)\n");
  for (const m of usable.sort((a, b) => (b.context_length ?? 0) - (a.context_length ?? 0))) {
    console.log(
      `  ${String(m.context_length ?? 0).padStart(9)}  ${m.id}${reasons(m) ? "  [reasoning]" : ""}`,
    );
  }

  if (dead) {
    console.log(`\n${dead} model(s) the app would use no longer exist. Change them in Settings.`);
    process.exit(1);
  }
}

main();
