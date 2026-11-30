// KrishiMitra AI — UI wiring.
const $ = (id) => document.getElementById(id);

// Populate crop list
for (const [key, c] of Object.entries(KNOWLEDGE.crops)) {
  const o = document.createElement("option");
  o.value = key; o.textContent = `${c.label} · ${c.hi}`;
  if (key === "pomegranate") o.selected = true;
  $("crop").appendChild(o);
}

// LLM settings stored only in this browser
function getLLM() {
  let apiKey = "", model = "gemini-2.5-flash";
  try { apiKey = localStorage.getItem("km_key") || ""; model = localStorage.getItem("km_model") || model; } catch (_) {}
  return { apiKey, model };
}
function refreshHint() {
  const { apiKey, model } = getLLM();
  $("modeHint").textContent = apiKey
    ? `Mode: Agents + Gemini (${model}) for multilingual synthesis.`
    : "Mode: offline rule engine (no API key needed). Add a Gemini key in ⚙️ for LLM synthesis.";
}
$("settingsBtn").onclick = () => {
  const { apiKey, model } = getLLM();
  $("apiKey").value = apiKey; $("model").value = model;
  $("settings").showModal();
};
$("settings").addEventListener("close", () => {
  try {
    if ($("settings").returnValue === "save") {
      localStorage.setItem("km_key", $("apiKey").value.trim());
      localStorage.setItem("km_model", $("model").value.trim() || "gemini-2.5-flash");
    } else if ($("settings").returnValue === "clear") {
      localStorage.removeItem("km_key");
    }
  } catch (_) {}
  refreshHint();
});
refreshHint();

// Trace UI
function makeTrace() {
  const ol = $("trace");
  ol.innerHTML = "";
  return {
    start(agent, tool) {
      const li = document.createElement("li");
      li.className = "running";
      li.innerHTML = `<span class="agent">${agent.emoji} ${agent.name}</span><span class="tool">${tool}</span><div class="msg muted">working…</div>`;
      ol.appendChild(li);
      const t0 = performance.now();
      const finish = (cls, msg) => {
        li.className = cls;
        li.querySelector(".msg").innerHTML = `${msg} <span class="muted">(${Math.round(performance.now() - t0)} ms)</span>`;
      };
      return { done: (m) => finish("done", m), error: (m) => finish("error", m) };
    }
  };
}

function renderCards(ctx) {
  const riskColor = { Low: "green", Medium: "amber", High: "red" }[ctx.risk.level];
  const w = ctx.weather;
  $("cards").innerHTML = `
    <div class="card blue"><b>Weather 7d</b><span class="big">${w.minTemp}–${w.maxTemp}°C</span><br>${w.rainMm} mm rain · RH ≤ ${w.maxHumidity}%</div>
    <div class="card ${riskColor}"><b>Crop risk</b><span class="big">${ctx.risk.level}</span><br>${ctx.risk.risks.length} alert(s)</div>
    <div class="card ${ctx.irrigation.deficit ? "amber" : "green"}"><b>Water deficit</b><span class="big">${ctx.irrigation.deficit} mm</span><br>${ctx.irrigation.deficit ? "~" + (ctx.irrigation.litres / 1000).toFixed(0) + "k L to pump" : "rain is enough"}</div>
    <div class="card ${ctx.swarm.alert === "High" ? "red" : ctx.swarm.alert === "Watch" ? "amber" : "green"}"><b>Village swarm</b><span class="big">${ctx.swarm.alert}</span><br>pest ETA ~${ctx.swarm.etaDays} d</div>
    <div class="card ${ctx.claim.status === "event" ? "red" : "green"}"><b>Claim guardian</b><span class="big">${ctx.claim.status === "event" ? "Act now" : "All clear"}</span><br>${ctx.claim.status === "event" ? "72 h window open" : "watching 72 h"}</div>
    <div class="card green"><b>Market</b><span class="big">${ctx.market.decision}</span><br>₹${ctx.market.price.toLocaleString("en-IN")}/${ctx.market.unit} · ${ctx.market.trend >= 0 ? "▲" : "▼"} ${Math.abs(ctx.market.trend)}%</div>`;
}

let lastPlanText = "";
$("farmForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("runBtn");
  btn.disabled = true; btn.textContent = "Agents working…";
  $("cards").innerHTML = ""; $("plan").innerHTML = `<p class="muted">Specialists are working…</p>`;
  const ctx = {
    farm: {
      location: $("location").value.trim(), crop: $("crop").value, stage: $("stage").value,
      land: parseFloat($("land").value) || 1, irrigation: $("irrigation").value,
      lang: $("lang").value, kcc: $("kcc").value, question: $("question").value.trim()
    },
    llm: getLLM()
  };
  try {
    const trace = makeTrace();
    await new Orchestrator().run(ctx, trace);
    renderCards(ctx);
    ActUI.attach(ctx, trace);
    $("plan").innerHTML = ctx.planHtml;
    lastPlanText = $("plan").innerText;
    $("speakBtn").disabled = false; $("copyBtn").disabled = false;
  } catch (err) {
    $("plan").innerHTML = `<p style="color:var(--red)">Something went wrong: ${err.message}</p>`;
  } finally {
    btn.disabled = false; btn.textContent = "▶ Run agents";
  }
});

$("copyBtn").onclick = async () => {
  try { await navigator.clipboard.writeText(lastPlanText); $("copyBtn").textContent = "✅ Copied"; }
  catch (_) { $("copyBtn").textContent = "Copy failed"; }
  setTimeout(() => ($("copyBtn").textContent = "📋 Copy plan"), 1500);
};

$("speakBtn").onclick = () => {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(lastPlanText);
  u.lang = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" }[$("lang").value];
  speechSynthesis.speak(u);
};
