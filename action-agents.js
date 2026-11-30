// KrishiMitra AI — "Agents that ACT".
// 1) Village Swarm: farm agents share anonymous pest sightings → early warning before a pest reaches you.
// 2) Claim Guardian: watches for insured perils and drafts the PMFBY 72-hour loss intimation automatically.
// 3) Bargaining Agent: negotiates live with buyer agents and brings back the best NET deal for approval.

/* ---------- helpers ---------- */
function seededRandom(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const fmtDate = (d) => d.toISOString().slice(0, 10);
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

/* =====================================================================
   1) VILLAGE SWARM AGENT
   ===================================================================== */
class SwarmAgent extends Agent {
  constructor() { super("Village Swarm Agent", "🐛", "Gossips with neighbouring farm agents to detect an approaching pest"); }

  // Prototype: simulates the anonymous reports other KrishiMitra agents would publish (1 km grid, no identity).
  neighbourReports(ctx) {
    const rnd = seededRandom(ctx.farm.location.toLowerCase() + ctx.farm.crop);
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    const pest = crop.diseases[0].name;
    const bearing = rnd() * 360;               // direction the outbreak comes from
    const startKm = 16 + rnd() * 4;            // origin distance 10 days ago
    const speed = 1.1 + rnd() * 0.6;           // km/day
    const reports = [];
    for (let daysAgo = 10; daysAgo >= 0; daysAgo--) {
      const n = daysAgo > 6 ? 1 : 1 + Math.floor(rnd() * 2);
      for (let k = 0; k < n; k++) {
        const dist = Math.max(0.8, startKm - speed * (10 - daysAgo) + (rnd() - 0.5) * 2);
        const b = bearing + (rnd() - 0.5) * 40;
        reports.push({ daysAgo, dist: +dist.toFixed(1), bearing: b, severity: rnd() < 0.3 ? "severe" : "moderate" });
      }
    }
    return { pest, reports };
  }

  async run(ctx, trace) {
    const t = trace.start(this, "swarm.query(radius=20km, crop) → fitSpread()");
    await sleep(350);
    const { pest, reports } = this.neighbourReports(ctx);
    // Least-squares fit: distance vs days-ago → spread speed toward the farm.
    const xs = reports.map((r) => r.daysAgo), ys = reports.map((r) => r.dist);
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
    const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    const speed = Math.max(0.1, +slope.toFixed(2));                 // km/day approaching
    const recent = reports.filter((r) => r.daysAgo <= 2);
    const front = Math.min(...recent.map((r) => r.dist));
    const etaDays = Math.max(0, Math.round(front / speed));
    const within10 = reports.filter((r) => r.dist <= 10).length;
    // Combine with the Weather Agent: is there a dry spray day before arrival?
    const sprayBefore = ctx.weather.sprayDay && new Date(ctx.weather.sprayDay) <= addDays(etaDays);
    ctx.swarm = {
      pest, reports, speed, front: +front.toFixed(1), etaDays, etaDate: fmtDate(addDays(etaDays)), within10,
      farmsReporting: reports.length,
      alert: etaDays <= 5 ? "High" : etaDays <= 10 ? "Watch" : "Low",
      advice: etaDays <= 5
        ? `${pest} is ${front.toFixed(1)} km away, moving ~${speed} km/day toward you, so it could arrive around ${fmtDate(addDays(etaDays))}. ` +
          (sprayBefore ? `Do a preventive treatment on ${ctx.weather.sprayDay} (dry window) before it arrives.` : "Scout daily and keep inputs ready; no dry spray window before arrival.")
        : `${pest} reported ${front.toFixed(1)} km away and spreading slowly. Scout twice a week.`
    };
    t.done(`${reports.length} anonymous reports from neighbouring farm agents. Front at ${ctx.swarm.front} km, spreading ${speed} km/day → ETA ~${etaDays} day(s). Alert: ${ctx.swarm.alert}.`);
  }
}

/* =====================================================================
   2) CLAIM GUARDIAN AGENT (PMFBY 72-hour intimation)
   ===================================================================== */
Tools.recentWeather = async (lat, lon) => {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,precipitation_sum,wind_gusts_10m_max,temperature_2m_max&past_days=3&forecast_days=2&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("weather " + res.status);
  return (await res.json()).daily;
};

class ClaimGuardianAgent extends Agent {
  constructor() { super("Claim Guardian Agent", "🛡️", "Detects insured perils and drafts the 72-hour crop-insurance intimation"); }

  detect(daily, crop, stage) {
    const events = [];
    daily.time.forEach((d, i) => {
      const code = daily.weather_code?.[i], rain = daily.precipitation_sum?.[i] || 0, gust = daily.wind_gusts_10m_max?.[i] || 0;
      if (code === 96 || code === 99) events.push({ date: d, peril: "Hailstorm", rain, gust, code, severity: 0.45 });
      else if (rain >= 64.5) events.push({ date: d, peril: "Heavy rainfall / inundation", rain, gust, code, severity: rain >= 115 ? 0.5 : 0.3 });
      else if (gust >= 60) events.push({ date: d, peril: "Storm / high winds", rain, gust, code, severity: 0.25 });
      else if (stage === "harvest" && rain >= 20) events.push({ date: d, peril: "Unseasonal rain at harvest", rain, gust, code, severity: 0.2 });
    });
    return events;
  }

  async run(ctx, trace, simulate = false) {
    const t = trace.start(this, simulate ? "simulate(hailstorm) → draftIntimation()" : "recentWeather(past 3d + next 2d) → detectPerils()");
    let daily, source = "Open-Meteo (live)";
    if (simulate) {
      const today = fmtDate(new Date());
      daily = { time: [today], weather_code: [99], precipitation_sum: [38.4], wind_gusts_10m_max: [72], temperature_2m_max: [29] };
      source = "SIMULATED hailstorm (demo)";
    } else {
      try { daily = await Tools.recentWeather(ctx.place.lat, ctx.place.lon); }
      catch (_) { daily = { time: [], weather_code: [], precipitation_sum: [], wind_gusts_10m_max: [] }; source = "offline — no live data"; }
    }
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    const events = this.detect(daily, crop, ctx.farm.stage);
    if (!events.length) {
      ctx.claim = { status: "clear", source };
      t.done(`No insured peril in the last 72 h (${source}). Guardian keeps watching.`);
      return;
    }
    const ev = events.sort((a, b) => b.severity - a.severity)[0];
    const stageFactor = { sowing: 0.6, vegetative: 0.8, flowering: 1.1, harvest: 1.2 }[ctx.farm.stage];
    const lossPct = Math.min(80, Math.round(ev.severity * stageFactor * 100));
    // 72 h from the event: simulated events happen "now"; daily data is timed at mid-day of the event date.
    const eventAt = simulate ? new Date() : new Date(ev.date + "T12:00:00");
    const deadline = new Date(eventAt.getTime() + 72 * 3600 * 1000);
    ctx.claim = { status: "event", source, event: ev, lossPct, deadline: deadline.toISOString(),
      lat: ctx.place.lat, lon: ctx.place.lon };
    t.done(`⚠️ ${ev.peril} on ${ev.date} (rain ${ev.rain} mm, gusts ${ev.gust} km/h). Est. loss ~${lossPct}%. Intimation drafted. Deadline ${deadline.toLocaleString("en-IN")}.`);
  }
}

/* =====================================================================
   3) BARGAINING AGENT (agent-to-agent negotiation)
   ===================================================================== */
const BUYERS = [
  { id: "trader", name: "Local trader agent", emoji: "🧔", open: 0.86, max: 1.0, transport: 0, payDays: 0, minQty: 0, note: "Pickup from farm, cash same day" },
  { id: "fpo", name: "Farmers' FPO agent", emoji: "🤝", open: 0.93, max: 1.04, transport: 40, payDays: 7, minQty: 0, note: "Collective sale, pays in 7 days" },
  { id: "processor", name: "Processor / exporter agent", emoji: "🏭", open: 0.97, max: 1.08, transport: 60, payDays: 15, minQty: 30, needsA: true, note: "Grade A only, min 30 q, pays in 15 days" }
];

class BargainingAgent extends Agent {
  constructor() { super("Bargaining Agent", "💬", "Negotiates with buyer agents for the best net price"); }

  async run(ctx, trace, onMessage) {
    const t = trace.start(this, "negotiate(buyers=3, rounds≤4) → rankByNetRealisation()");
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    const qty = ctx.sell.qty, grade = ctx.sell.grade;
    const qMul = { A: 1.05, B: 1.0, C: 0.9 }[grade];
    const fair = crop.price.today * qMul;
    const rainSoon = ctx.weather.daily.precipitation_sum.slice(0, 4).some((x) => x >= 10);
    const rising = crop.price.trend7d >= 3, falling = crop.price.trend7d <= -3;
    const floor = fair * (rainSoon || falling ? 0.95 : 0.98);   // walk-away price (private)
    const leverage = [];
    if (rising) leverage.push(`mandi prices are up ${crop.price.trend7d}% this week`);
    if (grade === "A") leverage.push("this lot is Grade A, sorted and graded");
    if (qty >= 30) leverage.push(`it's a bulk lot of ${qty} ${crop.unit}s, so one pickup covers it all`);
    if (!rainSoon) leverage.push("the forecast is dry, so we are not in a hurry to sell");
    if (!leverage.length) leverage.push("quality is consistent and the lot is ready now");

    const results = [];
    const bids = {};
    for (const b of BUYERS) {
      const say = (who, text) => onMessage(b.id, who, text);
      const eligible = qty >= b.minQty && (!b.needsA || grade === "A");
      say("buyer", `${b.emoji} Namaste. I'm the ${b.name}. ${b.note}.`);
      await sleep(250);
      if (!eligible) { say("buyer", `Sorry, this lot doesn't meet our terms (${b.needsA ? "Grade A" : ""}${b.minQty ? ", min " + b.minQty + " q" : ""}).`); results.push({ b, deal: false, reason: "not eligible" }); continue; }
      let offer = fair * b.open, ask = fair * (rising ? 1.07 : 1.04);
      const first = offer;
      let deal = null;
      for (let round = 1; round <= 4; round++) {
        say("buyer", `Round ${round}: I can pay ${rupee(offer)}/${crop.unit}.`);
        await sleep(300);
        if (offer >= ask) { deal = offer; say("farmer", `🌾 Accepted at ${rupee(offer)}, pending my farmer's approval.`); break; }
        const rival = Math.max(0, ...Object.values(bids));
        let arg = leverage[(round - 1) % leverage.length];
        if (round >= 3 && rival > offer) arg = `another buyer has already offered ${rupee(rival)}`;
        const nextAsk = ask - (ask - floor) * 0.3;
        if (nextAsk <= offer) { deal = offer; say("farmer", `🌾 ${rupee(offer)} works. Accepted, pending my farmer's approval.`); break; }
        ask = nextAsk;
        say("farmer", `🌾 ${arg[0].toUpperCase() + arg.slice(1)}. I can do ${rupee(ask)}.`);
        await sleep(300);
        const cap = fair * b.max;
        offer = Math.min(cap, offer + (cap - offer) * 0.5);
        if (round >= 3 && rival > offer) offer = Math.min(cap, rival + 10);
        if (round === 4) {
          if (offer >= floor) { deal = offer; say("buyer", `Final offer ${rupee(offer)}. Deal?`); say("farmer", `🌾 OK, that's above my floor. Holding it for my farmer's approval.`); }
          else say("farmer", `🌾 ${rupee(offer)} is below what my farmer can accept. No deal.`);
        }
      }
      if (deal) bids[b.id] = deal;
      const interest = deal ? deal * 0.12 * b.payDays / 365 : 0;      // cost of waiting for payment
      const net = deal ? deal - b.transport - interest : 0;
      results.push({ b, deal: !!deal, price: deal, first, net, total: net * qty });
    }
    const winners = results.filter((r) => r.deal).sort((a, b) => b.total - a.total);
    const best = winners[0];
    // Honest baseline: what the farmer would net by taking the local trader's FINAL price.
    const tr = results.find((r) => r.b.id === "trader");
    const baseline = tr && tr.deal ? tr.total : (tr?.first || 0) * qty;
    ctx.bargain = { results, best, gain: best ? best.total - baseline : 0, qty, unit: crop.unit };
    t.done(best
      ? `Best net deal: ${best.b.name} at ${rupee(best.price)}/${crop.unit} → ${rupee(best.total)} net for ${qty} ${crop.unit}s, ${rupee(ctx.bargain.gain)} more than selling to the local trader. Awaiting farmer approval.`
      : "No buyer met the walk-away price. Advice: hold or try e-NAM.");
    return ctx.bargain;
  }
}
