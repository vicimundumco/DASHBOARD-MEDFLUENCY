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
let selectedDailyRange = "7";
let dailyExpanded = false;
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
const dailyColorSort = document.querySelector("#daily-color-sort");
const dailyColorDirection = document.querySelector("#daily-color-direction");
let dailyFavorableFirst = false;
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
    revenue: sumMetric(rows, "revenue"),
    roasRevenue: sumMetric(rows.map(row => ({roasRevenue: row.roasRevenue ?? (Number.isFinite(row.revenue) && row.spend > 0 ? row.revenue : null)})), "roasRevenue")
  };
  const localScoped = rows.some(row => typeof row.isLocalTraffic === "boolean");
  const trafficSpend = localScoped ? (sumMetric(rows.filter(row => row.isLocalTraffic), "spend") ?? 0) : totals.spend;
  const trafficRevenue = localScoped ? (sumMetric(rows, "trafficRevenue") ?? 0) : totals.roasRevenue;
  return {
    ...totals, trafficSpend, trafficRevenue,
    cpl: totals.leads ? totals.spend / totals.leads : null,
    cpc: totals.linkClicks ? totals.spend / totals.linkClicks : null,
    ctr: ratioPercent(totals.linkClicks, totals.impressions),
    cpm: totals.impressions ? (totals.spend / totals.impressions) * 1000 : null,
    leadRate: ratioPercent(totals.leads, totals.linkClicks),
    leadToAttendanceRate: ratioPercent(totals.attendances, totals.leads),
    roas: trafficSpend > 0 && trafficRevenue != null ? trafficRevenue / trafficSpend : null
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
  const withTax = roasIncludingMediaTax(totals.roas, totals.trafficSpend);
  return `<tr class="total-row"><td>${totalIdentity(rows, scope)}</td><td>—</td><td>${amount(totals.spend)}</td><td>${count(totals.leads)}</td><td>—</td><td>${cost(totals.cpl)}</td><td>${count(totals.linkClicks)}</td><td>${cost(totals.cpc)}</td><td>${percent(totals.ctr)}</td><td>${cost(totals.cpm)}</td><td>${percent(totals.leadRate)}</td><td>${count(totals.appointments)}</td><td>${count(totals.attendances)}</td><td>${percent(totals.leadToAttendanceRate)}</td><td>${count(totals.sales)}</td><td>${amount(totals.revenue)}</td><td>${totals.roas == null ? "—" : `${totals.roas.toFixed(2)}x`}</td><td>${withTax == null ? "—" : `${decimal(withTax)}x`}</td></tr>`;
}
const mediaTaxRate = 0.125;
function roasIncludingMediaTax(roas, spend) {
  if (!Number.isFinite(roas) || !Number.isFinite(spend) || spend <= 0) return null;
  return roas / (1 + mediaTaxRate);
}

function renderMetricCard([label,value,detail]) {
  return `<article class="card"><p>${label}</p><strong>${value}</strong><small>${value === "—" ? "Sem dados no período" : detail}</small></article>`;
}

function renderRoasPair(roas, withTax, spend, localScoped = false) {
  const asRatio = value => value == null ? "—" : `${decimal(value)}x`;
  return `<div class="roas-pair" aria-label="Comparação de ROAS">${[
    [localScoped ? "ROAS do tráfego" : "ROAS", asRatio(roas), localScoped ? "Receita local ÷ gasto local" : "Receita atribuída ÷ gasto"],
    [localScoped ? "ROAS do tráfego com imposto" : "ROAS com imposto", asRatio(withTax), `${localScoped ? "Gasto local" : "Gasto"} + 12,5%: ${cost(spend * (1 + mediaTaxRate))}`]
  ].map(renderMetricCard).join("")}</div>`;
}

function renderCards(totals) {
  const trafficScoped = totals.trafficSpend != null;
  const financeSpend = trafficScoped ? totals.trafficSpend : totals.spend;
  const roas = trafficScoped ? totals.roas : totals.roas ?? (totals.spend > 0 && totals.revenue != null ? totals.revenue / totals.spend : null);
  const roasWithTax = roasIncludingMediaTax(roas, financeSpend);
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
  if (totals.revenue != null) {
    metricCards.push(["Faturamento geral", amount(totals.revenue), "Todas as fontes, inclusive sem origem"]);
    if (trafficScoped) metricCards.push(["Faturamento do tráfego", amount(totals.trafficRevenue), "Só campanhas de localidade"]);
  }
  cards.innerHTML = metricCards.map(renderMetricCard).join("") +
    (totals.revenue != null ? renderRoasPair(roas, roasWithTax, financeSpend, trafficScoped) : "");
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
  if (!fallback) return {start:"",end:"",range,dates:[]};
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
  const metrics = ["spend", "leads", "linkClicks", "impressions", "reach", "appointments", "attendances", "sales", "revenue", "trafficRevenue"];
  entries.forEach((entry) => {
    const current = groups.get(entry.key) || { ...entry, campaignNames: [], spend: 0, leads: 0, linkClicks: 0, impressions: 0, reach: 0, appointments: null, attendances: null, sales: null, revenue: null, trafficRevenue: null };
    metrics.forEach((metric) => {
      if (!Number.isFinite(entry[metric])) return;
      if (["appointments", "attendances", "sales", "revenue", "trafficRevenue"].includes(metric) && current[metric] == null) current[metric] = 0;
      current[metric] += entry[metric];
    });
    entry.campaignNames.forEach((name) => { if (!current.campaignNames.includes(name)) current.campaignNames.push(name); });
    groups.set(entry.key, current);
  });
  return [...groups.values()].map((row) => ({
    ...row, cpl: row.leads ? row.spend / row.leads : null, cpc: row.linkClicks ? row.spend / row.linkClicks : null,
    ctr: ratioPercent(row.linkClicks, row.impressions), cpm: row.impressions ? (row.spend / row.impressions) * 1000 : null,
    leadRate: ratioPercent(row.leads, row.linkClicks), roas: row.isLocalTraffic !== false && row.spend > 0 && row.revenue != null ? row.revenue / row.spend : null,
    roasWithTax: row.isLocalTraffic !== false && row.spend > 0 && row.revenue != null ? row.revenue / (row.spend * (1 + mediaTaxRate)) : null
  }));
}

function dailyRangeLabel(window) {
  const format = (date) => date ? new Date(date + "T12:00:00").toLocaleDateString("pt-BR") : "—";
  const dates = "De " + format(window.start) + " até " + format(window.end);
  if (selectedDailyRange === "custom") return dates;
  if (window.range === 1) return "Último dia · " + dates;
  if (window.range === 2) return "Dia anterior · " + dates;
  const actualDays = Math.round((new Date(window.end + "T12:00:00Z") - new Date(window.start + "T12:00:00Z")) / 86400000) + 1;
  return (actualDays < window.range ? "Até " : "Últimos ") + window.range + " dias · " + dates;
}


const dailyDetailFields = [
  "family", null, "spend", "leads", "leadShare", "cpl", "linkClicks", "cpc", "ctr", "cpm", "leadRate",
  "appointments", "attendances", "leadToAttendanceRate", "sales", "revenue", "roas", "roasWithTax"
];
function syncDailyRuleControls(family) {
  const activeFamilies = family ? [family] : familyKeys;
  const keys = [...new Set(activeFamilies.flatMap(key => Object.keys(rules[key] || {})))];
  const selected = dailyColorSort.value;
  dailyColorSort.replaceChildren(new Option("Por indicador", ""),
    ...keys.map(key => new Option(ruleMetrics[key][0], key)));
  dailyColorSort.value = keys.includes(selected) ? selected : "";
  document.querySelector("#daily-color-order").hidden = !keys.length;
  dailyColorDirection.hidden = !dailyColorSort.value;
  dailyColorDirection.textContent = dailyFavorableFirst ? "Favorável primeiro" : "Crítico primeiro";
  return keys;
}

const dailyCoreFields = new Set(["family","spend","leads","cpl","appointments","attendances","revenue","roas","roasWithTax"]);
function renderDailySummary(rows, allDates, attributedRows, window, grouped) {
  const spend = sumMetric(rows, "spend");
  const leads = sumMetric(rows, "leads");
  const appointments = sumMetric(rows, "appointments");
  const attendances = sumMetric(rows, "attendances");
  const values = [
    ["Investimento", amount(spend), "Meta Ads"],
    ["Leads", count(leads), "Meta Ads"],
    ["CPL", cost(leads && spend != null ? spend / leads : null), "Investimento ÷ leads"],
    ["Agendamentos", count(appointments), "Registros no período"],
    ["Atendimentos", count(attendances), "Registros no período"]
  ];
  const financeAvailable = dailyHasFinance();
  const localScoped = dashboard?.salesStatus === "live";
  const revenue = sumMetric(grouped ? rows : allDates, "revenue");
  const financeSpend = localScoped
    ? (grouped ? sumMetric(attributedRows.filter(row => row.isLocalTraffic), "spend") ?? 0 : sumMetric(allDates, "trafficSpend"))
    : spend;
  const revenueForRoas = localScoped
    ? (grouped ? sumMetric(attributedRows,"trafficRevenue") ?? 0 : sumMetric(allDates,"trafficRevenue"))
    : sumMetric(attributedRows.filter(row => row.spend > 0), "revenue") ?? 0;
  const roas = financeAvailable && financeSpend > 0 && revenue != null && revenueForRoas != null ? revenueForRoas / financeSpend : null;
  if (financeAvailable) {
    values.push([grouped ? "Faturamento no filtro" : "Faturamento geral", amount(revenue), grouped ? "Campanhas selecionadas" : "Todas as fontes, inclusive sem origem"]);
    if (localScoped) values.push(["Faturamento do tráfego", amount(revenueForRoas), "Só campanhas de localidade"]);
  }
  document.querySelector("#daily-summary").innerHTML = values.map(renderMetricCard).join("") +
    (financeAvailable ? renderRoasPair(roas, roasIncludingMediaTax(roas, financeSpend), financeSpend, localScoped) : "") +
    `<p class="panel-caption">${grouped ? "Resumo dos filtros de público e busca." : "Totais gerais do período."} As contagens de agendamentos e atendimentos são somas diárias.${!grouped && financeAvailable ? " O faturamento geral inclui todas as fontes. O ROAS considera apenas campanhas de localidade." : ""}</p>`;

}
function renderDailyDetail() {
  const window = selectedDailyWindow();
  const family = dailyFamily.value;
  const ruleKeys = syncDailyRuleControls(family);
  const term = normalSearch(dailySearch.value);
  const dates = new Set(window.dates);
  const source = aggregateDailyDetails((dashboard?.dailyDetails || []).filter(row => dates.has(row.date)));
  const dayLeads = sumMetric(source, "leads");
  const filtered = source
    .filter((row) => !family || row.family === family)
    .filter((row) => normalSearch([row.family, row.location, ...row.campaignNames].join(" ")).includes(term))
    .map(row => ({...row, leadShare: ratioPercent(row.leads, dayLeads), leadToAttendanceRate: ratioPercent(row.attendances, row.leads)}));
  const dateRows = (dashboard?.daily || []).filter(row => dates.has(row.date));
  renderDailySummary(family || term ? filtered : dateRows, dateRows, filtered, window, Boolean(family || term));
  dailyRangeButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.dailyRange === selectedDailyRange)));
  const rows = dailyColorSort.value
    ? sortedByColor(filtered, dailyColorSort.value, dailyFavorableFirst, family)
    : sortedTableRows(filtered, detailTableSort.field || "spend", detailTableSort.field ? detailTableSort.descending : true, detailTableSort.secondary, detailTableSort.secondaryDescending);
  updateDetailHeaders(dailyColorSort.value || detailTableSort.field, dailyColorSort.value ? dailyFavorableFirst : detailTableSort.descending, Boolean(dailyColorSort.value), detailTableSort.secondary, detailTableSort.secondaryDescending);
  const isDay = window.start === window.end;
  dailyPeriodSummary.textContent = "Datas personalizadas";
  dailyDetailNoteText.textContent = "As cores de CPL seguem as faixas de cada público.";
  if (!window.start) dailyDetailNoteText.textContent = "Sem dados diários para o mês selecionado.";
  dailyDetailPeriod.textContent = window.start && window.end
    ? dailyRangeLabel(window) + " · " + rows.length + " localidade" + (rows.length === 1 ? "" : "s") + " no período"
    : "Sem dados para este período.";
  dailyDetailRows.innerHTML = rows.length ? `${rows.map((row) => `<tr><td>${campaignIdentity(row)}</td><td><span class="badge active">${row.spend > 0 || row.impressions > 0 ? (isDay ? "Rodou no dia" : "Rodou no período") : "Sem entrega"}</span></td>${dailyDetailFields.slice(2,14).map(key => metricCell(row,key)).join("")}<td>${count(row.sales)}</td><td>${amount(row.revenue)}</td><td>${row.roas == null ? "—" : `${row.roas.toFixed(2)}x`}</td><td>${row.roasWithTax == null ? "—" : `${decimal(row.roasWithTax)}x`}</td></tr>`).join("")}${dailyTotalRow(rows, isDay ? "do dia" : "do período")}` : '<tr><td colspan="18">Nenhuma campanha para este filtro.</td></tr>';

  const table = dailyDetailRows.closest("table");
  table.dataset.view = dailyExpanded ? "full" : "compact";
  for (const row of table.rows) {
    if (row.cells.length !== dailyDetailFields.length) continue;
    dailyDetailFields.forEach((field, i) => {
      row.cells[i].hidden = !dailyFieldAvailable(field) || (!dailyExpanded && !dailyCoreFields.has(field) && !ruleKeys.includes(field) && field !== detailTableSort.field && field !== detailTableSort.secondary);
    });
  }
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

const displayedTwoDecimals = new Set(["cpl","cpc","cpm","ctr","leadRate","leadToAttendanceRate","leadShare"]);
function sortableValue(record, field) {
  const value = record[field];
  if (Number.isFinite(value) && displayedTwoDecimals.has(field)) return Number(roundedCpl.format(value));
  if (Number.isFinite(value) && (field === "roas" || field === "roasWithTax")) return Number(value.toFixed(2));
  return value;
}
function compareTableRows(first, second, field, descending) {
  if (!field) return 0;
  const a = sortableValue(first, field);
  const b = sortableValue(second, field);
  const missing = (v) => v == null || (typeof v === "number" && !Number.isFinite(v));
  if (missing(a)) return missing(b) ? 0 : 1;
  if (missing(b)) return -1;
  const comparison = field === "family"
    ? sortCollator.compare(a, b) || sortCollator.compare(first.location, second.location)
    : typeof a === "string" && typeof b === "string"
      ? sortCollator.compare(a, b)
      : Number(a) - Number(b);
  return descending ? -comparison : comparison;
}

function sortedTableRows(rows, field, descending, secondary, secondaryDescending) {
  if (!field) return rows;
  return [...rows].sort((a, b) => compareTableRows(a, b, field, descending) ||
    compareTableRows(a, b, secondary, secondaryDescending));
}

function bindMultiSort(id, table, fields, state, apply, available) {
  const form = document.querySelector("#" + id + " form");
  const primary = form.elements.namedItem("primary");
  const secondary = form.elements.namedItem("secondary");
  const firstDirection = form.elements.namedItem("primaryDirection");
  const secondDirection = form.elements.namedItem("secondaryDirection");
  const status = form.querySelector('[role="status"]');
  function sync() {
    const labels = Array.from(table.tHead.rows[0].cells).map(cell => cell.textContent.trim());
    const options = fields.map((field, i) => [field, labels[i]]).filter(([field]) => field && available(field));
    if (state.field && !options.some(([field]) => field === state.field)) state.field = "";
    if (state.secondary && !options.some(([field]) => field === state.secondary)) state.secondary = "";
    for (const select of [primary, secondary]) {
      select.replaceChildren(new Option("Selecione", ""), ...options.map(([field,label]) => new Option(label,field)));
    }
    primary.value = state.field || "";
    secondary.value = state.secondary || "";
    firstDirection.value = state.descending ? "desc" : "asc";
    secondDirection.value = state.secondaryDescending ? "desc" : "asc";
    status.textContent = state.field && state.secondary ? "2 critérios ativos." : state.field ? "1 critério ativo." : "";
  }
  function commitOrder() {
    if (secondary.value && (!primary.value || primary.value === secondary.value)) {
      status.textContent = "Escolha duas colunas diferentes.";
      return;
    }
    Object.assign(state, {field:primary.value, descending:firstDirection.value === "desc",
                          secondary:secondary.value, secondaryDescending:secondDirection.value === "desc"});
    apply();
    status.textContent = state.field && state.secondary ? "2 critérios ativos." : state.field ? "1 critério ativo." : "";
  }
  primary.addEventListener("change", () => {
    if (primary.value === secondary.value || !primary.value) secondary.value = "";
    commitOrder();
  });
  for (const input of [secondary, firstDirection, secondDirection]) input.addEventListener("change", commitOrder);
  form.addEventListener("submit", event => { event.preventDefault(); commitOrder(); });
  form.addEventListener("reset", event => {
    event.preventDefault();
    Object.assign(state,{field:"",descending:false,secondary:"",secondaryDescending:false});
    apply();
    sync();
  });
  return sync;
}

function headerSort(field, state, colorOrder) {
  if (!colorOrder && field === state.secondary) {
    state.secondaryDescending = !state.secondaryDescending;
  } else {
    if (field !== state.field || colorOrder) state.secondary = "";
    state.descending = colorOrder ? false : nextColumnSort(field, state.field, state.descending);
    state.field = field;
  }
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

  return (field, descending, byColor = false, secondary = "", secondaryDescending = false) => {
    cells.forEach((cell, i) => {
      if (fields[i] && field === fields[i]) cell.setAttribute("aria-sort", byColor ? "other" : descending ? "descending" : "ascending");
      else cell.removeAttribute("aria-sort");
      if (!byColor && secondary && fields[i] === secondary) {
        cell.dataset.sortPriority = "2";
        if (cell.firstElementChild) cell.firstElementChild.dataset.secondaryArrow = secondaryDescending ? "↓ 2" : "↑ 2";
      } else cell.removeAttribute("data-sort-priority");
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
const families = { MEDICOS: "Médicos", SAUDE: "Saúde" };
const familyKeys = Object.keys(families);

const cplBandColors = Object.freeze(["#9D2D34", "#B77913", "#168457"]);
const rules = Object.freeze({
  MEDICOS: Object.freeze({cpl: Object.freeze({low: 12, high: 15, greenIncludesLow: true, colors: cplBandColors})}),
  SAUDE: Object.freeze({cpl: Object.freeze({low: 1.8, high: 2, greenIncludesLow: false, colors: cplBandColors})})
});
// Use the same two-decimal precision as the CPL the visitor can see.
const roundedCpl = new Intl.NumberFormat("en-US", {useGrouping: false, maximumFractionDigits: 2});
function colorLevel(value, rule) {
  if (!Number.isFinite(value) || value < 0 || !rule) return null;
  const displayed = Number(roundedCpl.format(value));
  if (displayed < rule.low || (rule.greenIncludesLow && displayed === rule.low)) return 2;
  if (displayed > rule.high) return 0;
  return 1;
}
function sortedByColor(rows, field, favorableFirst, family) {
  return [...rows].sort((a, b) => {
    const ruleA = rules[a.family]?.[field];
    const ruleB = rules[b.family]?.[field];
    const first = colorLevel(a[field], ruleA);
    const second = colorLevel(b[field], ruleB);
    if (first === null) return second === null ? 0 : 1;
    if (second === null) return -1;
    const difference = first - second;
    // Separate thresholds are comparable as bands, not as raw magnitudes across audiences.
    const byNumber = family && ruleA === ruleB ? b[field] - a[field] : 0;
    return (difference || byNumber) * (favorableFirst ? -1 : 1);
  });
}
const colorSort = document.querySelector("#color-sort");
const colorDirection = document.querySelector("#color-direction");
const funnelFamily = document.querySelector("#funnel-family");
const activeOnly = document.querySelector("#active-only");
const columnsButton = document.querySelector("#metric-columns");
let favorableFirst = false;
function audienceLabel(family) {
  return `<span class="audience-tag">${escape(families[family] || family || "Sem público")}</span>`;
}
function campaignIdentity(row, fallback = "") {
  return `<div class="campaign"><strong>${escape(row.location)}</strong>${audienceLabel(row.family)}<span class="campaign-names">${escape(row.campaignNames.join(" · ") || fallback)}</span></div>`;
}
const funnelFieldAvailable = (field) =>
  !financeFields.has(field) || !dashboard?.mode?.startsWith("public-") ||
    (field !== "sales" && dashboard.salesStatus === "live");
const dailyHasFinance = () => dashboard?.salesStatus === "live" || dashboard?.mode === "integrated";
const dailyFieldAvailable = (field) => {
  if (field === "roasWithTax") return dailyHasFinance();
  if (!financeFields.has(field) || !dashboard?.mode?.startsWith("public-")) return true;
  return field !== "sales" && dailyHasFinance();
};
function showFunnelColumns() {
  const officialSales = dashboard?.salesStatus === "live";
  const activeFamilies = funnelFamily.value ? [funnelFamily.value] : familyKeys;
  Array.from(funnelTable.rows).forEach((row) => {
    if (row.cells.length !== funnelFields.length) return;
    funnelFields.forEach((field, i) => {
      row.cells[i].hidden = !funnelFieldAvailable(field) ||
        (!expandedMetrics && !((dashboard?.mode === "integrated" || officialSales) && ["revenue","roas"].includes(field)) && !coreFields.has(field) && !activeFamilies.some(family => rules[family]?.[field]) && funnelSort.field !== field && funnelSort.secondary !== field && !(activeOnly.checked && field === "active"));
    });
  });
}
function customLevel(level, rule, content) {
  return `<span class="metric-level level-${level} custom-level" style="--level-color:${rule.colors[level]}" title="${levelNames[level]}">${content}</span>`;
}
function syncColorControls() {
  const selected = colorSort.value;
  const all = familyKeys.flatMap(family => Object.entries(rules[family]).map(([key, rule]) => ({family, key, rule})));
  const entries = funnelFamily.value ? all.filter(entry => entry.family === funnelFamily.value) : all;
  const keys = [...new Set(entries.map(entry => entry.key))];
  colorSort.replaceChildren(new Option("Por indicador", ""),
    ...keys.map((key) => new Option(ruleMetrics[key][0], key)));
  colorSort.value = keys.includes(selected) ? selected : "";
  colorSort.disabled = !keys.length;
  colorDirection.hidden = !colorSort.value;
  colorDirection.textContent = favorableFirst ? "Favorável primeiro" : "Crítico primeiro";
}
function renderRuleLegends() {
  const markup = familyKeys.map((family) => {
    const rule = rules[family].cpl;
    const green = rule.greenIncludesLow ? "Até " : "Abaixo de ";
    const warning = rule.greenIncludesLow ? "Acima de " : "De ";
    return `<li>${audienceLabel(family)}${customLevel(2, rule, green + cost(rule.low))}${customLevel(1, rule, warning + cost(rule.low) + " até " + cost(rule.high))}${customLevel(0, rule, "Acima de " + cost(rule.high))}</li>`;
  }).join("");
  document.querySelector("#rules-legend").innerHTML = markup;
  document.querySelector("#daily-rules-legend").innerHTML = markup;
}
function metricCell(row, key, maxLeads) {
  const text = ruleMetrics[key][2](row[key]);
  const rule = rules[row.family]?.[key];
  const level = colorLevel(row[key], rule);
  if (level !== null) {
    return `<td>${customLevel(level, rule, `<span class="sr-only">${levelNames[level]}: </span><span class="metric-value">${text}</span>`)}</td>`;
  }
  if (key === "leads" && Number.isFinite(row.leads) && maxLeads > 0) {
    const share = Math.min(100, Math.max(0, row.leads / maxLeads * 100)).toFixed(1);
    return `<td><span class="lead-cell"><span aria-hidden="true" class="lead-bar" style="--lead-size:${share}%"></span><span class="metric-value">${text}</span></span></td>`;
  }
  return `<td>${text}</td>`;
}
function renderAudience(rows = []) {
  const group = familyKeys.map(key => {
    const relevant = rows.filter(row => row.family === key);
    return {key, spend: sumMetric(relevant, "spend"), leads: sumMetric(relevant, "leads"), appointments: sumMetric(relevant, "appointments"), attendances: sumMetric(relevant, "attendances")};
  });
  const maxLeads = Math.max(0, ...group.map(item => item.leads ?? 0));
  const target = document.querySelector("#audience-rows");
  target.innerHTML = group.map(({key,spend,leads,appointments,attendances}) => {
    const width = maxLeads && leads !== null ? Math.min(100, Math.max(0, leads / maxLeads * 100)) : 0;
    const cpl = spend != null && leads > 0 ? spend / leads : null;
    return `<article class="audience-card">
      <button type="button" class="audience-filter-button" data-select-family="${key}" aria-label="Ver campanhas de ${families[key]}">${families[key]} <span aria-hidden="true">↗</span></button>
      <div class="audience-leads"><strong>${count(leads)}</strong><span>leads Meta</span></div>
      <div class="audience-track" aria-hidden="true"><span style="width:${width.toFixed(1)}%"></span></div>
      <dl><div><dt>CPL</dt><dd>${cost(cpl)}</dd></div><div><dt>Investimento</dt><dd>${amount(spend)}</dd></div><div><dt>Agendamentos</dt><dd>${count(appointments)}</dd></div><div><dt>Atendimentos</dt><dd>${count(attendances)}</dd></div></dl>
    </article>`;
  }).join("");
}
function syncFunnelOrder() {
  const field = colorSort.value;
  updateFunnelHeaders(field || funnelSort.field, field ? favorableFirst : funnelSort.descending, Boolean(field), funnelSort.secondary, funnelSort.secondaryDescending);
  if (dashboard) renderRows();
}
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
function selectFamily(family) {
  funnelFamily.value = family;
  syncColorControls();
  syncFunnelOrder();
}
funnelFamily.addEventListener("change", () => selectFamily(funnelFamily.value));
activeOnly.addEventListener("change", () => { if (dashboard) renderRows(); });
document.querySelector("#audience-rows").addEventListener("click", event => {
  const button = event.target.closest("[data-select-family]");
  if (!button) return;
  search.value = "";
  selectFamily(button.dataset.selectFamily);
  funnelFamily.focus();
  document.querySelector(".funnel-panel").scrollIntoView({block: "start"});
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
  if (view === "daily" && dashboard) renderDailyDetail();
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
renderRuleLegends();
syncColorControls();

function renderRows() {
  const term = search.value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const filtered = dashboard.rows.filter((row) => (!funnelFamily.value || row.family === funnelFamily.value) &&
    (!activeOnly.checked || row.active === true) && normalSearch([row.family, row.location, ...row.campaignNames].join(" ")).includes(term));
  const rows = colorSort.value ? sortedByColor(filtered, colorSort.value, favorableFirst, funnelFamily.value) : sortedTableRows(filtered, funnelSort.field, funnelSort.descending, funnelSort.secondary, funnelSort.secondaryDescending);
  const maxLeads = rows.reduce((max, row) => Number.isFinite(row.leads) ? Math.max(max, row.leads) : max, 0);
  exportCsv.disabled = refresh.disabled || rows.length === 0;
  rowCount.textContent = `${rows.length} resultado${rows.length === 1 ? "" : "s"}`;
  tableRows.innerHTML = rows.length ? `${rows.map((row) => `<tr><td>${campaignIdentity(row, dashboard.mode === "historical" ? "" : "Sem campanha Meta no período")}</td><td><span class="badge ${row.active ? "active" : "paused"}">${row.active == null || !row.campaignNames.length ? "—" : row.active ? "Ativa" : "Sem campanha ativa"}</span></td>${metricCell(row, "spend")}${metricCell(row, "leads", maxLeads)}${metricCell(row, "leadShare")}${metricCell(row, "cpl")}${metricCell(row, "linkClicks")}${metricCell(row, "cpc")}${metricCell(row, "ctr")}${metricCell(row, "cpm")}${metricCell(row, "leadRate")}${metricCell(row, "appointments")}${metricCell(row, "attendances")}${metricCell(row, "leadToAttendanceRate")}<td>${count(row.sales)}</td><td>${amount(row.revenue)}</td><td>${row.roas === null ? "—" : `${row.roas.toFixed(2)}x`}</td></tr>`).join("")}${monthlyTotalRow(rows)}` : `<tr><td colspan="17">Nenhum resultado para esta busca.</td></tr>`;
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
    Array.from(row.cells).filter((_, i) => funnelFieldAvailable(funnelFields[i]))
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
    activeOnly.disabled = ["historical", "snapshot", "demo"].includes(dashboard.mode);
    if (activeOnly.disabled) activeOnly.checked = false;
    if (loadedMonth !== month) {
      dailyStart.value = "";
      dailyEnd.value = "";
      selectedDailyDate = "";
    }
    loadedMonth = month;
    trendMonth = "";
    if (activeView === "trends") showView("trends");
    document.querySelector("#view-daily").classList.toggle("public-daily", Boolean(dashboard.mode?.startsWith("public-")));
    summaryPeriod.textContent = dashboard.scope || selectedPeriod.textContent;
    syncFunnelMultiSort();
    syncDailyMultiSort();
    syncFunnelOrder();
    renderCards(dashboard.totals);
    renderAudience(dashboard.rows);
    renderDaily();
    renderCampaignSummary(dashboard);
    renderShare();
    notice.className = "notice";
    notice.textContent = dashboard.mode === "demo"
      ? "Modo demonstração: métricas simuladas para validar a estrutura."
      : dashboard.mode === "historical"
        ? "Histórico de agendamentos e atendimentos. Os demais indicadores estão indisponíveis neste mês."
      : dashboard.mode === "snapshot"
        ? `Snapshot fechado: ${dashboard.scope}. Meta, vendas, agendamentos e atendimentos consolidados.`
      : dashboard.mode === "public-live-totals"
        ? (dashboard.salesStatus === "live" ? "Fontes: Meta Ads, agendamentos, atendimentos e faturamento líquido." : "Fontes: Meta Ads e planilhas de agendamentos e atendimentos.")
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
    cards.innerHTML = ""; document.querySelector("#audience-rows").replaceChildren(); tableRows.innerHTML = ""; rowCount.textContent = "";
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
  headerSort(field, funnelSort, colorSort.value);
  colorSort.value = "";
  syncColorControls();
  syncFunnelOrder();
  syncFunnelMultiSort();
});
const updateDailyHeaders = bindColumnSort(dailyRows.closest("table"), [
  "date", "spend", "leads", "cpl", "linkClicks", "cpc", "ctr", "cpm", "leadRate"
], (field) => {
  dailyTableSort.descending = nextColumnSort(field, dailyTableSort.field, dailyTableSort.descending);
  dailyTableSort.field = field;
  updateDailyHeaders(field, dailyTableSort.descending);
  if (dashboard) renderDaily();
});
const updateDetailHeaders = bindColumnSort(dailyDetailRows.closest("table"), dailyDetailFields, (field) => {
  headerSort(field, detailTableSort, dailyColorSort.value);
  dailyColorSort.value = "";
  if (dashboard) renderDailyDetail();
  syncDailyMultiSort();
});
const syncFunnelMultiSort = bindMultiSort("funnel-multi-sort", funnelTable, funnelFields, funnelSort, () => {
  colorSort.value = "";
  syncColorControls();
  syncFunnelOrder();
}, funnelFieldAvailable);
const syncDailyMultiSort = bindMultiSort("daily-multi-sort", dailyDetailRows.closest("table"), dailyDetailFields, detailTableSort, () => {
  dailyColorSort.value = "";
  if (dashboard) renderDailyDetail();
}, dailyFieldAvailable);
syncFunnelMultiSort();
syncDailyMultiSort();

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
dailyColorSort.addEventListener("change", () => {
  dailyFavorableFirst = false;
  renderDailyDetail();
});
dailyColorDirection.addEventListener("click", () => {
  dailyFavorableFirst = !dailyFavorableFirst;
  renderDailyDetail();
});
dailySearch.addEventListener("input", renderDailyDetail);
const dailyViewButtons = [...document.querySelectorAll("[data-daily-columns]")];
dailyViewButtons.forEach(button => button.addEventListener("click", () => {
  dailyExpanded = button.dataset.dailyColumns === "full";
  dailyViewButtons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
  if (dashboard) renderDailyDetail();
}));
refresh.addEventListener("click", load);
load();
