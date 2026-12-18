let trendModule;

const formatCurrency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const formatNumber = new Intl.NumberFormat("pt-BR");
const timeline = document.querySelector("#timeline-months");
const timelineYear = document.querySelector("#timeline-year");
const selectedPeriod = document.querySelector("#selected-period");
const previousYear = document.querySelector("#previous-year");
const nextYear = document.querySelector("#next-year");
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long" });
const today = new Date();
let year = today.getFullYear();
let selectedMonth = monthKey(year, today.getMonth());
let currentRequest;
const search = document.querySelector("#search");
const refresh = document.querySelector("#refresh");
const notice = document.querySelector("#notice");
const cards = document.querySelector("#cards");
const dailyMetric = document.querySelector("#daily-metric");
const dailyPeriod = document.querySelector("#daily-period");
const dailyPlot = document.querySelector("#daily-plot");
const dailyRows = document.querySelector("#daily-rows");
const dailyStart = document.querySelector("#daily-start");
const dailyEnd = document.querySelector("#daily-end");
const dailyPeriodMenu = document.querySelector("#daily-period-menu");
const dailyPeriodSummary = document.querySelector("#daily-period-summary");
const dailyRangeButtons = document.querySelectorAll("[data-daily-range]");
const dailyRangeApply = document.querySelector("#daily-range-apply");
let selectedDailyRange = "custom";
const dailyDetailNoteText = document.querySelector("#daily-detail-note-text");
const dailyFamily = document.querySelector("#daily-family");
const dailySearch = document.querySelector("#daily-search");
const dailyDetailPeriod = document.querySelector("#daily-detail-period");
const dailyDetailRows = document.querySelector("#daily-detail-rows");
let selectedDailyDate = "";
const funnelSort = { field: "", descending: false };
let expandedMetrics = false;
let activeView = "overview";
let trendMonth = "";
let loadedMonth = "";
const viewButtons = [...document.querySelectorAll("[data-view]")];
const dailyTableSort = { field: "", descending: false };
const detailTableSort = { field: "", descending: false };
const sortCollator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
const exportCsv = document.querySelector("#export-csv");
const funnelTable = document.querySelector("#funnel-table");
const shareMetric = document.querySelector("#share-metric");
const sharePeriod = document.querySelector("#share-period");
const shareChart = document.querySelector("#share-chart");
const shareTotal = document.querySelector("#share-total");
const shareLegend = document.querySelector("#share-legend");
const shareColors = ["#006d70", "#00b9ba", "#f5a000", "#ff7711", "#285a86", "#aab8bc"];
let preferredShareMetric = "leads";
const summaryPeriod = document.querySelector("#campaign-summary-period");
const summaryMetric = document.querySelector("#campaign-summary-metric");
const summaryRows = document.querySelector("#campaign-summary-rows");
const tableRows = document.querySelector("#rows");
const rowCount = document.querySelector("#row-count");
const updated = document.querySelector("#updated");
let dashboard;

function monthKey(year, index) {
  return `${year}-${String(index + 1).padStart(2, "0")}`;
}

function renderTimeline() {
  timelineYear.textContent = year;
  previousYear.disabled = year <= 1000;
  nextYear.disabled = year >= 9999;
  timeline.replaceChildren(...Array.from({ length: 12 }, (_, index) => {
    const button = document.createElement("button");
    const label = monthLabel.format(new Date(year, index, 1));
    const value = monthKey(year, index);
    button.type = "button";
    button.value = value;
    button.textContent = label.slice(0, 3);
    button.setAttribute("aria-label", `${label} de ${year}`);
    button.setAttribute("aria-pressed", String(value === selectedMonth));
    return button;
  }));
}

function selectPeriod() {
  const [year, month] = selectedMonth.split("-").map(Number);
  const label = monthLabel.format(new Date(year, month - 1, 1));
  selectedPeriod.textContent = `${label.charAt(0).toUpperCase() + label.slice(1)} de ${year}`;
  for (const button of timeline.children) {
    button.setAttribute("aria-pressed", String(button.value === selectedMonth));
  }
}

const costFormat = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cost = (value) => value == null ? "—" : costFormat.format(value);
const amount = (value) => (value == null ? "—" : formatCurrency.format(value));
const count = (value) => (value == null ? "—" : formatNumber.format(value));
const decimal = (value, digits = 2) => value === null || value === undefined ? "—" : Number(value).toLocaleString("pt-BR", { maximumFractionDigits: digits });
const percent = (value) => value === null || value === undefined ? "—" : `${decimal(value)}%`;
const escape = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);

const ratioPercent = (numerator, denominator) => numerator == null || denominator == null || !denominator ? null : (numerator / denominator) * 100;


function sumMetric(rows, metric) {
  const values = rows.map((row) => row[metric]).filter((value) => Number.isFinite(value));
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
}

function totalsForRows(rows) {
  const totals = {
    spend: sumMetric(rows, "spend"),
    leads: sumMetric(rows, "leads"),
    linkClicks: sumMetric(rows, "linkClicks"),
    impressions: sumMetric(rows, "impressions"),
    appointments: sumMetric(rows, "appointments"),
    attendances: sumMetric(rows, "attendances"),
    sales: sumMetric(rows, "sales"),
    revenue: sumMetric(rows, "revenue")
  };
  return {
    ...totals,
    cpl: totals.leads ? totals.spend / totals.leads : null,
    cpc: totals.linkClicks ? totals.spend / totals.linkClicks : null,
    ctr: ratioPercent(totals.linkClicks, totals.impressions),
    cpm: totals.impressions ? (totals.spend / totals.impressions) * 1000 : null,
    leadRate: ratioPercent(totals.leads, totals.linkClicks),
    leadToAttendanceRate: ratioPercent(totals.attendances, totals.leads),
    roas: totals.spend && totals.revenue != null ? totals.revenue / totals.spend : null
  };
}

function totalIdentity(rows, scope) {
  return `<div class="campaign"><strong>Total ${scope}</strong><span>${count(rows.length)} localidade${rows.length === 1 ? "" : "s"} no filtro atual</span></div>`;
}

function monthlyTotalRow(rows) {
  const totals = totalsForRows(rows);
  return `<tr class="total-row"><td>${totalIdentity(rows, "do período")}</td><td>—</td><td>${amount(totals.spend)}</td><td>${count(totals.leads)}</td><td>${percent(totals.leads == null ? null : 100)}</td><td>${cost(totals.cpl)}</td><td>${count(totals.linkClicks)}</td><td>${cost(totals.cpc)}</td><td>${percent(totals.ctr)}</td><td>${cost(totals.cpm)}</td><td>${percent(totals.leadRate)}</td><td>${count(totals.appointments)}</td><td>${count(totals.attendances)}</td><td>${percent(totals.leadToAttendanceRate)}</td><td>${count(totals.sales)}</td><td>${amount(totals.revenue)}</td><td>${totals.roas == null ? "—" : `${totals.roas.toFixed(2)}x`}</td></tr>`;
}

function dailyTotalRow(rows, scope = "do dia") {
  const totals = totalsForRows(rows);
  return `<tr class="total-row"><td>${totalIdentity(rows, scope)}</td><td>—</td><td>${amount(totals.spend)}</td><td>${count(totals.leads)}</td><td>${cost(totals.cpl)}</td><td>${count(totals.linkClicks)}</td><td>${cost(totals.cpc)}</td><td>${percent(totals.ctr)}</td><td>${cost(totals.cpm)}</td><td>${percent(totals.leadRate)}</td><td>${count(totals.appointments)}</td><td>${count(totals.attendances)}</td><td>${count(totals.sales)}</td><td>${amount(totals.revenue)}</td><td>${totals.roas == null ? "—" : `${totals.roas.toFixed(2)}x`}</td></tr>`;
}
function renderCards(totals) {
  const roas = totals.spend && totals.revenue != null ? totals.revenue / totals.spend : null;
  const leadToAttendance = ratioPercent(totals.attendances, totals.leads);
  const metricCards = [
    ["Investimento", amount(totals.spend), "Meta Ads"],
    ["Leads", count(totals.leads), "Registrados no Meta"],
    ["Custo por lead", cost(totals.leads && totals.spend != null ? totals.spend / totals.leads : null), "Investimento ÷ leads"],
    ["Agendamentos", count(totals.appointments), "Leads únicos nas planilhas"],
    ["Atendimentos", count(totals.attendances), "Registrados nas planilhas"],
    ["Atendimentos / leads", percent(leadToAttendance), "Proporção entre os totais do mês"]
  ];
  if (totals.sales != null) metricCards.push(["Vendas", count(totals.sales), "Base comercial"]);
  if (totals.revenue != null) metricCards.push(["Faturamento", amount(totals.revenue), roas === null ? "Base comercial" : `ROAS ${roas.toFixed(2)}x`]);
  cards.innerHTML = metricCards.map(([label, value, detail]) => `<article class="card"><p>${label}</p><strong>${value}</strong><small>${value === "—" ? "Sem dados no período" : detail}</small></article>`).join("");
}

function dailyValue(row, metric) {
  return row[metric] ?? null;
}

function dailyLabel(metric, value) {
  if (metric === "spend" || metric === "cpl" || metric === "cpc" || metric === "cpm") return amount(value);
  if (metric === "ctr" || metric === "leadRate") return percent(value);
  return count(value);
}

function selectedDailyWindow() {
  const days = (dashboard?.daily || []).map((row) => row.date).sort();
  const fallback = days.at(-1) || "";
  const range = Number(selectedDailyRange);
  let start;
  let end;
  if (selectedDailyRange === "custom") {
    start = dailyStart.value || selectedDailyDate || fallback;
    end = dailyEnd.value || selectedDailyDate || fallback;
    if (start > end) [start, end] = [end, start];
  } else {
    end = fallback;
    if (range === 2) {
      const yesterday = new Date(end + "T12:00:00Z");
      yesterday.setUTCDate(yesterday.getUTCDate() - 1);
      start = yesterday.toISOString().slice(0, 10);
      end = start;
    } else {
      const first = new Date(end + "T12:00:00Z");
      first.setUTCDate(first.getUTCDate() - range + 1);
      start = first.toISOString().slice(0, 10);
    }
  }
  if (selectedDailyRange !== "custom" && days[0] && start < days[0]) start = days[0];
  dailyStart.value = start;
  dailyEnd.value = end;
  return {
    start, end, range,
    dates: days.filter((date) => date >= start && date <= end)
  };
}

function aggregateDailyDetails(entries) {
  const groups = new Map();
  const metrics = ["spend", "leads", "linkClicks", "impressions", "reach", "appointments", "attendances", "sales", "revenue"];
  entries.forEach((entry) => {
    const current = groups.get(entry.key) || { ...entry, campaignNames: [], spend: 0, leads: 0, linkClicks: 0, impressions: 0, reach: 0, appointments: null, attendances: null, sales: null, revenue: null };
    metrics.forEach((metric) => {
      if (!Number.isFinite(entry[metric])) return;
      if (["appointments", "attendances", "sales", "revenue"].includes(metric) && current[metric] == null) current[metric] = 0;
      current[metric] += entry[metric];
    });
    entry.campaignNames.forEach((name) => { if (!current.campaignNames.includes(name)) current.campaignNames.push(name); });
    groups.set(entry.key, current);
  });
  return [...groups.values()].map((row) => ({
    ...row, cpl: row.leads ? row.spend / row.leads : null, cpc: row.linkClicks ? row.spend / row.linkClicks : null,
    ctr: ratioPercent(row.linkClicks, row.impressions), cpm: row.impressions ? (row.spend / row.impressions) * 1000 : null,
    leadRate: ratioPercent(row.leads, row.linkClicks), roas: row.spend && row.revenue != null ? row.revenue / row.spend : null
  }));
}

function dailyRangeLabel(window) {
  const format = (date) => date ? new Date(date + "T12:00:00").toLocaleDateString("pt-BR") : "—";
  const dates = "De " + format(window.start) + " até " + format(window.end);
  if (selectedDailyRange === "custom") return dates;
  if (window.range === 1) return "Hoje · " + dates;
  if (window.range === 2) return "Ontem · " + dates;
  const actualDays = Math.round((new Date(window.end + "T12:00:00Z") - new Date(window.start + "T12:00:00Z")) / 86400000) + 1;
  return (actualDays < window.range ? "Até " : "Últimos ") + window.range + " dias · " + dates;
}

function renderDailyDetail() {
  const window = selectedDailyWindow();
  const family = dailyFamily.value;
  const term = normalSearch(dailySearch.value);
  const filtered = aggregateDailyDetails((dashboard?.dailyDetails || []).filter((row) => window.dates.includes(row.date)))
    .filter((row) => !family || row.family === family)
    .filter((row) => normalSearch([row.family, row.location, ...row.campaignNames].join(" ")).includes(term));
  const rows = sortedTableRows(filtered, detailTableSort.field || "spend", detailTableSort.field ? detailTableSort.descending : true);
  const isDay = window.start === window.end;
  dailyPeriodSummary.textContent = dailyRangeLabel(window);
  dailyDetailNoteText.textContent = "Métricas de Meta Ads por localidade que teve entrega " + (isDay ? "no dia." : "no período.");
  dailyDetailPeriod.textContent = window.start && window.end
    ? dailyRangeLabel(window) + " · " + rows.length + " localidade" + (rows.length === 1 ? "" : "s") + " com entrega"
    : "Sem dados para este período.";
  dailyDetailRows.innerHTML = rows.length ? `${rows.map((row) => `<tr><td><div class="campaign"><strong>${escape(row.family)} · ${escape(row.location)}</strong><span>${escape(row.campaignNames.join(" · "))}</span></div></td><td><span class="badge active">${isDay ? "Rodou no dia" : "Rodou no período"}</span></td><td>${amount(row.spend)}</td><td>${count(row.leads)}</td><td>${cost(row.cpl)}</td><td>${count(row.linkClicks)}</td><td>${cost(row.cpc)}</td><td>${percent(row.ctr)}</td><td>${cost(row.cpm)}</td><td>${percent(row.leadRate)}</td><td>${count(row.appointments)}</td><td>${count(row.attendances)}</td><td>${count(row.sales)}</td><td>${amount(row.revenue)}</td><td>${row.roas == null ? "—" : `${row.roas.toFixed(2)}x`}</td></tr>`).join("")}${dailyTotalRow(rows, isDay ? "do dia" : "do período")}` : '<tr><td colspan="15">Nenhuma localidade com entrega para este filtro.</td></tr>';
}

function normalSearch(value = "") {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

function renderDaily() {
  const days = dashboard?.daily || [];
  if (!days.some((row) => row.date === selectedDailyDate)) selectedDailyDate = days.at(-1)?.date || "";
  dailyStart.min = days[0]?.date || "";
  dailyStart.max = days.at(-1)?.date || "";
  dailyEnd.min = days[0]?.date || "";
  dailyEnd.max = days.at(-1)?.date || "";
  if (!dailyStart.value) dailyStart.value = selectedDailyDate;
  if (!dailyEnd.value) dailyEnd.value = selectedDailyDate;
  const scope = dashboard?.scope || selectedPeriod.textContent;
  dailyPeriod.textContent = days.length
    ? scope + " · Selecione uma barra para abrir as localidades do dia"
    : scope + " · Dados diários indisponíveis para este período";
  const tableDays = sortedTableRows(days, dailyTableSort.field, dailyTableSort.descending);
  dailyRows.innerHTML = tableDays.length ? tableDays.map((row) => {
    const date = new Date(`${row.date}T12:00:00`).toLocaleDateString("pt-BR");
    return `<tr><td>${date}</td><td>${amount(row.spend)}</td><td>${count(row.leads)}</td><td>${cost(row.cpl)}</td><td>${count(row.linkClicks)}</td><td>${cost(row.cpc)}</td><td>${percent(row.ctr)}</td><td>${cost(row.cpm)}</td><td>${percent(row.leadRate)}</td></tr>`;
  }).join("") : '<tr><td colspan="9">Sem dados diários para este mês.</td></tr>';

  for (const option of dailyMetric.options) option.disabled = !days.some((row) => Number.isFinite(dailyValue(row, option.value)));
  if (dailyMetric.selectedOptions[0]?.disabled) dailyMetric.value = [...dailyMetric.options].find((option) => !option.disabled)?.value || "spend";
  const metric = dailyMetric.value;
  const maximum = Math.max(...days.map((row) => Number(dailyValue(row, metric)) || 0), 0);
  dailyPlot.replaceChildren();
  if (!days.length || maximum === 0) {
    dailyPlot.textContent = "Sem dados para exibir.";
    renderDailyDetail();
    return;
  }
  days.forEach((row) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "daily-bar";
    item.dataset.date = row.date;
    item.setAttribute("aria-pressed", String(row.date === selectedDailyDate));
    item.title = `${new Date(`${row.date}T12:00:00`).toLocaleDateString("pt-BR")}: ${dailyLabel(metric, dailyValue(row, metric))}`;
    const bar = document.createElement("span");
    bar.style.height = `${Math.max(4, (Number(dailyValue(row, metric)) / maximum) * 100)}%`;
    const label = document.createElement("small");
    label.textContent = row.date.slice(-2);
    item.append(bar, label);
    dailyPlot.append(item);
  });
  renderDailyDetail();
}

function renderShare(message) {
  shareChart.hidden = true;
  shareLegend.replaceChildren();
  shareMetric.disabled = Boolean(message);
  if (message) {
    sharePeriod.textContent = message;
    return;
  }

  for (const option of shareMetric.options) {
    option.disabled = !Number.isFinite(dashboard.totals[option.value]);
  }
  const preferred = [...shareMetric.options].find((option) => option.value === preferredShareMetric && !option.disabled);
  shareMetric.value = preferred?.value || [...shareMetric.options].find((option) => !option.disabled)?.value || "";
  const metric = shareMetric.value;
  const total = dashboard.totals[metric];
  if (!(total > 0)) {
    sharePeriod.textContent = `${selectedPeriod.textContent} · Sem dados para este indicador`;
    return;
  }

  const groups = dashboard.rows.filter((row) => row[metric] > 0)
    .sort((a, b) => b[metric] - a[metric]).slice(0, 5)
    .map((row) => [row.family === "SEM CAMPANHA" ? "Sem campanha" : `${row.family} · ${row.location}`, row[metric]]);
  const remainder = total - groups.reduce((sum, [, value]) => sum + value, 0);
  if (remainder > 0) groups.push(["Demais campanhas", remainder]);
  let start = 0;
  const slices = groups.map(([label, value], index) => {
    const color = shareColors[index];
    const percentage = ratioPercent(value, total);
    const item = document.createElement("li");
    item.style.setProperty("--share-color", color);
    item.innerHTML = `<span>${escape(label)}</span><strong>${percent(percentage)}</strong>`;
    item.title = `${label}: ${count(value)} de ${count(total)}`;
    shareLegend.append(item);
    const stop = Math.min(100, start + percentage);
    const slice = `${color} ${start}% ${stop}%`;
    start = stop;
    return slice;
  });
  sharePeriod.textContent = dashboard.scope || selectedPeriod.textContent;
  shareChart.style.background = `conic-gradient(${slices.join(", ")})`;
  shareTotal.textContent = count(total);
  shareChart.hidden = false;
}

shareMetric.addEventListener("change", () => {
  preferredShareMetric = shareMetric.value;
  renderShare();
});

function renderCampaignSummary({ rows, totals }) {
  const metric = totals.leads == null ? "appointments" : "leads";
  summaryMetric.textContent = metric === "leads" ? "Leads" : "Agend.";
  const campaigns = rows
    .filter((row) => row.family !== "SEM CAMPANHA" && Number.isFinite(row[metric]))
    .sort((a, b) => b[metric] - a[metric])
    .slice(0, 5);
  summaryRows.innerHTML = campaigns.length
    ? campaigns.map((row) => `<tr><td><strong>${escape(row.family)}</strong><span>${escape(row.location)}</span></td><td>${count(row[metric])}</td></tr>`).join("")
    : '<tr><td colspan="2">Sem campanhas no período.</td></tr>';
}

function nextColumnSort(field, current, descending) {
  return field === current ? !descending : false;
}

function sortedTableRows(rows, field, descending) {
  if (!field) return rows;
  return [...rows].sort((first, second) => {
    const a = first[field];
    const b = second[field];
    const missing = (v) => v == null || (typeof v === "number" && !Number.isFinite(v));
    if (missing(a)) return missing(b) ? 0 : 1;
    if (missing(b)) return -1;
    const comparison = field === "family"
      ? sortCollator.compare(a, b) || sortCollator.compare(first.location, second.location)
      : typeof a === "string" && typeof b === "string"
        ? sortCollator.compare(a, b)
        : Number(a) - Number(b);
    return descending ? -comparison : comparison;
  });
}

function bindColumnSort(table, fields, select) {
  const cells = Array.from(table.tHead.rows[0].cells);
  if (cells.length !== fields.length) return () => {};
  cells.forEach((cell, i) => {
    if (!fields[i]) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "table-sort-header";
    button.textContent = cell.textContent.trim();
    button.setAttribute("aria-label", button.textContent);
    button.title = "Clique para ordenar";
    button.addEventListener("click", () => select(fields[i]));
    cell.scope = "col";
    cell.replaceChildren(button);
  });

  return (field, descending, byColor = false) => {
    cells.forEach((cell, i) => {
      if (fields[i] && field === fields[i]) cell.setAttribute("aria-sort", byColor ? "other" : descending ? "descending" : "ascending");
      else cell.removeAttribute("aria-sort");
    });
  };
}


const funnelFields = ["family", "active", "spend", "leads", "leadShare", "cpl", "linkClicks", "cpc", "ctr", "cpm",
  "leadRate", "appointments", "attendances", "leadToAttendanceRate", "sales", "revenue", "roas"];
const coreFields = new Set(["family","spend","leads","cpl","appointments","attendances"]);
const financeFields = new Set(["sales","revenue","roas"]);
const ruleMetrics = {
  spend: ["Investimento (R$)", "low", cost], leads: ["Leads", "high", count],
  leadShare: ["Participação nos leads (%)", "high", percent], cpl: ["CPL (R$)", "low", cost],
  linkClicks: ["Cliques no link", "high", count], cpc: ["CPC (R$)", "low", cost], ctr: ["CTR (%)", "high", percent],
  cpm: ["CPM (R$)", "low", cost], leadRate: ["Conversão clique → lead (%)", "high", percent],
  appointments: ["Agendamentos", "high", count], attendances: ["Atendimentos", "high", count],
  leadToAttendanceRate: ["Atendimentos / leads (%)", "high", percent]
};
const levelNames = ["Crítico", "Atenção", "Favorável"];
const storageKey = "med-fluency-rules-v1";
const validRule = (rule) => rule && Number.isFinite(rule.low) && Number.isFinite(rule.high) &&
  rule.low >= 0 && rule.high > rule.low && ["low", "high"].includes(rule.direction);
let rules = {};
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
  for (const key of Object.keys(ruleMetrics)) if (validRule(saved?.[key])) rules[key] = saved[key];
} catch {}
function saveRules() {
  try { localStorage.setItem(storageKey, JSON.stringify(rules)); return true; } catch { return false; }
}
function parseThreshold(text) {
  const value = text.trim();
  return /^[0-9]+(?:[.,][0-9]+)?$/.test(value) ? Number(value.replace(",", ".")) : NaN;
}
function colorLevel(value, rule) {
  if (!Number.isFinite(value) || !rule) return null;
  if (value < rule.low) return rule.direction === "low" ? 2 : 0;
  if (value > rule.high) return rule.direction === "low" ? 0 : 2;
  return 1;
}
function sortedByColor(rows, field, favorableFirst) {
  const rule = rules[field];
  if (!rule) return rows;
  return [...rows].sort((a, b) => {
    const first = colorLevel(a[field], rule);
    const second = colorLevel(b[field], rule);
    if (first === null) return second === null ? 0 : 1;
    if (second === null) return -1;
    const difference = first - second;
    const byNumber = (a[field] - b[field]) * (rule.direction === "low" ? -1 : 1);
    return (difference || byNumber) * (favorableFirst ? -1 : 1);
  });
}
const colorSort = document.querySelector("#color-sort");
const colorDirection = document.querySelector("#color-direction");
const ruleMetric = document.querySelector("#rule-metric");
const ruleLow = document.querySelector("#rule-low");
const ruleHigh = document.querySelector("#rule-high");
const ruleDirection = document.querySelector("#rule-direction");
const ruleMessage = document.querySelector("#rule-message");
const ruleRemove = document.querySelector("#rule-remove");
const ruleCount = document.querySelector("#rule-count");
const rulesLegend = document.querySelector("#rules-legend");
const columnsButton = document.querySelector("#metric-columns");
let favorableFirst = false;
function showFunnelColumns() {
  const publicMode = dashboard?.mode?.startsWith("public-");
  Array.from(funnelTable.rows).forEach((row) => {
    if (row.cells.length !== funnelFields.length) return;
    funnelFields.forEach((field, i) => {
      row.cells[i].hidden = (publicMode && financeFields.has(field)) ||
        (!expandedMetrics && !coreFields.has(field) && !rules[field] && funnelSort.field !== field);
    });
  });
}
function syncColorControls() {
  const selected = colorSort.value;
  const entries = Object.entries(rules);
  colorSort.replaceChildren(new Option("Sem ordem por cor", ""),
    ...entries.map(([key]) => new Option(ruleMetrics[key][0], key)));
  colorSort.value = rules[selected] ? selected : "";
  colorSort.disabled = !entries.length;
  colorDirection.hidden = !colorSort.value;
  colorDirection.textContent = favorableFirst ? "Favorável primeiro" : "Crítico primeiro";
  ruleCount.textContent = entries.length ? String(entries.length) : "";
  document.querySelector("#color-key").hidden = !entries.length;
  rulesLegend.innerHTML = entries.length ? entries.map(([key, rule]) => {
    const [label, , format] = ruleMetrics[key];
    return `<li><strong>${label}</strong><span class="metric-level level-${rule.direction === "low" ? 2 : 0}">&lt; ${format(rule.low)}</span><span class="metric-level level-1">${format(rule.low)} a ${format(rule.high)}</span><span class="metric-level level-${rule.direction === "low" ? 0 : 2}">&gt; ${format(rule.high)}</span></li>`;
  }).join("") : "<li>Nenhuma regra ativa. Exemplo: CPL abaixo de R$ 10 em verde e acima de R$ 20 em vermelho. São exemplos, não metas sugeridas.</li>";
}
function showRuleEditor() {
  const key = ruleMetric.value;
  const rule = rules[key];
  ruleLow.value = rule ? String(rule.low).replace(".", ",") : "";
  ruleHigh.value = rule ? String(rule.high).replace(".", ",") : "";
  ruleDirection.value = rule?.direction || ruleMetrics[key][1];
  ruleRemove.disabled = !rule;
  ruleMessage.textContent = "";
}
function metricCell(row, key, maxLeads) {
  const text = ruleMetrics[key][2](row[key]);
  const level = colorLevel(row[key], rules[key]);
  if (level === null && key === "leads" && Number.isFinite(row.leads) && maxLeads > 0) {
    const share = Math.min(100, Math.max(0, row.leads / maxLeads * 100)).toFixed(1);
    return `<td><span class="lead-cell"><span aria-hidden="true" class="lead-bar" style="--lead-size:${share}%"></span><span class="metric-value">${text}</span></span></td>`;
  }
  return level === null ? `<td>${text}</td>` :
    `<td><span class="metric-level level-${level}" title="${levelNames[level]}"><span class="sr-only">${levelNames[level]}: </span><span class="metric-value">${text}</span></span></td>`;
}
function syncFunnelOrder() {
  const field = colorSort.value;
  updateFunnelHeaders(field || funnelSort.field, field ? favorableFirst : funnelSort.descending, Boolean(field));
  if (dashboard) renderRows();
}
for (const [key, [label]] of Object.entries(ruleMetrics)) ruleMetric.add(new Option(label, key));
ruleMetric.value = "cpl";
ruleMetric.addEventListener("change", showRuleEditor);
document.querySelector("#rules-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const key = ruleMetric.value;
  const next = { low: parseThreshold(ruleLow.value), high: parseThreshold(ruleHigh.value), direction: ruleDirection.value };
  if (!validRule(next)) {
    ruleMessage.textContent = "Use números sem separador de milhar. O limite inferior deve ser menor que o superior.";
    return;
  }
  rules[key] = next;
  const persisted = saveRules();
  showRuleEditor();
  syncColorControls();
  syncFunnelOrder();
  ruleMessage.textContent = persisted ? "Regra salva neste navegador." : "Regra aplicada, mas este navegador não permitiu salvá-la.";
});
ruleRemove.addEventListener("click", () => {
  delete rules[ruleMetric.value];
  const persisted = saveRules();
  showRuleEditor();
  syncColorControls();
  syncFunnelOrder();
  ruleMessage.textContent = persisted ? "Regra removida." : "Regra removida nesta sessão.";
});
colorSort.addEventListener("change", () => {
  favorableFirst = false;
  syncColorControls();
  syncFunnelOrder();
});
colorDirection.addEventListener("click", () => {
  favorableFirst = !favorableFirst;
  syncColorControls();
  syncFunnelOrder();
});
columnsButton.addEventListener("click", () => {
  expandedMetrics = !expandedMetrics;
  columnsButton.setAttribute("aria-pressed", String(expandedMetrics));
  columnsButton.textContent = expandedMetrics ? "Menos métricas" : "Mais métricas";
  showFunnelColumns();
});
function showView(view) {
  activeView = view;
  viewButtons.forEach((button) => {
    const active = button.dataset.view === view;
    button.setAttribute("aria-pressed", String(active));
    document.getElementById(button.getAttribute("aria-controls")).hidden = !active;
  });
  if (view === "trends" && loadedMonth === selectedMonth && trendMonth !== selectedMonth && dashboard) {
    trendMonth = selectedMonth;
    const month = selectedMonth;
    const data = dashboard;
    (trendModule ||= import("./trend.js")).then(({updateTrend}) => {
      if (loadedMonth === month) updateTrend(month, Promise.resolve(data));
    }).catch(() => {
      trendModule = undefined;
      trendMonth = "";
      document.querySelector("#trend-status").textContent = "Não foi possível carregar as tendências. Abra a aba novamente para tentar.";
    });
  }
}
viewButtons.forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
showRuleEditor();
syncColorControls();

function renderRows() {
  const term = search.value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const filtered = dashboard.rows.filter((row) => [row.family, row.location, ...row.campaignNames].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().includes(term));
  const rows = colorSort.value ? sortedByColor(filtered, colorSort.value, favorableFirst) : sortedTableRows(filtered, funnelSort.field, funnelSort.descending);
  const maxLeads = rows.reduce((max, row) => Number.isFinite(row.leads) ? Math.max(max, row.leads) : max, 0);
  exportCsv.disabled = refresh.disabled || rows.length === 0;
  rowCount.textContent = `${rows.length} resultado${rows.length === 1 ? "" : "s"}`;
  tableRows.innerHTML = rows.length ? `${rows.map((row) => `<tr><td><div class="campaign"><strong>${escape(row.family)} · ${escape(row.location)}</strong><span>${escape(row.campaignNames.join(" · ") || (dashboard.mode === "historical" ? "" : "Sem campanha Meta no período"))}</span></div></td><td><span class="badge ${row.active ? "active" : "paused"}">${row.active == null ? "—" : row.active ? "Ativa" : "Rodou no mês"}</span></td>${metricCell(row, "spend")}${metricCell(row, "leads", maxLeads)}${metricCell(row, "leadShare")}${metricCell(row, "cpl")}${metricCell(row, "linkClicks")}${metricCell(row, "cpc")}${metricCell(row, "ctr")}${metricCell(row, "cpm")}${metricCell(row, "leadRate")}${metricCell(row, "appointments")}${metricCell(row, "attendances")}${metricCell(row, "leadToAttendanceRate")}<td>${count(row.sales)}</td><td>${amount(row.revenue)}</td><td>${row.roas === null ? "—" : `${row.roas.toFixed(2)}x`}</td></tr>`).join("")}${monthlyTotalRow(rows)}` : `<tr><td colspan="17">Nenhum resultado para esta busca.</td></tr>`;
  showFunnelColumns();
}

function csvCell(text) {
  // Spreadsheet applications may interpret campaign names as formulas.
  const value = /^[\s\uFEFF]*[=+@-]/.test(text) && !/^-\d+(?:[,.]\d+)*%?$/.test(text)
    ? "'" + text
    : text;
  return '"' + value.replaceAll('"', '""') + '"';
}

exportCsv.addEventListener("click", () => {
  if (exportCsv.disabled) return;

  const lines = Array.from(funnelTable.rows, (row) =>
    Array.from(row.cells).filter((_, i) => !(dashboard.mode?.startsWith("public-") && financeFields.has(funnelFields[i])))
      .map((cell) => csvCell((cell.querySelector(".metric-value")?.textContent ?? (cell.querySelector(".campaign") ? [...cell.querySelector(".campaign").children].map((child) => child.textContent).filter(Boolean).join(" · ") : cell.textContent)).trim())).join(";")
  );
  const file = new Blob(["\uFEFF", lines.join("\r\n"), "\r\n"], {
    type: "text/csv;charset=utf-8"
  });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `med-fluency-funil-${selectedMonth}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

async function load() {
  currentRequest?.abort();
  const request = new AbortController();
  currentRequest = request;
  const month = selectedMonth;
  notice.className = "notice loading";
  notice.textContent = "Atualizando Meta Ads e planilhas...";
  renderShare("Carregando participação…");
  summaryPeriod.textContent = selectedPeriod.textContent;
  summaryRows.innerHTML = '<tr><td colspan="2">Carregando dados…</td></tr>';
  refresh.disabled = true;
  exportCsv.disabled = true;
  try {
    const monthlyResponse = fetch(`/api/dashboard?month=${month}`, { signal: request.signal });
    const response = await monthlyResponse;
    const data = await response.json();
    if (request !== currentRequest) return;
    if (!response.ok) throw new Error(data.error || "Não foi possível carregar os dados.");
    dashboard = {
      ...data,
      rows: data.rows.map((row) => ({
        ...row,
        leadToAttendanceRate: ratioPercent(row.attendances, row.leads),
        leadShare: ratioPercent(row.leads, data.totals.leads)
      }))
    };
    loadedMonth = month;
    trendMonth = "";
    if (activeView === "trends") showView("trends");
    document.querySelector("#view-daily").classList.toggle("public-daily", Boolean(dashboard.mode?.startsWith("public-")));
    summaryPeriod.textContent = dashboard.scope || selectedPeriod.textContent;
    renderCards(dashboard.totals);
    renderDaily();
    renderCampaignSummary(dashboard);
    renderShare();
    renderRows();
    notice.className = "notice";
    notice.textContent = dashboard.mode === "demo"
      ? "Modo demonstração: métricas simuladas para validar a estrutura."
      : dashboard.mode === "historical"
        ? "Histórico de agendamentos e atendimentos. Os demais indicadores estão indisponíveis neste mês."
      : dashboard.mode === "snapshot"
        ? `Snapshot fechado: ${dashboard.scope}. Meta, vendas, agendamentos e atendimentos consolidados.`
      : dashboard.mode === "public-live-totals"
        ? "Fontes: Meta Ads e planilhas de agendamentos e atendimentos."
      : dashboard.mode === "public-meta-only"
        ? (dashboard.appointmentStatus === "not-configured"
          ? "Meta Ads ao vivo. Não há planilha oficial de agendamentos para o mês selecionado."
          : "Meta Ads ao vivo. Agendamentos e atendimentos estão temporariamente indisponíveis.")
      : dashboard.mode === "appointments-live"
        ? "Meta Ads, agendamentos e atendimentos. Vendas e faturamento indisponíveis."
      : dashboard.mode === "meta-live"
        ? "Meta Ads ao vivo · " + (dashboard.scope || selectedPeriod.textContent) + ". Vendas, faturamento, agendamentos e atendimentos serão ativados na próxima conexão."
        : `Dados consolidados para ${month}. CA01 e CA02 estão incluídas.`;
    updated.textContent = dashboard.generatedAt
      ? `Última atualização: ${new Date(dashboard.generatedAt).toLocaleString("pt-BR")}.`
      : "";
  } catch (error) {
    if (request !== currentRequest) return;
    dashboard = undefined;
    renderShare("Participação indisponível.");
    summaryRows.innerHTML = '<tr><td colspan="2">Dados indisponíveis.</td></tr>';
    cards.innerHTML = ""; tableRows.innerHTML = ""; rowCount.textContent = "";
    notice.className = "notice error";
    notice.textContent = "Não foi possível carregar este período agora. Tente atualizar os dados.";
    updated.textContent = "";
  } finally {
    if (request === currentRequest) {
      refresh.disabled = false;
      exportCsv.disabled = !dashboard || tableRows.rows[0]?.cells.length !== funnelTable.tHead.rows[0].cells.length;
    }
  }
}

search.addEventListener("input", () => dashboard && renderRows());
const updateFunnelHeaders = bindColumnSort(funnelTable, funnelFields, (field) => {
  funnelSort.descending = colorSort.value ? false : nextColumnSort(field, funnelSort.field, funnelSort.descending);
  funnelSort.field = field;
  colorSort.value = "";
  syncColorControls();
  syncFunnelOrder();
});
const updateDailyHeaders = bindColumnSort(dailyRows.closest("table"), [
  "date", "spend", "leads", "cpl", "linkClicks", "cpc", "ctr", "cpm", "leadRate"
], (field) => {
  dailyTableSort.descending = nextColumnSort(field, dailyTableSort.field, dailyTableSort.descending);
  dailyTableSort.field = field;
  updateDailyHeaders(field, dailyTableSort.descending);
  if (dashboard) renderDaily();
});
const updateDetailHeaders = bindColumnSort(dailyDetailRows.closest("table"), [
  "family", null, "spend", "leads", "cpl", "linkClicks", "cpc", "ctr", "cpm", "leadRate",
  "appointments", "attendances", "sales", "revenue", "roas"
], (field) => {
  detailTableSort.descending = nextColumnSort(field, detailTableSort.field, detailTableSort.descending);
  detailTableSort.field = field;
  updateDetailHeaders(field, detailTableSort.descending);
  if (dashboard) renderDailyDetail();
});
previousYear.addEventListener("click", () => {
  year -= 1;
  renderTimeline();
});
nextYear.addEventListener("click", () => {
  year += 1;
  renderTimeline();
});
timeline.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || button.value === selectedMonth) return;
  selectedMonth = button.value;
  selectPeriod();
  load();
});
renderTimeline();
selectPeriod();
dailyMetric.addEventListener("change", renderDaily);
dailyPlot.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-date]");
  if (!button) return;
  selectedDailyDate = button.dataset.date;
  selectedDailyRange = "custom";
  dailyStart.value = selectedDailyDate;
  dailyEnd.value = selectedDailyDate;
  renderDaily();
});
dailyRangeButtons.forEach((button) => button.addEventListener("click", () => {
  selectedDailyRange = button.dataset.dailyRange;
  if (selectedDailyRange !== "custom") {
    dailyPeriodMenu.open = false;
    renderDailyDetail();
  }
}));
dailyRangeApply.addEventListener("click", () => {
  selectedDailyRange = "custom";
  selectedDailyDate = dailyEnd.value || dailyStart.value || selectedDailyDate;
  dailyPeriodMenu.open = false;
  renderDailyDetail();
});
dailyFamily.addEventListener("change", renderDailyDetail);
dailySearch.addEventListener("input", renderDailyDetail);
refresh.addEventListener("click", load);
load();
