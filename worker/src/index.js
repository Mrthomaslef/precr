// PréCR — relais Cloudflare Worker vers l'API Claude.
// La clé API reste ici (secret ANTHROPIC_API_KEY), jamais dans la page publique.
import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt.js";

const MODEL = "claude-opus-5-5";
const MAX_INPUT_CHARS = 30000;
const ALLOWED_ORIGINS = [
  "https://mrthomaslef.github.io",
  "http://localhost:8787",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "null", // file://
];

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(status, body, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// Comparaison à temps constant du code d'accès.
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function apiErrorMessage(err) {
  if (err instanceof Anthropic.AuthenticationError) return "Clé API Anthropic invalide (secret du serveur à vérifier).";
  if (err instanceof Anthropic.PermissionDeniedError) return "Accès refusé par l'API Anthropic (crédit ou droits du compte).";
  if (err instanceof Anthropic.RateLimitError) return "Trop de requêtes ou limite de dépense atteinte, réessayez dans un instant.";
  if (err instanceof Anthropic.BadRequestError) return `Requête refusée par l'API : ${err.message}`;
  if (err instanceof Anthropic.APIConnectionError) return "Impossible de joindre l'API Anthropic.";
  if (err instanceof Anthropic.APIError) return `Erreur API ${err.status ?? ""} : ${err.message}`;
  return `Erreur inattendue : ${err?.message || err}`;
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin);
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method === "GET" && url.pathname === "/health") {
      return json(200, { ok: true, model: MODEL, configured: Boolean(env.ANTHROPIC_API_KEY && env.ACCESS_CODE) }, cors);
    }
    if (request.method !== "POST" || url.pathname !== "/generate") return json(404, { error: "Route inconnue." }, cors);

    if (!env.ANTHROPIC_API_KEY || !env.ACCESS_CODE) return json(500, { error: "Serveur non configuré (secrets manquants)." }, cors);
    if (!safeEqual(request.headers.get("X-Access-Code") || "", env.ACCESS_CODE)) {
      return json(401, { error: "Code d'accès incorrect." }, cors);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: "Corps de requête JSON invalide." }, cors);
    }
    const { examLabel, kind, side, indication = "", findings = "", template = "", mode = "full", styleExamples = "", speed = "rapide" } = body || {};
    if (!findings.trim() || !template.trim() || !examLabel) return json(400, { error: "Constatations, examen et trame sont requis." }, cors);
    const totalChars = [examLabel, indication, findings, template, styleExamples].join("").length;
    if (totalChars > MAX_INPUT_CHARS) return json(413, { error: "Texte trop long." }, cors);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const userMessage = buildUserMessage({ examLabel, kind, side, indication, findings, template, mode, styleExamples });

    // Effort « low » = rapide (vacation), « medium » = soigné (tumeurs, cas complexes).
    const effort = speed === "soigne" ? "medium" : "low";

    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const enc = new TextEncoder();

    const pump = (async () => {
      try {
        // fallbacks "default" : si le modèle décline (filtre de sécurité), l'API relance
        // automatiquement la même requête sur le modèle de repli recommandé.
        const stream = client.beta.messages.stream({
          model: MODEL,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort },
          system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: userMessage }],
        });
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            await writer.write(enc.encode(event.delta.text));
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          await writer.write(enc.encode("\n\n[Génération interrompue par le filtre de sécurité de l'IA. Reformulez les constatations.]"));
        } else if (final.stop_reason === "max_tokens") {
          await writer.write(enc.encode("\n\n[Texte tronqué : longueur maximale atteinte.]"));
        }
      } catch (err) {
        await writer.write(enc.encode(`\n\n[ERREUR] ${apiErrorMessage(err)}`));
      } finally {
        await writer.close();
      }
    })();
    ctx.waitUntil(pump);

    return new Response(readable, {
      status: 200,
      headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  },
};
