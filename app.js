/* PréCR — logique de l'interface */
(() => {
  "use strict";

  const DEFAULT_SERVER = ""; // renseigné après déploiement du Worker
  const MARKER = "===POINTS À VÉRIFIER===";
  const TEMPLATES = window.PRECR_TEMPLATES || [];

  const $ = (s) => document.querySelector(s);
  const store = {
    get: (k, d = "") => localStorage.getItem("precr_" + k) ?? d,
    set: (k, v) => localStorage.setItem("precr_" + k, v),
    del: (k) => localStorage.removeItem("precr_" + k),
  };

  const state = {
    exam: store.get("exam", TEMPLATES[0]?.id),
    side: "",
    mode: "full",
    speed: "rapide",
    busy: false,
    controller: null,
  };

  // ---------- utilitaires ----------
  function toast(msg, ms = 2600) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), ms);
  }
  const haptic = (p = 12) => navigator.vibrate && navigator.vibrate(p);
  const serverUrl = () => (store.get("server", DEFAULT_SERVER) || "").replace(/\/+$/, "");
  const accessCode = () => sessionStorage.getItem("precr_code") || store.get("code");
  const currentTpl = () => TEMPLATES.find((t) => t.id === state.exam) || TEMPLATES[0];
  const templateText = (t) => store.get("tpl_" + t.id) || t.template;

  // ---------- examens ----------
  function renderChips() {
    const box = $("#exam-chips");
    box.innerHTML = "";
    let group = null;
    for (const t of TEMPLATES) {
      if (t.group !== group) {
        group = t.group;
        const g = document.createElement("div");
        g.className = "chip-group";
        g.textContent = group;
        box.appendChild(g);
      }
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (t.id === state.exam ? " on" : "");
      b.textContent = t.label + (store.get("tpl_" + t.id) ? " ✎" : "");
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", t.id === state.exam);
      b.onclick = () => {
        state.exam = t.id;
        store.set("exam", t.id);
        haptic(8);
        renderChips();
      };
      box.appendChild(b);
    }
    $("#side-field").classList.toggle("disabled", !currentTpl()?.side);
  }

  function bindSeg(sel, key, attr) {
    const seg = $(sel);
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      seg.querySelectorAll("button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      state[key] = b.dataset[attr];
      haptic(8);
    });
  }

  // ---------- garde-fou anonymisation ----------
  function identityWarnings(text) {
    const checks = [
      [/\b\d{7,}\b/, "suite de 7 chiffres ou plus (IPP / NIP ?)"],
      [/\bn[ée]e?\s+le\b/i, "« né(e) le »"],
      [/\b(?:M\.|Mme|Mlle|Monsieur|Madame|Mr)\s+[A-ZÀ-Ý][\wÀ-ÿ'-]+/, "civilité suivie d'un nom"],
      [/\b[A-ZÀ-Ý]{3,}\s+[A-ZÀ-Ý][a-zà-ÿ]{2,}\b/, "NOM Prénom ?"],
      [/[\w.+-]+@[\w-]+\.[\w.]+/, "adresse e-mail"],
      [/(?:\+33|0)[1-9](?:[\s.-]?\d{2}){4}/, "numéro de téléphone"],
    ];
    return checks.filter(([re]) => re.test(text)).map(([, label]) => label);
  }

  // ---------- génération ----------
  function splitOutput(full) {
    const i = full.indexOf(MARKER);
    if (i === -1) return { cr: full, verif: "" };
    return { cr: full.slice(0, i).trimEnd(), verif: full.slice(i + MARKER.length).trim() };
  }

  function renderVerify(verif, cr) {
    const box = $("#verify");
    const body = $("#verify-body");
    const items = verif.split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
    const missing = (cr.match(/\[[^\]]*(?:à préciser|côté)[^\]]*\]/gi) || []).length;
    if (missing) items.unshift(`${missing} marqueur(s) [à préciser] à compléter dans le texte.`);
    if (!items.length) { box.hidden = true; return; }
    body.innerHTML = "";
    const ul = document.createElement("ul");
    for (const it of items) {
      const li = document.createElement("li");
      li.textContent = it;
      ul.appendChild(li);
    }
    body.appendChild(ul);
    box.hidden = false;
  }

  async function generate() {
    if (state.busy) { state.controller?.abort(); return; }
    const findings = $("#findings").value.trim();
    const indication = $("#indication").value.trim();
    if (!findings) { toast("Dictez ou tapez d'abord les constatations."); $("#findings").focus(); return; }
    if (!serverUrl() || !accessCode()) { toast("Renseignez l'adresse du serveur et le code d'accès."); openSettings(); return; }

    const warn = identityWarnings(findings + "\n" + indication);
    if (warn.length && !confirm(`Données possiblement identifiantes détectées :\n- ${warn.join("\n- ")}\n\nAucune donnée patient ne doit être envoyée. Envoyer quand même ?`)) return;

    const tpl = currentTpl();
    const side = tpl.side ? state.side : "";
    const template = templateText(tpl).replaceAll("{COTE}", side || "[côté à préciser]");

    state.busy = true;
    state.controller = new AbortController();
    document.body.classList.add("generating");
    $("#btn-generate").textContent = "■ Arrêter";
    $("#btn-copy").disabled = true;
    $("#verify").hidden = true;
    $("#output").value = "";
    haptic(15);

    let full = "";
    try {
      const res = await fetch(serverUrl() + "/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Access-Code": accessCode() },
        body: JSON.stringify({
          examLabel: tpl.label, kind: tpl.kind, side, indication, findings, template,
          mode: state.mode, speed: state.speed, styleExamples: store.get("style"),
        }),
        signal: state.controller.signal,
      });
      if (!res.ok) {
        let msg = `Erreur ${res.status}`;
        try { msg = (await res.json()).error || msg; } catch {}
        if (res.status === 401) { sessionStorage.removeItem("precr_code"); store.del("code"); }
        throw new Error(msg);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        full += dec.decode(value, { stream: true });
        const { cr } = splitOutput(full);
        $("#output").value = cr;
      }
      const { cr, verif } = splitOutput(full);
      $("#output").value = cr;
      renderVerify(verif, cr);
      sessionStorage.setItem("precr_output", cr);
      $("#btn-copy").disabled = !cr.trim();
      if (cr.includes("[ERREUR]")) toast("Erreur pendant la génération, voir le texte.");
      else toast("Pré-CR prêt. Relisez avant de copier.");
      haptic([10, 40, 10]);
    } catch (e) {
      if (e.name === "AbortError") toast("Génération arrêtée.");
      else {
        toast(e.message || "Échec de la génération.", 4500);
        setStatus(false);
      }
    } finally {
      state.busy = false;
      document.body.classList.remove("generating");
      $("#btn-generate").textContent = "Générer le pré-CR";
      $("#btn-copy").disabled = !$("#output").value.trim();
    }
  }

  async function copyOutput() {
    const text = $("#output").value.trim();
    if (!text) return;
    if (/\[[^\]]*à préciser[^\]]*\]/i.test(text) && !confirm("Il reste des marqueurs [à préciser]. Copier quand même ?")) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = $("#output");
      ta.select();
      document.execCommand("copy");
    }
    haptic(12);
    toast("CR copié, collez-le dans le logiciel de compte-rendu.");
  }

  // ---------- dictée vocale ----------
  function setupMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const btn = $("#btn-mic");
    if (!SR) { btn.title = "Dictée vocale non disponible dans ce navigateur (utilisez Chrome ou Edge)"; btn.disabled = true; return; }
    const rec = new SR();
    rec.lang = "fr-FR";
    rec.continuous = true;
    rec.interimResults = false;
    let on = false;
    const spoken = (s) => s
      .replace(/\s*\b(?:à la ligne|retour à la ligne|nouvelle ligne)\b\s*/gi, "\n")
      .replace(/\s*\bpoint virgule\b/gi, " ;")
      .replace(/\s*\bvirgule\b/gi, ",")
      .replace(/\s*\bdeux points\b/gi, " :")
      .replace(/\s*\bpoint\b(?!\s*d)/gi, ".")
      .replace(/\s*\bouvrez la parenthèse\b\s*/gi, " (")
      .replace(/\s*\bfermez la parenthèse\b/gi, ")");
    rec.onresult = (ev) => {
      const ta = $("#findings");
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (!ev.results[i].isFinal) continue;
        let chunk = spoken(ev.results[i][0].transcript.trim());
        const before = ta.value;
        const sep = before && !/[\s\n]$/.test(before) ? " " : "";
        ta.value = before + sep + chunk;
      }
      sessionStorage.setItem("precr_findings", ta.value);
    };
    rec.onend = () => { if (on) { try { rec.start(); } catch {} } else btn.classList.remove("rec"); };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { on = false; toast("Micro refusé par le navigateur."); }
    };
    btn.onclick = () => {
      on = !on;
      btn.classList.toggle("rec", on);
      btn.textContent = on ? "■ Stop" : "🎙 Dicter";
      haptic(10);
      if (on) { try { rec.start(); } catch {} } else rec.stop();
    };
  }

  // ---------- réglages & trames ----------
  function openSettings() {
    $("#set-url").value = serverUrl();
    $("#set-code").value = accessCode() || "";
    $("#set-remember").checked = Boolean(store.get("code"));
    $("#set-style").value = store.get("style");
    $("#dlg-settings").showModal();
  }
  $("#dlg-settings").addEventListener("close", () => {
    if ($("#dlg-settings").returnValue !== "save") return;
    store.set("server", $("#set-url").value.trim());
    const code = $("#set-code").value.trim();
    sessionStorage.setItem("precr_code", code);
    if ($("#set-remember").checked) store.set("code", code); else store.del("code");
    store.set("style", $("#set-style").value);
    toast("Réglages enregistrés.");
    checkHealth();
  });

  function openTemplate() {
    const t = currentTpl();
    $("#tpl-title").textContent = "Ma trame : " + t.label;
    $("#tpl-text").value = templateText(t);
    $("#dlg-template").showModal();
  }
  $("#tpl-reset").onclick = () => { $("#tpl-text").value = currentTpl().template; };
  $("#dlg-template").addEventListener("close", () => {
    if ($("#dlg-template").returnValue !== "save") return;
    const t = currentTpl();
    const v = $("#tpl-text").value.trim();
    if (!v || v === t.template.trim()) store.del("tpl_" + t.id); else store.set("tpl_" + t.id, v);
    renderChips();
    toast("Trame enregistrée.");
  });

  // ---------- état du serveur ----------
  function setStatus(ok, title) {
    const s = $("#status");
    s.classList.toggle("ok", ok === true);
    s.classList.toggle("ko", ok === false);
    s.title = title || (ok ? "Serveur joignable" : "Serveur injoignable ou non configuré");
  }
  async function checkHealth() {
    if (!serverUrl()) { setStatus(null, "Serveur non configuré"); return; }
    try {
      const r = await fetch(serverUrl() + "/health", { cache: "no-store" });
      const j = await r.json();
      setStatus(Boolean(j.ok && j.configured), j.configured ? `Serveur prêt (${j.model})` : "Serveur joignable mais non configuré");
    } catch { setStatus(false); }
  }

  // ---------- pull-to-refresh (tactile + souris) ----------
  function setupPTR() {
    const ptr = $("#ptr");
    let startY = null, dist = 0;
    const isField = (el) => el.closest("textarea, input, dialog, .seg, .chips");
    const begin = (y, target) => { if (window.scrollY <= 0 && !isField(target)) { startY = y; dist = 0; } };
    const move = (y) => {
      if (startY === null) return;
      dist = Math.max(0, Math.min(110, y - startY));
      ptr.style.transform = `translate(-50%, ${dist - 48}px) rotate(${dist * 3}deg)`;
    };
    const end = () => {
      if (startY === null) return;
      if (dist > 75) { ptr.classList.add("spin"); haptic(20); setTimeout(() => location.reload(), 250); }
      else ptr.style.transform = "translate(-50%, -48px)";
      startY = null;
    };
    window.addEventListener("touchstart", (e) => begin(e.touches[0].clientY, e.target), { passive: true });
    window.addEventListener("touchmove", (e) => move(e.touches[0].clientY), { passive: true });
    window.addEventListener("touchend", end);
    window.addEventListener("mousedown", (e) => begin(e.clientY, e.target));
    window.addEventListener("mousemove", (e) => { if (e.buttons) move(e.clientY); });
    window.addEventListener("mouseup", end);
  }

  // ---------- init ----------
  function init() {
    renderChips();
    bindSeg("#side-seg", "side", "side");
    bindSeg("#mode-seg", "mode", "mode");
    bindSeg("#speed-seg", "speed", "speed");
    $("#findings").value = sessionStorage.getItem("precr_findings") || "";
    $("#indication").value = sessionStorage.getItem("precr_indication") || "";
    $("#output").value = sessionStorage.getItem("precr_output") || "";
    $("#btn-copy").disabled = !$("#output").value.trim();
    $("#findings").addEventListener("input", (e) => sessionStorage.setItem("precr_findings", e.target.value));
    $("#indication").addEventListener("input", (e) => sessionStorage.setItem("precr_indication", e.target.value));
    $("#output").addEventListener("input", (e) => { sessionStorage.setItem("precr_output", e.target.value); $("#btn-copy").disabled = !e.target.value.trim(); });
    $("#btn-generate").onclick = generate;
    $("#btn-copy").onclick = copyOutput;
    $("#btn-settings").onclick = openSettings;
    $("#btn-template").onclick = openTemplate;
    $("#btn-clear").onclick = () => {
      ["findings", "indication", "output"].forEach((k) => { $("#" + k).value = ""; sessionStorage.removeItem("precr_" + k); });
      $("#verify").hidden = true;
      $("#btn-copy").disabled = true;
      $("#findings").focus();
    };
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); generate(); }
    });
    setupMic();
    setupPTR();
    checkHealth();
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }
  init();
})();
