// KrishiMitra AI — agent runtime.
// An Orchestrator plans which specialist agents to call; each agent reads/writes a shared
// "blackboard" (context), calls its tools, and reports its reasoning to the trace.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Agent {
  constructor(name, emoji, role) { this.name = name; this.emoji = emoji; this.role = role; }
  async run(ctx, trace) { throw new Error("not implemented"); }
}

/* ---------------- Tools ---------------- */
const Tools = {
  // Village search: Indian places matching what the farmer has typed so far.
  async searchPlaces(q) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=en&format=json&countryCode=IN`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("search " + res.status);
    const data = await res.json();
    return (data.results || []).map((h) => ({
      name: h.name, district: h.admin2 || "", admin: h.admin1 || "", lat: h.latitude, lon: h.longitude,
      kind: h.feature_code, population: h.population || 0
    }));
  },

  async geocode(place) {
    const tries = [place, place.split(",")[0].trim()];
    for (const q of tries) {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      const hits = (data.results || []);
      const hit = hits.find((h) => h.country_code === "IN") || hits[0];
      if (hit) return { name: hit.name, admin: hit.admin1 || "", lat: hit.latitude, lon: hit.longitude };
    }
    throw new Error("Location not found");
  },

  async forecast(lat, lon) {
    const daily = [
      "temperature_2m_max", "temperature_2m_min", "precipitation_sum",
      "precipitation_probability_max", "relative_humidity_2m_max",
      "relative_humidity_2m_mean", "et0_fao_evapotranspiration", "wind_speed_10m_max"
    ].join(",");
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=${daily}&timezone=auto&forecast_days=7`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("Forecast API error " + res.status);
    return (await res.json()).daily;
  },

  // Deterministic fallback so the demo never breaks without internet.
  syntheticForecast() {
    const days = [...Array(7)].map((_, i) => {
      const d = new Date(); d.setDate(d.getDate() + i); return d.toISOString().slice(0, 10);
    });
    return {
      time: days,
      temperature_2m_max: [31, 32, 30, 29, 31, 33, 32],
      temperature_2m_min: [17, 18, 19, 19, 18, 17, 17],
      precipitation_sum: [0, 0, 6.2, 11.4, 1.0, 0, 0],
      precipitation_probability_max: [5, 10, 65, 80, 35, 10, 5],
      relative_humidity_2m_max: [70, 74, 88, 92, 84, 72, 68],
      relative_humidity_2m_mean: [52, 55, 72, 80, 66, 54, 50],
      et0_fao_evapotranspiration: [4.6, 4.8, 3.2, 2.6, 3.9, 4.9, 5.0],
      wind_speed_10m_max: [12, 14, 18, 20, 15, 11, 10]
    };
  },

  async gemini(apiKey, model, prompt) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 1200 }
      })
    });
    if (!res.ok) throw new Error("Gemini error " + res.status);
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
  }
};

/* ---------------- Specialist agents ---------------- */

class WeatherAgent extends Agent {
  constructor() { super("Weather Agent", "🌦️", "Fetches a live 7-day hyper-local forecast"); }
  async run(ctx, trace) {
    const t = trace.start(this, "geocode(\"" + ctx.farm.location + "\") → forecast(lat, lon)");
    let daily, source = "Open-Meteo (live)";
    try {
      // Use the exact place picked from search (or GPS); otherwise geocode the typed text.
      const place = ctx.farm.place || await Tools.geocode(ctx.farm.location);
      ctx.place = place;
      daily = await Tools.forecast(place.lat, place.lon);
    } catch (e) {
      daily = Tools.syntheticForecast();
      source = "offline sample forecast (network unavailable)";
      ctx.place = ctx.farm.place || { name: ctx.farm.location, admin: "", lat: null, lon: null };
    }
    const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
    const avg = (a) => sum(a) / a.length;
    const w = {
      source, daily,
      rainMm: +sum(daily.precipitation_sum).toFixed(1),
      rainDays: daily.precipitation_sum.filter((x) => x >= 2.5).length,
      maxTemp: Math.max(...daily.temperature_2m_max),
      minTemp: Math.min(...daily.temperature_2m_min),
      avgTemp: +avg(daily.temperature_2m_max.map((x, i) => (x + daily.temperature_2m_min[i]) / 2)).toFixed(1),
      maxHumidity: Math.max(...daily.relative_humidity_2m_max),
      avgHumidity: Math.round(avg(daily.relative_humidity_2m_mean)),
      et0: +sum(daily.et0_fao_evapotranspiration).toFixed(1),
      stage: ctx.farm.stage
    };
    // Best spray window: first day with low rain probability and moderate wind.
    const idx = daily.time.findIndex((_, i) =>
      (daily.precipitation_probability_max[i] ?? 0) < 30 && (daily.precipitation_sum[i] ?? 0) < 1 &&
      (daily.wind_speed_10m_max[i] ?? 0) < 15 &&
      ((daily.precipitation_probability_max[i + 1] ?? 0) < 50));
    w.sprayDay = idx >= 0 ? daily.time[idx] : null;
    ctx.weather = w;
    const where = [ctx.place.name, ctx.place.district !== ctx.place.name ? ctx.place.district : "", ctx.place.admin].filter(Boolean).join(", ");
    t.done(`${where}: ${w.minTemp}–${w.maxTemp}°C, ${w.rainMm} mm rain over ${w.rainDays} rainy day(s), humidity up to ${w.maxHumidity}%. Source: ${source}.`);
  }
}

class CropRiskAgent extends Agent {
  constructor() { super("Crop Health Agent", "🩺", "Predicts pest/disease and weather stress risk"); }
  async run(ctx, trace) {
    const t = trace.start(this, "rules.match(crop, stage, weather)");
    await sleep(250);
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    const w = ctx.weather;
    const risks = [];
    for (const d of crop.diseases) if (d.when(w)) risks.push({ type: "disease", name: d.name, action: d.action });
    if (w.maxTemp >= crop.heatStressC) risks.push({ type: "stress", name: `Heat stress (${w.maxTemp}°C forecast)`, action: "Irrigate in early morning/evening, use mulch, avoid spraying in afternoon heat." });
    if (w.minTemp <= crop.coldStressC) risks.push({ type: "stress", name: `Cold stress (${w.minTemp}°C forecast)`, action: "Light irrigation in the evening and smoke/cover for young plants on the coldest nights." });
    const level = risks.length >= 2 ? "High" : risks.length === 1 ? "Medium" : "Low";
    ctx.risk = { level, risks };
    t.done(`${level} risk — ${risks.length ? risks.map((r) => r.name).join("; ") : "no disease trigger matched this week"}.`);
  }
}

class IrrigationAgent extends Agent {
  constructor() { super("Irrigation Agent", "💧", "Computes the weekly water balance"); }
  async run(ctx, trace) {
    const t = trace.start(this, "waterBalance(cropNeed, ET0, forecastRain)");
    await sleep(200);
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    const w = ctx.weather;
    const stageNeed = crop.waterMmPerWeek[ctx.farm.stage];
    // Use the higher of the crop table and atmospheric demand (ET0 scaled by a typical crop factor).
    const need = Math.max(stageNeed, +(w.et0 * 0.8).toFixed(1));
    const effectiveRain = +(w.rainMm * 0.8).toFixed(1);
    const deficit = Math.max(0, +(need - effectiveRain).toFixed(1));
    const litres = Math.round(deficit * 4047 * ctx.farm.land); // 1 mm over 1 acre ≈ 4,047 L
    const efficiency = ctx.farm.irrigation === "drip" ? 0.9 : ctx.farm.irrigation === "canal" ? 0.5 : 0.65;
    const pumped = Math.round(litres / efficiency);
    let advice;
    if (deficit === 0) advice = "Skip irrigation this week — forecast rain covers the crop's need.";
    else if (ctx.farm.irrigation === "rainfed") advice = `Rain will fall short by ~${deficit} mm. Conserve moisture: mulch, hoeing, and protective irrigation from a farm pond if available.`;
    else {
      const rainyIdx = w.daily.precipitation_sum.findIndex((x) => x >= 5);
      advice = `Apply ~${deficit} mm this week (~${(pumped / 1000).toFixed(0)}k litres for ${ctx.farm.land} acres via ${ctx.farm.irrigation}).` +
        (rainyIdx >= 0 ? ` Rain is expected on ${w.daily.time[rainyIdx]} — irrigate before that only if the soil is dry, and skip the 2 days around it.` : " Split into 2–3 sessions, early morning.");
    }
    ctx.irrigation = { need, effectiveRain, deficit, litres: pumped, advice };
    t.done(`Need ${need} mm, effective rain ${effectiveRain} mm → deficit ${deficit} mm. ${advice}`);
  }
}

class MarketAgent extends Agent {
  constructor() { super("Market Agent", "📈", "Reads mandi price trends and advises sell / hold"); }
  async run(ctx, trace) {
    const t = trace.start(this, "mandiPrice(crop) [demo data] → sellOrHold()");
    await sleep(250);
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    const p = crop.price;
    let decision, why;
    const heavyRainSoon = ctx.weather.daily.precipitation_sum.slice(0, 4).some((x) => x >= 10);
    if (ctx.farm.stage !== "harvest") {
      decision = "Plan ahead"; why = `Crop is not at harvest yet. Price trend is ${p.trend7d >= 0 ? "+" : ""}${p.trend7d}% this week — keep tracking; register on e-NAM to compare mandis before harvest.`;
    } else if (heavyRainSoon) {
      decision = "Sell / protect now"; why = "Heavy rain is expected within 4 days — harvest and sell or store under cover to avoid quality loss.";
    } else if (p.trend7d >= 3) {
      decision = "Hold 1 week"; why = `Prices are rising (+${p.trend7d}% in 7 days). If you have dry storage, holding a few days may fetch more.`;
    } else if (p.trend7d <= -3) {
      decision = "Sell now"; why = `Prices are falling (${p.trend7d}% in 7 days). Sell in tranches now to limit further loss.`;
    } else {
      decision = "Sell in tranches"; why = "Prices are stable — sell part now and part next week to average out risk.";
    }
    ctx.market = { price: p.today, unit: crop.unit, trend: p.trend7d, msp: p.msp, decision, why };
    t.done(`₹${p.today.toLocaleString("en-IN")}/${crop.unit} (demo), 7-day trend ${p.trend7d}%. Decision: ${decision}.`);
  }
}

class SchemeAgent extends Agent {
  constructor() { super("Scheme Agent", "🏛️", "Matches the farmer to government schemes"); }
  async run(ctx, trace) {
    const t = trace.start(this, "eligibility(farmProfile, schemes[])");
    await sleep(200);
    const matches = KNOWLEDGE.schemes.filter((s) => s.eligible(ctx.farm));
    // Prioritise: insurance first if risk is not low, then credit, then water.
    const order = ["pmfby", "pmkisan", "kcc", "pmksy", "kusum", "shc", "enam"];
    if (ctx.risk && ctx.risk.level === "Low") order.splice(0, 1), order.push("pmfby");
    matches.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    ctx.schemes = matches.slice(0, 4);
    t.done(`${matches.length} schemes match; top picks: ${ctx.schemes.map((s) => s.name).join(", ")}.`);
  }
}

/* ---------------- Synthesizer ---------------- */

const I18N = {
  en: { today: "Do this week", risk: "Crop health", water: "Water", market: "Market", schemes: "Schemes you can use", spray: "Best spray window", none: "No safe spray window in the next 7 days — wait." },
  hi: { today: "इस हफ्ते करें", risk: "फसल स्वास्थ्य", water: "सिंचाई", market: "बाज़ार", schemes: "आपके लिए सरकारी योजनाएँ", spray: "छिड़काव का सही दिन", none: "अगले 7 दिनों में सुरक्षित छिड़काव का दिन नहीं — रुकें।" },
  mr: { today: "या आठवड्यात करा", risk: "पीक आरोग्य", water: "पाणी", market: "बाजार", schemes: "तुमच्यासाठी सरकारी योजना", spray: "फवारणीसाठी योग्य दिवस", none: "पुढील ७ दिवसांत सुरक्षित फवारणी दिवस नाही — थांबा." },
  gu: { today: "આ અઠવાડિયે કરો", schemes: "તમારા માટે સરકારી યોજનાઓ", spray: "છંટકાવ માટે યોગ્ય દિવસ", none: "આગામી 7 દિવસમાં છંટકાવ માટે સુરક્ષિત દિવસ નથી — રાહ જુઓ." },
  pa: { today: "ਇਸ ਹਫ਼ਤੇ ਕਰੋ", schemes: "ਤੁਹਾਡੇ ਲਈ ਸਰਕਾਰੀ ਯੋਜਨਾਵਾਂ", spray: "ਛਿੜਕਾਅ ਲਈ ਸਹੀ ਦਿਨ", none: "ਅਗਲੇ 7 ਦਿਨਾਂ ਵਿੱਚ ਛਿੜਕਾਅ ਲਈ ਸੁਰੱਖਿਅਤ ਦਿਨ ਨਹੀਂ — ਉਡੀਕ ਕਰੋ।" },
  bn: { today: "এই সপ্তাহে করুন", schemes: "আপনার জন্য সরকারি প্রকল্প", spray: "স্প্রে করার সঠিক দিন", none: "আগামী ৭ দিনে স্প্রে করার নিরাপদ দিন নেই — অপেক্ষা করুন।" },
  ta: { today: "இந்த வாரம் செய்ய வேண்டியவை", schemes: "உங்களுக்கான அரசுத் திட்டங்கள்", spray: "தெளிப்பதற்கு ஏற்ற நாள்", none: "அடுத்த 7 நாட்களில் தெளிக்க பாதுகாப்பான நாள் இல்லை — காத்திருங்கள்." },
  te: { today: "ఈ వారం చేయవలసినవి", schemes: "మీ కోసం ప్రభుత్వ పథకాలు", spray: "పిచికారీకి సరైన రోజు", none: "రాబోయే 7 రోజుల్లో పిచికారీకి సురక్షితమైన రోజు లేదు — వేచి ఉండండి." },
  kn: { today: "ಈ ವಾರ ಮಾಡಬೇಕಾದವು", schemes: "ನಿಮಗಾಗಿ ಸರ್ಕಾರಿ ಯೋಜನೆಗಳು", spray: "ಸಿಂಪಡಣೆಗೆ ಸೂಕ್ತ ದಿನ", none: "ಮುಂದಿನ 7 ದಿನಗಳಲ್ಲಿ ಸಿಂಪಡಣೆಗೆ ಸುರಕ್ಷಿತ ದಿನವಿಲ್ಲ — ಕಾಯಿರಿ." },
  ml: { today: "ഈ ആഴ്ച ചെയ്യേണ്ടവ", schemes: "നിങ്ങൾക്കുള്ള സർക്കാർ പദ്ധതികൾ", spray: "തളിക്കാൻ അനുയോജ്യമായ ദിവസം", none: "അടുത്ത 7 ദിവസത്തിൽ തളിക്കാൻ സുരക്ഷിതമായ ദിവസമില്ല — കാത്തിരിക്കുക." },
  or: { today: "ଏହି ସପ୍ତାହରେ କରନ୍ତୁ", schemes: "ଆପଣଙ୍କ ପାଇଁ ସରକାରୀ ଯୋଜନା", spray: "ସ୍ପ୍ରେ ପାଇଁ ଉପଯୁକ୍ତ ଦିନ", none: "ଆଗାମୀ 7 ଦିନରେ ସ୍ପ୍ରେ ପାଇଁ ସୁରକ୍ଷିତ ଦିନ ନାହିଁ — ଅପେକ୍ଷା କରନ୍ତୁ।" }
};

// Language catalogue: display name, Gemini instruction, and speech voice code.
const LANGS = {
  en: { label: "English", llm: "simple English", voice: "en-IN" },
  hi: { label: "हिन्दी · Hindi", llm: "simple Hindi (Devanagari script)", voice: "hi-IN" },
  mr: { label: "मराठी · Marathi", llm: "simple Marathi (Devanagari script)", voice: "mr-IN" },
  gu: { label: "ગુજરાતી · Gujarati", llm: "simple Gujarati (Gujarati script)", voice: "gu-IN" },
  pa: { label: "ਪੰਜਾਬੀ · Punjabi", llm: "simple Punjabi (Gurmukhi script)", voice: "pa-IN" },
  bn: { label: "বাংলা · Bengali", llm: "simple Bengali (Bengali script)", voice: "bn-IN" },
  ta: { label: "தமிழ் · Tamil", llm: "simple Tamil (Tamil script)", voice: "ta-IN" },
  te: { label: "తెలుగు · Telugu", llm: "simple Telugu (Telugu script)", voice: "te-IN" },
  kn: { label: "ಕನ್ನಡ · Kannada", llm: "simple Kannada (Kannada script)", voice: "kn-IN" },
  ml: { label: "മലയാളം · Malayalam", llm: "simple Malayalam (Malayalam script)", voice: "ml-IN" },
  or: { label: "ଓଡ଼ିଆ · Odia", llm: "simple Odia (Odia script)", voice: "or-IN" }
};

class SynthesizerAgent extends Agent {
  constructor() { super("Synthesizer Agent", "🧠", "Turns specialist outputs into one prioritised plan"); }

  templatePlan(ctx) {
    const L = I18N[ctx.farm.lang];
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    const cropName = crop[ctx.farm.lang] || crop.label;
    const steps = [];
    if (ctx.risk.risks.length) steps.push(...ctx.risk.risks.map((r) => `<b>${r.name}:</b> ${r.action}`));
    steps.push(ctx.irrigation.advice);
    steps.push(`<b>${L.spray}:</b> ${ctx.weather.sprayDay || L.none}`);
    steps.push(`<b>${ctx.market.decision}:</b> ${ctx.market.why}`);
    if (ctx.swarm && ctx.swarm.alert !== "Low") steps.unshift(`<b>🐛 Village early warning (${ctx.swarm.alert}):</b> ${ctx.swarm.advice}`);
    if (ctx.claim && ctx.claim.status === "event") steps.unshift(`<b>🛡️ Insurance claim:</b> ${ctx.claim.event.peril} detected on ${ctx.claim.event.date}. Report it before ${new Date(ctx.claim.deadline).toLocaleString("en-IN")} — the draft is ready in the Claim Guardian tab.`);
    return `
      <p><b>${cropName}</b> · ${ctx.place.name}${ctx.place.admin ? ", " + ctx.place.admin : ""} · ${ctx.farm.land} acres</p>
      <h3>✅ ${L.today}</h3><ol>${steps.map((s) => `<li>${s}</li>`).join("")}</ol>
      <h3>🏛️ ${L.schemes}</h3>
      <ul>${ctx.schemes.map((s) => `<li><b>${s.name}</b> — ${s.benefit} <a href="${s.portal}" target="_blank" rel="noopener">Apply / check ↗</a></li>`).join("")}</ul>
      ${ctx.farm.lang !== "en" ? `<p class="muted">Offline mode translates headings only. Add a Gemini key in ⚙️ settings for a fully translated plan.</p>` : ""}`;
  }

  async run(ctx, trace) {
    const useLLM = !!ctx.llm.apiKey;
    const t = trace.start(this, useLLM ? `gemini(${ctx.llm.model}).generate(plan)` : "templatePlan(blackboard)");
    if (!useLLM) {
      await sleep(200);
      ctx.planHtml = this.templatePlan(ctx);
      t.done("Composed plan with the offline rule engine (no LLM key set).");
      return;
    }
    const langName = LANGS[ctx.farm.lang].llm;
    const facts = {
      farm: ctx.farm, place: ctx.place,
      weather: { ...ctx.weather, daily: undefined }, risk: ctx.risk, irrigation: ctx.irrigation,
      market: ctx.market, villageSwarm: ctx.swarm && { pest: ctx.swarm.pest, alert: ctx.swarm.alert, advice: ctx.swarm.advice },
      insuranceClaim: ctx.claim, schemes: ctx.schemes.map((s) => ({ name: s.name, benefit: s.benefit, portal: s.portal }))
    };
    const prompt = `You are KrishiMitra, a trusted farm advisor for small Indian farmers.
Using ONLY the facts below (produced by specialist agents), write a short, practical weekly action plan in ${langName}.
Answer the farmer's question directly first: "${ctx.farm.question || "What should I do this week?"}".
If villageSwarm alert is High or insuranceClaim status is \"event\", put those first as urgent.
Then give 4–6 numbered actions in priority order, each one sentence, with numbers (mm, litres, dates, ₹) where available.
Then list the top schemes with one line each. Do not invent prices, doses or scheme amounts beyond the facts. Say market prices are indicative.
Return clean HTML using only <p>, <h3>, <ol>, <ul>, <li>, <b>, <a>. No markdown.
FACTS: ${JSON.stringify(facts)}`;
    try {
      const html = await Tools.gemini(ctx.llm.apiKey, ctx.llm.model, prompt);
      ctx.planHtml = html.replace(/```html|```/g, "").trim() || this.templatePlan(ctx);
      t.done(`LLM wrote the plan in ${langName}, grounded on ${Object.keys(facts).length} agent outputs.`);
    } catch (e) {
      ctx.planHtml = this.templatePlan(ctx);
      t.error(`LLM call failed (${e.message}) → fell back to the offline rule engine.`);
    }
  }
}

/* ---------------- Orchestrator ---------------- */

class Orchestrator extends Agent {
  constructor() {
    super("Orchestrator", "🧭", "Plans which specialists to call and in what order");
    this.registry = {
      weather: new WeatherAgent(), risk: new CropRiskAgent(), irrigation: new IrrigationAgent(),
      market: new MarketAgent(), schemes: new SchemeAgent(), synth: new SynthesizerAgent(),
      swarm: new SwarmAgent(), claim: new ClaimGuardianAgent()
    };
  }

  plan(farm) {
    const q = (farm.question || "").toLowerCase();
    const wants = (...words) => words.some((w) => q.includes(w));
    const steps = ["weather"]; // every decision depends on weather
    const parallel = [];
    if (!q || wants("spray", "pest", "disease", "insect", "rog", "कीड", "रोग", "health", "leaf")) parallel.push("risk");
    if (!q || wants("water", "irrigat", "pani", "पानी", "पाणी", "rain", "drip")) parallel.push("irrigation");
    if (!q || wants("sell", "price", "market", "mandi", "hold", "bhav", "भाव", "दाम")) parallel.push("market");
    // Always include the core three for a complete plan; question just prioritises.
    for (const a of ["risk", "irrigation", "market"]) if (!parallel.includes(a)) parallel.push(a);
    return { steps, parallel, act: ["swarm", "claim", "schemes"], then: ["synth"] };
  }

  async run(ctx, trace) {
    const t = trace.start(this, "plan(question, farmProfile)");
    const p = this.plan(ctx.farm);
    t.done(`Plan: ${p.steps.join(" → ")} → [${p.parallel.join(" ∥ ")}] → [${p.act.join(" ∥ ")}] → ${p.then.join(" → ")}`);
    for (const s of p.steps) await this.registry[s].run(ctx, trace);
    await Promise.all(p.parallel.map((s) => this.registry[s].run(ctx, trace)));
    await Promise.all(p.act.map((s) => this.registry[s].run(ctx, trace)));
    for (const s of p.then) await this.registry[s].run(ctx, trace);
    return ctx;
  }
}
