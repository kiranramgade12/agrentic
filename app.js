// KrishiMitra AI — UI wiring.
const $ = (id) => document.getElementById(id);

// Populate language list
$("lang").innerHTML = Object.entries(LANGS).map(([k, l]) => `<option value="${k}">${l.label}</option>`).join("");
$("lang").addEventListener("change", refreshHint);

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
  const lang = LANGS[$("lang").value] || LANGS.en;
  $("modeHint").textContent = apiKey
    ? `Mode: Agents + Gemini (${model}). The full plan will be written in ${lang.label.split(" · ").pop()}.`
    : "Mode: offline rule engine (no API key needed)." + ($("lang").value !== "en" ? " Offline mode translates headings only. Add a Gemini key in ⚙️ for a fully translated plan." : " Add a Gemini key in ⚙️ for LLM synthesis.");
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
    }
  } catch (_) {}
  refreshHint();
});
$("clearKey").onclick = () => {
  try { localStorage.removeItem("km_key"); } catch (_) {}
  $("apiKey").value = "";
  refreshHint();
  $("settings").close("clear");
};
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
  const btn = $("runBtn"), lbl = btn.querySelector(".label");
  btn.disabled = true; btn.classList.add("busy"); lbl.textContent = "Agents working…";
  $("cards").innerHTML = ""; $("plan").innerHTML = `<div class="placeholder"><span>⏳</span><p>Specialists are working…</p></div>`;
  const ctx = {
    farm: {
      location: $("location").value.trim(), place: Search.selected, crop: $("crop").value, stage: $("stage").value,
      land: parseFloat($("land").value) || 1, irrigation: $("irrigation").value,
      lang: $("lang").value, kcc: $("kcc").value, question: $("question").value.trim()
    },
    llm: getLLM()
  };
  try {
    const trace = makeTrace();
    if (window.innerWidth < 1150) document.querySelector(".trace-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    await new Orchestrator().run(ctx, trace);
    renderCards(ctx);
    ActUI.attach(ctx, trace);
    $("plan").innerHTML = ctx.planHtml;
    lastPlanText = $("plan").innerText;
    $("speakBtn").disabled = false; $("copyBtn").disabled = false;
  } catch (err) {
    $("plan").innerHTML = `<p style="color:var(--red)">Something went wrong: ${err.message}</p>`;
  } finally {
    btn.disabled = false; btn.classList.remove("busy"); lbl.textContent = "▶ Run agents again";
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
  u.lang = LANGS[$("lang").value].voice;
  const v = speechSynthesis.getVoices().find((x) => x.lang.replace("_", "-").toLowerCase() === u.lang.toLowerCase());
  if (v) u.voice = v;
  speechSynthesis.speak(u);
};

// One-tap demo scenarios
const PRESETS = {
  jath:     { location: "Jath, Sangli", crop: "pomegranate", stage: "vegetative", land: 2.5, irrigation: "borewell", lang: "mr", kcc: "no", question: "Should I irrigate or spray this week, and should I sell now or wait?" },
  yavatmal: { location: "Yavatmal", crop: "cotton", stage: "flowering", land: 4, irrigation: "rainfed", lang: "hi", kcc: "yes", question: "Is there pest risk this week, and do I need water?" },
  nashik:   { location: "Lasalgaon, Nashik", crop: "onion", stage: "harvest", land: 3, irrigation: "drip", lang: "en", kcc: "no", question: "Should I sell my onions now or hold?" }
};
document.querySelectorAll("#presets .chip").forEach((chip) => chip.addEventListener("click", () => {
  const p = PRESETS[chip.dataset.preset];
  for (const [k, v] of Object.entries(p)) $(k).value = v;
  Search.clear();
  document.querySelectorAll("#presets .chip").forEach((c) => c.classList.toggle("on", c === chip));
  $("farmForm").requestSubmit();
}));

// ---------- Village search (autocomplete) ----------
const Search = (() => {
  const input = $("location"), list = $("suggest"), picked = $("picked");
  let selected = null, items = [], active = -1, timer = null, seq = 0;
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const highlight = (name, q) => {
    const i = name.toLowerCase().indexOf(q.toLowerCase());
    return i < 0 ? esc(name) : esc(name.slice(0, i)) + "<mark>" + esc(name.slice(i, i + q.length)) + "</mark>" + esc(name.slice(i + q.length));
  };
  const open = (html) => { list.innerHTML = html; list.hidden = false; input.setAttribute("aria-expanded", "true"); };
  const close = () => { list.hidden = true; active = -1; input.setAttribute("aria-expanded", "false"); };
  const label = (p) => [p.name, p.district && p.district !== p.name ? p.district : "", p.admin].filter(Boolean).join(", ");

  function choose(p) {
    selected = p;
    input.value = [p.name, p.district && p.district !== p.name ? p.district : ""].filter(Boolean).join(", ");
    picked.textContent = `✓ ${label(p)} · ${p.lat.toFixed(3)}°N, ${p.lon.toFixed(3)}°E`;
    close();
  }
  function render(q) {
    if (!items.length) return open(`<li class="info">No village found for “${esc(q)}”. Try a nearby town or district.</li>`);
    open(items.map((p, i) => `<li role="option" data-i="${i}" class="${i === active ? "active" : ""}">
      <span class="pin">${p.kind && p.kind.startsWith("PPLA") ? "🏙️" : "🏡"}</span>
      <span>${highlight(p.name, q)}<small>${esc([p.district, p.admin].filter(Boolean).join(", "))}</small></span></li>`).join(""));
  }
  async function lookup(q) {
    const my = ++seq;
    open(`<li class="info">Searching…</li>`);
    try {
      const res = await Tools.searchPlaces(q.split(",")[0].trim());
      if (my !== seq) return;               // a newer keystroke won
      items = res; active = items.length ? 0 : -1; render(q.split(",")[0].trim());
    } catch (_) {
      if (my === seq) open(`<li class="info">Search needs internet. You can still type the name and press Run.</li>`);
    }
  }
  input.addEventListener("input", () => {
    selected = null; picked.textContent = "";
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return close();
    timer = setTimeout(() => lookup(q), 250);
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden || !items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % items.length; render(input.value.split(",")[0].trim()); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + items.length) % items.length; render(input.value.split(",")[0].trim()); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(items[active]); }
    else if (e.key === "Escape") close();
  });
  list.addEventListener("mousedown", (e) => {   // mousedown fires before the input loses focus
    const li = e.target.closest("li[data-i]"); if (!li) return;
    e.preventDefault(); choose(items[+li.dataset.i]);
  });
  input.addEventListener("blur", () => setTimeout(close, 120));
  input.addEventListener("focus", () => { if (items.length && !selected && input.value.trim().length >= 2) render(input.value.split(",")[0].trim()); });

  // 📍 Use my location
  $("gpsBtn").addEventListener("click", () => {
    if (!navigator.geolocation) { picked.textContent = "Location not available on this device."; return; }
    const b = $("gpsBtn"); b.classList.add("busy"); picked.textContent = "Finding your location…";
    navigator.geolocation.getCurrentPosition((pos) => {
      b.classList.remove("busy");
      choose({ name: "My farm (GPS)", district: "", admin: "", lat: pos.coords.latitude, lon: pos.coords.longitude });
    }, () => { b.classList.remove("busy"); picked.textContent = "Couldn't get your location. Please search your village instead."; },
    { enableHighAccuracy: true, timeout: 10000 });
  });

  return { get selected() { return selected; }, clear() { selected = null; items = []; picked.textContent = ""; close(); } };
})();
