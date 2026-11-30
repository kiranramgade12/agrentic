# 🌾 KrishiMitra AI — Multi-Agent Farm Copilot

**Build 2036 · Theme: Applied AI & Agentic Intelligence**

KrishiMitra AI is an agentic copilot for India's small farmers. Tell it your village, crop, stage, land and question. An **Orchestrator agent** then plans and coordinates five specialist agents. They combine a live hyper-local weather forecast, crop-health rules, water balance, mandi price trends and government-scheme eligibility into **one prioritised weekly action plan** in 11 Indian languages. The plan can also be read aloud.

> 86% of Indian farmers are small or marginal. Advice comes from scattered sources (weather apps, dealers, WhatsApp, mandi rumours) and rarely fits *their* crop, *their* village and *this* week. KrishiMitra joins it up.

## 🚀 What makes it unique: agents that *act*
Every farm app stops at advice. KrishiMitra's agents take the next step, and the farmer approves before anything is final.

| Agent | What it does for the farmer |
|---|---|
| 💬 **Bargaining Agent** | Negotiates live with buyer agents (local trader, FPO, processor/exporter) over up to 4 rounds. It argues with real leverage (price trend, grade, bulk lot, dry forecast, rival bids) and ranks deals by **net** income after transport and payment delay. Nothing is sold until the farmer taps **Approve**. |
| 🛡️ **Claim Guardian** | PMFBY requires localised losses (hail, inundation) to be reported within **72 hours**, and many farmers miss this. The agent scans the last 72 h of weather on the farm, detects the peril, **auto-drafts the intimation** with weather evidence, GPS and geo-tagged photos, and shows a live countdown. One tap downloads the draft or calls helpline 14447. |
| 🐛 **Village Swarm** | Farm agents share **anonymous pest sightings** (1 km grid, no identity). A least-squares fit gives spread speed and **ETA to your farm**, combined with the Weather Agent's dry spray window: "Blight 2.4 km away, arriving ~2 Dec, so spray on 30 Nov." |

## ✨ Features
- **Village search**: type-ahead search of Indian villages and towns (district and state shown), or one-tap 📍 GPS, which pins exact coordinates for the weather agents
- **11 Indian languages** with read-aloud voice; one-tap demo scenarios
- **Orchestrator + 9 agents**, 3 of which take action with a visible reasoning trace (which agent ran, which tool it called, what it concluded, how long it took)
- **Live weather**: geocodes any Indian village and pulls a 7-day forecast (temperature, rain, humidity, ET₀, wind) from Open-Meteo, with no API key
- **Crop Health Agent**: disease/pest and heat/cold-stress triggers for 10 crops (pomegranate, grapes, sugarcane, soybean, cotton, onion, tomato, wheat, paddy, tur)
- **Irrigation Agent**: weekly water balance (crop need vs ET₀ vs effective rain) converted into **litres to pump** for your acreage and irrigation type
- **Spray-window finder**: first day with low rain probability and low wind
- **Market Agent**: sell / hold / sell-in-tranches decision from price trend, crop stage and rain risk
- **Scheme Agent**: matches PM-KISAN, PMFBY, KCC, PMKSY, PM-KUSUM, Soil Health Card and e-NAM to the farm profile, with official links
- **Synthesizer Agent**: an optional Google Gemini call writes a grounded plan in any of **11 Indian languages** (Hindi, Marathi, Gujarati, Punjabi, Bengali, Tamil, Telugu, Kannada, Malayalam, Odia, English). Without a key, it runs fully offline on a rule engine
- **Voice output** (Web Speech API, `hi-IN` / `mr-IN` / `en-IN`) and one-tap copy for WhatsApp sharing
- **Zero backend, zero cost**: a static site that runs on any phone browser and is deployable on GitHub Pages

## 🧠 Architecture
```
Farmer input ──► Orchestrator (plans tool use)
                    │
                    ▼
              Weather Agent ──(Open-Meteo geocode + forecast)
                    │  shared blackboard
     ┌──────────────┼──────────────┐   (run in parallel)
     ▼              ▼              ▼
Crop Health    Irrigation      Market Agent
  Agent          Agent       (sell / hold logic)
     └──────────────┼──────────────┘
                    ▼
   Village Swarm ∥ Claim Guardian ∥ Scheme Agent
                    ▼
            Synthesizer Agent ──(Gemini, optional) ──► Action plan + voice

On demand:  Bargaining Agent ⟷ trader · FPO · processor agents ──► farmer approves deal
```

## 🛠 Tech stack
HTML5, CSS3, vanilla JavaScript (ES2020) · custom agent runtime (Orchestrator / blackboard pattern) · Open-Meteo Geocoding and Forecast APIs · Google Gemini API (`gemini-2.5-flash`, optional) · Web Speech API · GitHub Pages

## 🚀 Run it
```bash
git clone https://github.com/kiranramgade12/krishimitra-ai.git
cd krishimitra-ai
python3 -m http.server 8000   # or just open index.html
```
Open http://localhost:8000, then click **Run agents**. To enable LLM synthesis, open **⚙️ LLM settings** and paste a Gemini API key (free from Google AI Studio). The key is stored only in your browser.

### Deploy on GitHub Pages
Repo → **Settings → Pages** → Source: *Deploy from a branch* → `main` / root → Save. Your site goes live at `https://kiranramgade12.github.io/krishimitra-ai/`.

## 📁 Structure
```
index.html        UI
styles.css        styling
knowledge.js      crop rules, demo prices, scheme catalogue
agents.js         agent runtime: Orchestrator + advisory agents + tools
action-agents.js  Village Swarm, Claim Guardian, Bargaining agents
act-ui.js         "Agents that act" panel (radar map, claim countdown, negotiation chats)
app.js            UI wiring, trace rendering, voice, settings
```

## 🗺 Roadmap (towards 2036)
1. Live mandi prices from Agmarknet / e-NAM, plus price forecasting
2. Voice *input* in 22 Indian languages (Bhashini) and a WhatsApp / IVR channel for feature phones
3. Leaf-photo disease detection (vision model) as a new agent
4. Soil Health Card OCR, so fertiliser advice is based on the farmer's own soil test
5. Agent memory per farm, plus FPO dashboards for aggregated risk and collective selling

## ⚠️ Disclaimer
Market prices, neighbour pest reports and buyer agents in this prototype are **simulated demo data**, and the hailstorm button is a demo trigger. Scheme summaries can change, so always confirm on the official portal. Agronomy rules are simplified guidance and do not replace advice from your local Krishi Vigyan Kendra.

## 👤 Author
**Kiran Ramgade**, Mobile Application Developer (Flutter / Android) · [LinkedIn](https://www.linkedin.com/in/kiranramgade/)

MIT License
