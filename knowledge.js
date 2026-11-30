// KrishiMitra AI — domain knowledge used by the specialist agents.
// Agronomy thresholds are simplified, general guidance for a prototype.
// Market prices are ILLUSTRATIVE demo data (to be replaced by Agmarknet / eNAM feeds).

const KNOWLEDGE = {
  crops: {
    pomegranate: {
      label: "Pomegranate", hi: "अनार", mr: "डाळिंब", unit: "quintal",
      waterMmPerWeek: { sowing: 15, vegetative: 25, flowering: 35, harvest: 20 },
      heatStressC: 40, coldStressC: 8,
      diseases: [
        { name: "Bacterial blight (oily spot)", when: (w) => w.maxHumidity >= 80 && w.avgTemp >= 25 || w.rainDays >= 2,
          action: "Remove infected fruits/twigs, avoid overhead irrigation, spray a copper-based bactericide only as advised by your KVK." },
        { name: "Fruit cracking", when: (w) => w.rainMm >= 20 && w.stage === "flowering",
          action: "Keep soil moisture steady — irrigate lightly and regularly instead of heavy irregular watering." }
      ],
      price: { today: 9500, trend7d: +4.5, msp: null }
    },
    grapes: {
      label: "Grapes", hi: "अंगूर", mr: "द्राक्ष", unit: "quintal",
      waterMmPerWeek: { sowing: 15, vegetative: 30, flowering: 25, harvest: 15 },
      heatStressC: 40, coldStressC: 10,
      diseases: [
        { name: "Downy mildew", when: (w) => w.maxHumidity >= 85 && w.avgTemp >= 18 && w.avgTemp <= 26,
          action: "Improve canopy airflow; preventive fungicide spray within 24 h of forecast rain — follow label dose." },
        { name: "Powdery mildew", when: (w) => w.avgHumidity >= 60 && w.avgTemp >= 20 && w.avgTemp <= 30 && w.rainMm < 5,
          action: "Scout leaf undersides; use sulphur-based protection in the cooler part of the day." }
      ],
      price: { today: 6200, trend7d: -2.1, msp: null }
    },
    sugarcane: {
      label: "Sugarcane", hi: "गन्ना", mr: "ऊस", unit: "tonne",
      waterMmPerWeek: { sowing: 30, vegetative: 50, flowering: 40, harvest: 15 },
      heatStressC: 42, coldStressC: 10,
      diseases: [
        { name: "Red rot", when: (w) => w.rainDays >= 3 && w.avgTemp >= 27,
          action: "Ensure drainage, uproot and burn affected clumps, do not ratoon an infected field." }
      ],
      price: { today: 3400, trend7d: 0, msp: "FRP (fixed by Govt.)" }
    },
    soybean: {
      label: "Soybean", hi: "सोयाबीन", mr: "सोयाबीन", unit: "quintal",
      waterMmPerWeek: { sowing: 25, vegetative: 30, flowering: 40, harvest: 10 },
      heatStressC: 38, coldStressC: 12,
      diseases: [
        { name: "Yellow mosaic / whitefly", when: (w) => w.avgTemp >= 28 && w.avgHumidity <= 75,
          action: "Install yellow sticky traps (10–12/acre); remove infected plants early." },
        { name: "Rust", when: (w) => w.maxHumidity >= 85 && w.avgTemp >= 20 && w.avgTemp <= 28,
          action: "Scout lower leaves; consult KVK for a recommended fungicide if pustules appear." }
      ],
      price: { today: 4600, trend7d: +1.2, msp: "MSP applies" }
    },
    cotton: {
      label: "Cotton", hi: "कपास", mr: "कापूस", unit: "quintal",
      waterMmPerWeek: { sowing: 20, vegetative: 30, flowering: 45, harvest: 15 },
      heatStressC: 42, coldStressC: 12,
      diseases: [
        { name: "Pink bollworm", when: (w) => w.stage === "flowering" && w.avgTemp >= 25,
          action: "Set pheromone traps (5/acre); remove rosette flowers; spray only when trap catch crosses ETL." },
        { name: "Sucking pests (jassids)", when: (w) => w.avgHumidity >= 70 && w.avgTemp >= 28,
          action: "Check 20 leaves per acre; use neem-based spray at early stage." }
      ],
      price: { today: 7300, trend7d: +0.8, msp: "MSP applies" }
    },
    onion: {
      label: "Onion", hi: "प्याज", mr: "कांदा", unit: "quintal",
      waterMmPerWeek: { sowing: 20, vegetative: 25, flowering: 30, harvest: 0 },
      heatStressC: 38, coldStressC: 8,
      diseases: [
        { name: "Purple blotch / thrips", when: (w) => w.maxHumidity >= 80 || w.rainDays >= 2,
          action: "Scout for thrips in leaf whorls; avoid evening irrigation; protective spray before rain." }
      ],
      price: { today: 2100, trend7d: +9.5, msp: null }
    },
    tomato: {
      label: "Tomato", hi: "टमाटर", mr: "टोमॅटो", unit: "quintal",
      waterMmPerWeek: { sowing: 20, vegetative: 30, flowering: 35, harvest: 25 },
      heatStressC: 35, coldStressC: 10,
      diseases: [
        { name: "Early / late blight", when: (w) => w.maxHumidity >= 85 && w.avgTemp >= 15 && w.avgTemp <= 27,
          action: "Remove lower infected leaves; mulch; protective fungicide before rainy spell." }
      ],
      price: { today: 1500, trend7d: -12.0, msp: null }
    },
    wheat: {
      label: "Wheat", hi: "गेहूं", mr: "गहू", unit: "quintal",
      waterMmPerWeek: { sowing: 25, vegetative: 30, flowering: 35, harvest: 0 },
      heatStressC: 32, coldStressC: 3,
      diseases: [
        { name: "Yellow rust", when: (w) => w.avgTemp >= 10 && w.avgTemp <= 20 && w.maxHumidity >= 85,
          action: "Scout for yellow stripes on leaves; report to KVK and spray only recommended fungicide." }
      ],
      price: { today: 2650, trend7d: +0.5, msp: "MSP applies" }
    },
    paddy: {
      label: "Paddy (rice)", hi: "धान", mr: "भात", unit: "quintal",
      waterMmPerWeek: { sowing: 50, vegetative: 60, flowering: 60, harvest: 0 },
      heatStressC: 38, coldStressC: 15,
      diseases: [
        { name: "Blast", when: (w) => w.maxHumidity >= 90 && w.avgTemp >= 20 && w.avgTemp <= 28,
          action: "Avoid excess nitrogen; keep water level steady; consult KVK on fungicide." },
        { name: "Brown plant hopper", when: (w) => w.avgHumidity >= 80 && w.avgTemp >= 25,
          action: "Check base of plants; drain field for 3–4 days; avoid synthetic pyrethroids." }
      ],
      price: { today: 2350, trend7d: +0.3, msp: "MSP applies" }
    },
    tur: {
      label: "Tur (pigeon pea)", hi: "अरहर", mr: "तूर", unit: "quintal",
      waterMmPerWeek: { sowing: 15, vegetative: 20, flowering: 25, harvest: 0 },
      heatStressC: 40, coldStressC: 5,
      diseases: [
        { name: "Pod borer", when: (w) => w.stage === "flowering" && w.avgHumidity >= 60,
          action: "Install bird perches (10/acre) and pheromone traps; NPV/neem spray at early larval stage." }
      ],
      price: { today: 7400, trend7d: -1.5, msp: "MSP applies" }
    }
  },

  // Summaries of central schemes. Values change — the agent always links to the official portal.
  schemes: [
    { id: "pmkisan", name: "PM-KISAN", portal: "https://pmkisan.gov.in",
      benefit: "₹6,000 per year income support, paid in three instalments to landholding farmer families.",
      eligible: (f) => f.land > 0 },
    { id: "pmfby", name: "PM Fasal Bima Yojana (crop insurance)", portal: "https://pmfby.gov.in",
      benefit: "Low farmer premium (about 2% Kharif, 1.5% Rabi, 5% commercial/horticulture) against crop loss from weather, pests and disease.",
      eligible: (f) => true },
    { id: "kcc", name: "Kisan Credit Card (KCC)", portal: "https://www.myscheme.gov.in/schemes/kcc",
      benefit: "Short-term crop credit at a subsidised interest rate, with extra interest relief for prompt repayment.",
      eligible: (f) => f.kcc === "no" },
    { id: "pmksy", name: "PMKSY – Per Drop More Crop (micro-irrigation)", portal: "https://pmksy.gov.in",
      benefit: "Subsidy for drip and sprinkler systems — saves water and fertiliser.",
      eligible: (f) => f.irrigation !== "drip" },
    { id: "kusum", name: "PM-KUSUM (solar pumps)", portal: "https://pmkusum.mnre.gov.in",
      benefit: "Subsidy for standalone solar pumps and solarising grid-connected pumps.",
      eligible: (f) => f.irrigation === "borewell" || f.irrigation === "rainfed" },
    { id: "shc", name: "Soil Health Card", portal: "https://soilhealth.dac.gov.in",
      benefit: "Free soil test with crop-wise fertiliser recommendations.",
      eligible: (f) => true },
    { id: "enam", name: "e-NAM (online mandi)", portal: "https://enam.gov.in",
      benefit: "Sell produce online across mandis for better price discovery.",
      eligible: (f) => true }
  ]
};
