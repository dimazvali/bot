// Hand-checked figures for /lab/wine. Every number carries its source; `est: true` marks a derived estimate
// (the derivation is in `how`). build.js copies this into public/lab/wine/data.json as-is.
//
// Sources:
//   nwa25  — National Wine Agency, "Report 2025 Year" (wine.gov.ge/En/Files/Download/15579)
//   nwaOct — National Wine Agency mid-harvest update, 23 Oct 2025 (wine.gov.ge/En/News/38317)
//   tbc    — TBC Capital, "Georgian Wine Industry Overview", Dec 2025 (Geostat data)
//   geo8m  — Geostat Jan–Aug 2025 by country, as reported by Georgia Today / ipress.ge
//   cad22  — National Wine Agency, vineyard cadastre, data as of 31 Dec 2022
//   nwaQ3  — National Wine Agency, 9-month 2025 report, Georgian edition: litres by country (wine.gov.ge/Ge/Files/Download/15554)
//   mepa   — Ministry of Environmental Protection and Agriculture, end-of-harvest release: "up to 336 000 t", via gttv.ge

const SOURCES = {
  nwa25: { title: 'Национальное агентство вина, годовой отчёт 2025', url: 'https://www.wine.gov.ge/En/Files/Download/15579' },
  nwaOct: { title: 'Национальное агентство вина, сводка ртвели на 23.10.2025', url: 'https://wine.gov.ge/En/News/38317' },
  tbc: { title: 'TBC Capital, Georgian Wine Industry Overview, декабрь 2025 (данные Geostat)', url: 'https://tbccapital.ge/static/file/202512252123-georgian-wine-industry-overview-report.pdf' },
  geo8m: { title: 'Geostat, январь–август 2025 (по Georgia Today)', url: 'https://georgiatoday.ge/georgias-wine-exports-fall-15-8-amid-sharp-decline-in-russian-market/' },
  nwaQ3: { title: 'Национальное агентство вина, отчёт за 9 месяцев 2025 (груз. версия): литры по странам', url: 'https://wine.gov.ge/Ge/Files/Download/15554' },
  mepa: { title: 'Минсельхоз Грузии, итоги ртвели 2025: «до 336 тыс. т» (по Georgian Times)', url: 'https://gttv.ge/rtveli-2025-is-farglebshi-rekorduli-raodenobis-336-atasamde-tona-yurdzeni-gadamushavda/' },
  cad22: { title: 'Национальное агентство вина, кадастр виноградников (на 31.12.2022)', url: 'https://wine.gov.ge/En/News/35976' },
};

// ── harvest 2025 ──
const harvest = {
  year: 2025,
  // the Agency's annual report says "about 340 000 t"; the Ministry's end-of-harvest release said "up to 336 000 t"
  totalT: 340000, totalTMin: 336000, companies: 730, growers: 22000, src: 'nwa25', srcMin: 'mepa',
  // tonnes processed, by region. Only Kakheti and Racha are published; the rest is the remainder.
  regions: [
    { iso: 'GE-KA', t: 327000, src: 'nwa25' },
    { iso: 'GE-RL', t: 3000, src: 'nwa25' },
    // Imereti, Shida/Kvemo Kartli, Mtskheta-Mtianeti, Guria, Samegrelo, Adjara… together; no split is published
    // 336–340 thousand minus Kakheti and Racha. Drawn at the middle of the range.
    { iso: 'rest', t: 8000, tMin: 6000, tMax: 10000, est: true, how: '(336…340 тыс.) − 327 000 − 3 000', src: ['nwa25', 'mepa'],
      isos: ['GE-IM', 'GE-SK', 'GE-KK', 'GE-MM', 'GE-GU', 'GE-SZ', 'GE-AJ'] },
  ],
  // Kakheti, processed by wine companies, as of 23 Oct (the season ended a little higher)
  kakhetiVarieties: { rkatsiteli: 170000, saperavi: 134000, asOf: '2025-10-23', src: 'nwaOct' },
  prices: { saperaviKakheti: 1.5, otherVarieties: 1.2, substandard: 1.0, rachaMin: 8, rachaSubsidy: 4, unit: 'GEL/kg', src: 'nwa25' },
  vineyardsHa: { sixRegions: 45313, asOf: '2022-12-31', src: 'cad22',
    note: 'Kakheti, Racha-Lechkhumi, Kvemo Kartli, Shida Kartli, Mtskheta-Mtianeti, Samtskhe-Javakheti' },
};

// ── production and where it goes (2024: the latest full year in Geostat) ──
const production = {
  year: 2024,
  companyBottles: 170503000, exportBottles: 126229000, exportShare: 0.74, src: 'tbc',
  domesticLitres: 31.3e6, domesticLitres2016: 78.7e6, src2: 'tbc',
};

// ── exports 2025 ──
// Full-year totals are the Agency's. Country rows: USD where the Agency or Geostat gives it, otherwise
// the 9-month value share (tbc, fig. 2) × the full-year total. Litres: where a volume is published,
// otherwise the Agency's 9-month litres × (full-year ÷ 9-month total litres, 89.7 / 64.377), otherwise
// USD ÷ a per-litre price (the country's own where known).
const TOTAL_USD = 267.91e6, TOTAL_L = 89.7e6;
const exportsTotal = { year: 2025, usd: TOTAL_USD, litres: TOTAL_L, countries: 71, avgPrice: 2.98, src: 'nwa25',
  spiritsUsd: 283e6, spiritsLitres: 46.6e6 };

function row(id, iso, name, city, usd, litres, extra) {
  return Object.assign({ id, iso, name, city, usd, litres }, extra);
}
const share = s => +(s * TOTAL_USD).toFixed(0);
const L9 = 64.377e6, k9 = TOTAL_L / L9, fromQ3 = l => Math.round(l * k9); // nwaQ3, 9-month litres scaled to the year
const countries = [
  row('ru', 643, ['Россия', 'Russia'], [37.62, 55.75], share(0.63), +(share(0.63) / 2.75).toFixed(0), {
    usdEst: true, litresEst: true, route: 'larsi',
    how: '63 % стоимости за 9 мес. 2025 (tbc); литры — по цене ≈2,75 $/л (37 503 т на 103,3 млн $ за 8 мес., geo8m)',
    src: ['tbc', 'geo8m'] }),
  row('pl', 616, ['Польша', 'Poland'], [21.01, 52.23], 17e6, 6.8e6, { route: 'sea-eu', src: ['nwa25'] }),
  row('ua', 804, ['Украина', 'Ukraine'], [30.52, 50.45], share(0.05), fromQ3(3.6e6), {
    usdEst: true, litresEst: true, route: 'sea-eu',
    how: '5 % стоимости за 9 мес. (tbc); 3,6 млн л за 9 мес. (nwaQ3), пересчитано на год', src: ['tbc', 'nwaQ3'] }),
  row('kz', 398, ['Казахстан', 'Kazakhstan'], [76.95, 43.24], share(0.04), +(share(0.04) / 3.29).toFixed(0), {
    usdEst: true, litresEst: true, route: 'caspian',
    how: '4 % стоимости за 9 мес. (tbc); ≈3,29 $/л (1 777 т на 5,85 млн $, geo8m)', src: ['tbc', 'geo8m'] }),
  row('cn', 156, ['Китай', 'China'], [116.4, 39.9], 9.8e6, fromQ3(2.17e6), {
    litresEst: true, route: 'caspian-cn', how: 'литры — 2,17 млн за 9 мес. (nwaQ3), пересчитано на год', src: ['nwa25', 'nwaQ3'] }),
  row('us', 840, ['США', 'USA'], [-74.0, 40.71], share(0.02), +(share(0.02) / 6.2).toFixed(0), {
    usdEst: true, litresEst: true, route: 'atlantic',
    how: '2 % стоимости за 9 мес. (tbc); 6,20 $/л (nwa25)', src: ['tbc', 'nwa25'] }),
  row('de', 276, ['Германия', 'Germany'], [13.4, 52.52], 6e6, 1.3e6, { route: 'sea-eu', src: ['nwa25'] }),
  row('lv', 428, ['Латвия', 'Latvia'], [24.1, 56.95], 4.7e6, 1.2e6, { route: 'sea-eu', src: ['nwa25'] }),
  row('lt', 440, ['Литва', 'Lithuania'], [25.28, 54.69], 2.6e6, fromQ3(537e3), {
    litresEst: true, route: 'sea-eu', how: 'литры — 537 тыс. за 9 мес. (nwaQ3), пересчитано на год', src: ['nwa25', 'nwaQ3'] }),
  row('ca', 124, ['Канада', 'Canada'], [-73.57, 45.5], 1.3e6, fromQ3(189e3), {
    litresEst: true, route: 'atlantic-ca', how: 'литры — 189 тыс. за 9 мес. (nwaQ3), пересчитано на год', src: ['nwa25', 'nwaQ3'] }),
  row('il', 376, ['Израиль', 'Israel'], [34.78, 32.08], 1.14e6, +(1.14e6 / 2.98).toFixed(0), {
    litresEst: true, route: 'med', how: 'литры — по средней цене 2,98 $/л', src: ['nwa25'] }),
  row('jp', 392, ['Япония', 'Japan'], [139.69, 35.69], 1.13e6, fromQ3(127e3), {
    litresEst: true, route: 'suez', how: 'литры — 127 тыс. за 9 мес. (nwaQ3), пересчитано на год', src: ['nwa25', 'nwaQ3'] }),
  row('fr', 250, ['Франция', 'France'], [2.35, 48.86], 0.831e6, 0.133e6, { route: 'sea-eu', src: ['nwa25'] }),
];
const sumUsd = countries.reduce((s, c) => s + c.usd, 0), sumL = countries.reduce((s, c) => s + c.litres, 0);
const other = { id: 'other', name: ['Ещё 58 стран', '58 more countries'], usd: Math.round(TOTAL_USD - sumUsd),
  litres: Math.round(TOTAL_L - sumL), est: true, how: 'итог по стране минус перечисленные' };

// ── routes: schematic, [lon, lat] waypoints from Tbilisi. Not real logistics data. ──
const TBILISI = [44.79, 41.72], POTI = [41.67, 42.15], BOSPORUS = [29.0, 41.15], DARDANELLES = [26.4, 40.1];
const routes = {
  larsi: { mode: 'truck', via: ['Верхний Ларс', 'Upper Lars'], pts: [TBILISI, [44.72, 42.1], [44.63, 42.74], [44.68, 43.03], [43.0, 47.2], [39.7, 51.7]] },
  'sea-eu': { mode: 'sea', via: ['Поти → Констанца', 'Poti → Constanța'], pts: [TBILISI, [42.7, 42.0], POTI, [37.5, 43.0], [31.5, 43.9], [28.65, 44.17], [26.1, 46.5]] },
  caspian: { mode: 'rail', via: ['Баку → Актау', 'Baku → Aktau'], pts: [TBILISI, [46.4, 41.1], [49.87, 40.41], [50.8, 42.4], [51.17, 43.65], [55.0, 45.0], [63.0, 44.5], [71.4, 42.9]] },
  'caspian-cn': { mode: 'rail', via: ['Средний коридор', 'Middle Corridor'], pts: [TBILISI, [46.4, 41.1], [49.87, 40.41], [50.8, 42.4], [51.17, 43.65], [55.0, 45.0], [63.0, 44.5], [71.4, 42.9], [76.95, 43.24], [80.4, 44.2], [87.6, 43.8], [98.0, 40.0], [108.9, 34.3]] },
  med: { mode: 'sea', via: ['Поти → Босфор', 'Poti → Bosphorus'], pts: [TBILISI, [42.7, 42.0], POTI, [36.0, 42.3], BOSPORUS, DARDANELLES, [26.0, 37.5], [30.0, 34.3]] },
  atlantic: { mode: 'sea', via: ['Поти → Гибралтар', 'Poti → Gibraltar'], pts: [TBILISI, [42.7, 42.0], POTI, [36.0, 42.3], BOSPORUS, DARDANELLES, [24.0, 36.5], [15.0, 36.5], [5.0, 37.5], [-5.6, 36.0], [-20.0, 37.5], [-45.0, 40.5], [-65.0, 40.5]] },
  'atlantic-ca': { mode: 'sea', via: ['Поти → Гибралтар', 'Poti → Gibraltar'], pts: [TBILISI, [42.7, 42.0], POTI, [36.0, 42.3], BOSPORUS, DARDANELLES, [24.0, 36.5], [15.0, 36.5], [5.0, 37.5], [-5.6, 36.0], [-20.0, 39.0], [-45.0, 45.0], [-60.0, 46.5], [-68.0, 47.0]] },
  suez: { mode: 'sea', via: ['Поти → Суэц', 'Poti → Suez'], pts: [TBILISI, [42.7, 42.0], POTI, [36.0, 42.3], BOSPORUS, DARDANELLES, [26.0, 35.5], [32.3, 31.3], [32.55, 30.0], [34.5, 27.0], [39.0, 20.0], [43.4, 12.6], [52.0, 12.5], [72.0, 8.0], [80.5, 5.6], [95.0, 6.0], [103.8, 1.3], [110.0, 8.0], [118.0, 21.0], [126.0, 29.0], [135.0, 33.0]] },
};

module.exports = { SOURCES, harvest, production, exportsTotal, countries, other, routes, TBILISI, POTI };
