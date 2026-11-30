// UI for the "Agents that act" panel.
const ActUI = (() => {
  const $ = (id) => document.getElementById(id);
  let ctx = null, trace = null, timer = null;

  // tabs
  document.querySelectorAll(".tab").forEach((btn) => btn.addEventListener("click", () => show(btn.dataset.tab)));
  function show(name) {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
    document.querySelectorAll(".tabpane").forEach((p) => (p.hidden = p.id !== "pane-" + name));
  }

  /* ---------- Swarm ---------- */
  function renderSwarm() {
    const s = ctx.swarm, R = 150, C = 160, scale = R / 20; // 20 km radius
    let svg = `<defs><linearGradient id="sw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4ade80" stop-opacity="0"/><stop offset="1" stop-color="#4ade80" stop-opacity=".45"/></linearGradient></defs>
      <g class="sweep"><path d="M${C},${C} L${C + R},${C} A${R},${R} 0 0,0 ${C + R * Math.cos(-0.6)},${C + R * Math.sin(-0.6)} Z" fill="url(#sw)"/></g>
      <line x1="${C - R}" y1="${C}" x2="${C + R}" y2="${C}" stroke="#1f5a2b" stroke-width=".7"/><line x1="${C}" y1="${C - R}" x2="${C}" y2="${C + R}" stroke="#1f5a2b" stroke-width=".7"/>`;
    for (const km of [5, 10, 15, 20]) svg += `<circle cx="${C}" cy="${C}" r="${km * scale}" fill="none" stroke="#2f5d34" stroke-dasharray="3 4"/><text x="${C + 3}" y="${C - km * scale + 11}" fill="#7fa884" font-size="9">${km} km</text>`;
    for (const r of [...s.reports].sort((a, b) => b.daysAgo - a.daysAgo)) {
      const rad = (r.bearing - 90) * Math.PI / 180;
      const x = C + Math.cos(rad) * r.dist * scale, y = C + Math.sin(rad) * r.dist * scale;
      const hot = r.daysAgo <= 2 ? "#ff5b45" : r.daysAgo <= 5 ? "#ffb02e" : "#c9d66b";
      svg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.severity === "severe" ? 6 : 4.5}" fill="${hot}" opacity="${1 - r.daysAgo * 0.06}"><title>${r.daysAgo} day(s) ago · ${r.dist} km · ${r.severity}</title></circle>`;
    }
    // spread arrow along mean bearing
    const mb = s.reports.reduce((a, r) => a + r.bearing, 0) / s.reports.length;
    const rad = (mb - 90) * Math.PI / 180;
    const x1 = C + Math.cos(rad) * 17 * scale, y1 = C + Math.sin(rad) * 17 * scale, x2 = C + Math.cos(rad) * (s.front + 1) * scale, y2 = C + Math.sin(rad) * (s.front + 1) * scale;
    svg += `<defs><marker id="ah" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#ff8a70"/></marker></defs>
      <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ff8a70" stroke-width="2.5" marker-end="url(#ah)"/>
      <circle cx="${C}" cy="${C}" r="8" fill="#4caf50" stroke="#fff" stroke-width="2"/><text x="${C}" y="${C + 22}" fill="#fff" font-size="10" text-anchor="middle">Your farm</text>`;
    $("radar").innerHTML = svg;
    const cls = { High: "red", Watch: "amber", Low: "green" }[s.alert];
    $("swarmInfo").innerHTML = `
      <p class="muted" style="margin:0 0 6px">Map: dots are anonymous sightings (red ≤2 days, amber ≤5 days, olive older). The arrow shows the spread direction.</p>
      <div class="alert ${cls}"><b>${s.alert === "High" ? "🚨" : "👀"} ${s.alert} alert: ${s.pest}</b><br>${s.advice}</div>
      <table class="deal"><tbody>
        <tr><td>Anonymous reports from nearby farm agents (10 days)</td><td><b>${s.farmsReporting}</b></td></tr>
        <tr><td>Reports within 10 km</td><td><b>${s.within10}</b></td></tr>
        <tr><td>Nearest fresh sighting (≤2 days)</td><td><b>${s.front} km</b></td></tr>
        <tr><td>Spread speed toward you (least-squares fit)</td><td><b>${s.speed} km/day</b></td></tr>
        <tr><td>Estimated arrival</td><td><b>~${s.etaDays} day(s) · ${s.etaDate}</b></td></tr>
      </tbody></table>
      <p class="muted">Privacy: farms share only crop, pest and a 1 km grid cell, never names or exact plots. Prototype uses a simulated neighbour network.</p>
      <button class="btn ghost" id="reportBtn">📍 Share my sighting with neighbours</button>`;
    $("reportBtn").onclick = () => { $("reportBtn").textContent = "✅ Shared anonymously. Neighbouring agents notified."; $("reportBtn").disabled = true; };
  }

  /* ---------- Claim ---------- */
  function renderClaim() {
    clearInterval(timer);
    const c = ctx.claim;
    $("claimBadge").hidden = c.status !== "event";
    if (c.status !== "event") {
      $("claimInfo").innerHTML = `<div class="alert green">✅ No hail, heavy rain or storm on your farm in the last 72 hours (${c.source}). The Claim Guardian keeps watching and will alert you the moment one happens.</div>
        <p class="muted">Why this matters: under PMFBY, losses from localised calamities (hail, inundation, landslide) and post-harvest rain must be reported within <b>72 hours</b>. Many farmers miss this window and lose the claim.</p>`;
      return;
    }
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    const name = $("farmerName").value, survey = $("surveyNo").value;
    const insured = $("insured").value === "pmfby";
    const ev = c.event;
    const doc = `PMFBY — Intimation of crop loss (localised calamity)
Farmer: ${name}
Survey / Gat no.: ${survey}
Location: ${ctx.place.name}${ctx.place.admin ? ", " + ctx.place.admin : ""} (GPS ${c.lat != null ? c.lat.toFixed(4) + ", " + c.lon.toFixed(4) : "captured from phone on submit"})
Crop: ${crop.label} · Stage: ${ctx.farm.stage} · Area: ${ctx.farm.land} acres
Peril: ${ev.peril} · Date of event: ${ev.date}
Estimated loss: ~${c.lossPct}% of crop
Weather evidence: rain ${ev.rain} mm, wind gusts ${ev.gust} km/h, WMO weather code ${ev.code} (source: ${c.source})
Photos: attached (geo-tagged, time-stamped)
Intimation generated by KrishiMitra AI on ${new Date().toLocaleString("en-IN")}`;
    $("claimInfo").innerHTML = `
      <div class="alert red"><b>⚠️ ${ev.peril} detected on your farm (${ev.date})</b><br>
        ${insured ? "Report it before the 72-hour window closes:" : "You are not insured this season. Note this for next season, and enrol in PMFBY before the cut-off date."}
        ${insured ? `<div class="countdown" id="cd">--:--:--</div>` : ""}</div>
      ${insured ? `
      <div class="claimdoc"><b>📄 Auto-drafted intimation (review before sending)</b><pre style="white-space:pre-wrap;font:inherit;margin:6px 0">${doc}</pre>
        <label>Add damage photos <input type="file" id="photos" accept="image/*" capture="environment" multiple /></label>
        <div class="thumbs" id="thumbs"></div>
      </div>
      <div class="actions">
        <button class="btn primary" id="dlClaim">⬇️ Download claim draft</button>
        <a class="btn ghost" href="tel:14447">📞 Call PMFBY helpline 14447</a>
      </div>
      <p class="muted">You can submit through the Crop Insurance app, your bank, the insurance company or the agriculture office. The agent drafts and reminds you; you decide and send.</p>` : ""}`;
    if (!insured) return;
    const end = new Date(c.deadline).getTime();
    const tick = () => {
      const ms = Math.max(0, end - Date.now()), h = Math.floor(ms / 3.6e6), m = Math.floor(ms % 3.6e6 / 6e4), s = Math.floor(ms % 6e4 / 1000);
      const el = $("cd"); if (el) el.textContent = `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s left`;
    };
    tick(); timer = setInterval(tick, 1000);
    $("dlClaim").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([doc], { type: "text/plain" }));
      a.download = `PMFBY_intimation_${ev.date}.txt`; a.click();
    };
    $("photos").onchange = (e) => {
      $("thumbs").innerHTML = "";
      for (const f of e.target.files) {
        const fig = document.createElement("figure");
        fig.innerHTML = `<img src="${URL.createObjectURL(f)}"><figcaption>${new Date(f.lastModified).toLocaleString("en-IN")}<br>${c.lat ? c.lat.toFixed(3) + ", " + c.lon.toFixed(3) : ""}</figcaption>`;
        $("thumbs").appendChild(fig);
      }
    };
  }

  $("simHail").onclick = async () => {
    if (!ctx) return alertRun();
    await new ClaimGuardianAgent().run(ctx, trace, true);
    renderClaim(); show("claim");
  };
  ["farmerName", "surveyNo", "insured"].forEach((id) => $(id).addEventListener("change", () => ctx && ctx.claim && renderClaim()));

  /* ---------- Bargaining ---------- */
  $("bargainBtn").onclick = async () => {
    if (!ctx) return alertRun();
    const btn = $("bargainBtn"); btn.disabled = true; btn.textContent = "Negotiating…";
    ctx.sell = { qty: parseFloat($("qty").value) || 10, grade: $("grade").value };
    $("dealBox").innerHTML = "";
    $("chats").innerHTML = BUYERS.map((b) => `<div class="chat"><h4>${b.emoji} ${b.name} ⟷ 🌾 Your agent</h4><div id="chat-${b.id}"></div></div>`).join("");
    const onMessage = (id, who, text) => {
      const d = document.createElement("div"); d.className = "bubble " + who; d.textContent = text;
      const box = $("chat-" + id); box.appendChild(d);
    };
    const r = await new BargainingAgent().run(ctx, trace, onMessage);
    const crop = KNOWLEDGE.crops[ctx.farm.crop];
    $("dealBox").innerHTML = `<div class="deal">
      <table><thead><tr><th>Buyer</th><th>First offer</th><th>Final price</th><th>Transport</th><th>Payment</th><th>Net / ${crop.unit}</th><th>Total net (${r.qty} ${crop.unit})</th></tr></thead><tbody>
      ${r.results.map((x) => `<tr class="${r.best && x.b.id === r.best.b.id ? "win" : ""}"><td>${x.b.emoji} ${x.b.name}</td>
        <td>${x.first ? rupee(x.first) : "–"}</td><td>${x.deal ? rupee(x.price) : (x.reason || "no deal")}</td>
        <td>${x.deal ? rupee(x.b.transport) : "–"}</td><td>${x.deal ? (x.b.payDays ? x.b.payDays + " days" : "same day") : "–"}</td>
        <td>${x.deal ? rupee(x.net) : "–"}</td><td>${x.deal ? rupee(x.total) : "–"}</td></tr>`).join("")}
      </tbody></table>
      ${r.best ? `<div class="alert green" style="margin-top:10px"><b>🏆 Best net deal: ${r.best.b.name}</b>, which earns <b>${rupee(r.gain)} more</b> than selling the same lot to the local trader, after transport and payment delay.
        <div class="actions"><button class="btn primary" id="approveBtn">✅ Approve deal</button><button class="btn ghost" id="rejectBtn">✋ Not now</button></div>
        <p class="muted">Your agent never commits on its own. Nothing is sold until you tap Approve.</p></div>` : `<div class="alert amber">No buyer met your walk-away price. Hold, or list on e-NAM.</div>`}
      <p class="muted">Prototype: buyer agents are simulated with realistic opening and ceiling prices. Base price is illustrative demo data.</p></div>`;
    if (r.best) {
      $("approveBtn").onclick = () => { $("approveBtn").closest(".alert").innerHTML = `✅ Approved. ${r.best.b.name} confirmed for ${r.qty} ${crop.unit}s at ${rupee(r.best.price)}. Pickup and payment details have been sent to your phone (demo).`; };
      $("rejectBtn").onclick = () => { $("rejectBtn").closest(".alert").innerHTML = "✋ Deal declined. Your agent will re-negotiate when prices move."; };
    }
    btn.disabled = false; btn.textContent = "💬 Bargain again";
  };

  function alertRun() { document.getElementById("runBtn").scrollIntoView({ behavior: "smooth" }); }

  return {
    attach(c, t) {
      ctx = c; trace = t;
      $("bargainBtn").disabled = false;
      renderSwarm(); renderClaim();
      if (c.claim.status === "event") show("claim");
    }
  };
})();
