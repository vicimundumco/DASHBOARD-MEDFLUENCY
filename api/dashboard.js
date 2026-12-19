import crypto from "node:crypto";
import { appointmentHistory } from "../lib/appointment-history.js";

const META_GRAPH = "https://graph.facebook.com/v21.0";
const DEFAULT_ACCOUNTS = [];

const normal = (value = "") => String(value)
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

const asNumber = (value) => {
  if (typeof value === "number") return value;
  const raw = String(value ?? "0").replace(/R\$\s?/g, "").replace(/\s/g, "");
  const comma = raw.lastIndexOf(",");
  const dot = raw.lastIndexOf(".");
  const normalized = comma > -1 && dot > -1
    ? (comma > dot ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, ""))
    : raw.replace(",", ".");
  return Number(normalized) || 0;
};

const monthBounds = (month) => {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Mês inválido. Use YYYY-MM.");
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { since: `${month}-01`, until: `${month}-${String(lastDay).padStart(2, "0")}` };
};

const reportBounds = (month) => {
  const bounds = monthBounds(month);
  const today = new Date().toISOString().slice(0, 10);
  return month === today.slice(0, 7) && today < bounds.until ? { ...bounds, until: today } : bounds;
};

const rangeBounds = (month, range = "month") => {
  const bounds = reportBounds(month);
  const days = Number(range);
  if (![1, 3, 7, 14].includes(days)) return bounds;
  const first = new Date(bounds.since + "T12:00:00Z");
  const last = new Date(bounds.until + "T12:00:00Z");
  const since = new Date(Math.max(first.getTime(), last.getTime() - (days - 1) * 86400000));
  return { since: since.toISOString().slice(0, 10), until: bounds.until };
};

const rangeScope = (month, range = "month") => {
  const { since, until } = rangeBounds(month, range);
  const format = (date) => new Date(date + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC" });
  const days = Number(range);
  if (![1, 3, 7, 14].includes(days)) return format(since) + " a " + format(until);
  return days === 1 ? "Hoje · " + format(until) : "Últimos " + days + " dias · " + format(since) + " a " + format(until);
};

const verifiedCampaignAliases = Object.freeze({
  "MEDICOS|CAPITAIS": ["MEDICOS","CAPITAIS CONSOLIDADA"],
  "MEDICOS|CAPITAL": ["MEDICOS","CAPITAIS CONSOLIDADA"],
  "SAUDE|CAMPO DOS GOYTACAZES": ["SAUDE","CAMPOS DOS GOYTACAZES"],
  "SAUDE|CAMPOS GOYTACAZES": ["SAUDE","CAMPOS DOS GOYTACAZES"],
  "SAUDE|CAMPOS GOYATACAZES": ["SAUDE","CAMPOS DOS GOYTACAZES"],
  "SAUDE|CAMPOS DOS GOYATCAZES": ["SAUDE","CAMPOS DOS GOYTACAZES"],
  "MEDICOS|JOINVILE": ["MEDICOS","JOINVILLE"],
  "MEDICOS|SOCABA": ["MEDICOS","SOROCABA"],
  "OUTROS|AUDE VILA VELHA": ["SAUDE","VILA VELHA"],
  "SAUDE|VILHA VELHA": ["SAUDE","VILA VELHA"],
  "OUTROS|AUDE APARECIDA GOIANIA": ["SAUDE","APARECIDA GOIANIA"],
  "SAUDE|APARACIDA GOIANIA": ["SAUDE","APARECIDA GOIANIA"]
});

export function campaignIdentity(rawName = "") {
  const value = normal(rawName);
  let family = value.includes("SAUDE") ? "SAUDE" : value.includes("MEDIC") ? "MEDICOS" : "OUTROS";
  let location = value
    .replace(/\b(SAUDE|MEDICOS|MEDICO|TESTE|DE|DO|DA|E|CRIATIVO|CRIATIVOS|PUBLICO|INTERESSE|ADV|COPIA|CAMPANHA|LEAD|LEADS|FORMULARIO|FORM|NOVO|NOVA)\b/g, " ")
    .replace(/\b\d+\b/g, " ").replace(/\s+/g, " ").trim() || "SEM LOCALIDADE";
  const alias = verifiedCampaignAliases[`${family}|${location}`];
  if (alias) [family, location] = alias;
  return { family, location, key: `${family}|${location}`, raw: String(rawName ?? "") };
}

function statusRules() {
  const list = (name, fallback) => (process.env[name] || fallback)
    .split(",").map(normal).filter(Boolean);
  return {
    appointment: list("APPOINTMENT_STATUS_KEYWORDS", "AGUARDANDO CONFIRMACAO,REMARCACAO,REMARCOU,CHAMADA REALIZADA,ENTRADA COMPROU,DESISTIU,AGUARDANDO PAGAMENTO"),
    attendance: list("ATTENDANCE_STATUS_KEYWORDS", "CHAMADA REALIZADA,ENTRADA COMPROU,AGUARDANDO PAGAMENTO")
  };
}

export function statusMatches(status, keywords) {
  const original = normal(status);
  // The commercial sheet uses both word orders for confirmed calls.
  const canonical = original === "REALIZOU CHAMADA E COMPROU" ? "CHAMADA REALIZADA E COMPROU" : original;
  return keywords.some(keyword => original.includes(keyword) || canonical.includes(keyword));
}

function serviceAccount() {
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!json) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON não configurada na Vercel.");
  try { return JSON.parse(json); } catch { throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON não é um JSON válido."); }
}

function base64url(value) {
  return Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
}

async function googleAccessToken() {
  const account = serviceAccount();
  const now = Math.floor(Date.now() / 1000);
  const header = base64url({ alg: "RS256", typ: "JWT" });
  const claims = base64url({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
    aud: account.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  });
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const assertion = `${header}.${claims}.${signer.sign(account.private_key, "base64url")}`;
  const response = await fetch(account.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`Google OAuth: ${data.error_description || data.error || response.status}`);
  return data.access_token;
}

async function googleSheetsGet(path) {
  const token = await googleAccessToken();
  const response = await fetch(`https://sheets.googleapis.com/v4/${path}`, {
    headers: { authorization: `Bearer ${token}` }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`Google Sheets: ${data.error?.message || response.status}`);
  return data;
}

async function values(sheetId, range) {
  return googleSheetsGet(`spreadsheets/${sheetId}/values/${encodeURIComponent(range)}?majorDimension=ROWS`)
    .then((data) => data.values || []);
}

async function metaFetch(path, params) {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) throw new Error("META_ACCESS_TOKEN não configurado na Vercel.");
  const query = new URLSearchParams({ ...params, access_token: token });
  const response = await fetch(`${META_GRAPH}/${path}?${query}`);
  const data = await response.json();
  if (!response.ok) throw new Error(`Meta Ads: ${data.error?.message || response.status}`);
  return data;
}

async function metaCampaigns(month, range = "month") {
  const accountIds = (process.env.META_AD_ACCOUNT_IDS || DEFAULT_ACCOUNTS.join(","))
    .split(",").map((id) => id.trim()).filter(Boolean);
  if (!accountIds.length) throw new Error("META_AD_ACCOUNT_IDS não configurada na Vercel.");
  const { since, until } = rangeBounds(month, range);
  const groups = await Promise.all(accountIds.map(async (accountId) => {
    const [campaignsResult, insightsResult] = await Promise.all([
      metaFetch(`act_${accountId}/campaigns`, { fields: "id,name,effective_status,status,created_time,start_time,stop_time", limit: "500" }),
      metaFetch(`act_${accountId}/insights`, {
        level: "campaign", time_range: JSON.stringify({ since, until }),
        fields: "campaign_id,campaign_name,spend,impressions,reach,clicks,inline_link_clicks,actions,cost_per_action_type", limit: "500"
      })
    ]);
    const insightByCampaign = new Map((insightsResult.data || []).map((row) => [row.campaign_id, row]));
    return (campaignsResult.data || []).map((campaign) => {
      const insight = insightByCampaign.get(campaign.id) || {};
      const actions = insight.actions || [];
      const officialLead = actions.find((item) => item.action_type === "lead");
      const leads = asNumber(officialLead?.value);
      return {
        id: campaign.id, accountId, name: campaign.name, status: campaign.effective_status || campaign.status,
        active: campaign.effective_status === "ACTIVE", spend: asNumber(insight.spend),
        impressions: asNumber(insight.impressions), reach: asNumber(insight.reach), linkClicks: asNumber(insight.inline_link_clicks || insight.clicks), leads,
        ...campaignIdentity(campaign.name)
      };
    });
  }));
  return groups.flat().filter((campaign) => campaign.active || campaign.spend > 0);
}

async function metaLiveDashboard(month, range = "month") {
  const [meta, dailyData] = await Promise.all([metaCampaigns(month, range), metaDaily(month, range)]);
  const rows = mergeData(meta, [], []).map((row) => ({
    ...row, appointments: null, attendances: null, sales: null, revenue: null,
    cpa: null, leadToAttendanceRate: null, roas: null
  }));
  const summary = totals(rows);
  summary.appointments = null;
  summary.attendances = null;
  summary.sales = null;
  summary.revenue = null;
  return {
    month, scope: rangeScope(month, range), range, mode: "meta-live", generatedAt: new Date().toISOString(), totals: summary, rows,
    daily: dailyData.daily, dailyDetails: dailyData.details,
    sources: { metaAccounts: (process.env.META_AD_ACCOUNT_IDS || "").split(",").filter(Boolean), salesSheet: null, appointmentSheet: null }
  };
}



function isoSalesDate(value) {
  const raw = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const match = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!match) return "";
  const [, day, month, year] = match;
  const fullYear = year.length === 2 ? `20${year}` : year;
  return `${fullYear}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function integratedDaily(dailyData, sales, appointments, month) {
  const details = new Map(dailyData.details.map((row) => [`${row.date}|${row.key}`, {
    ...row, appointments: 0, attendances: 0, sales: 0, revenue: 0
  }]));
  const ensure = (date, identity) => {
    const mapKey = `${date}|${identity.key}`;
    if (!details.has(mapKey)) details.set(mapKey, {
      date, key: identity.key, family: identity.family, location: identity.location, campaignNames: [], accounts: [], active: false,
      spend: 0, leads: 0, linkClicks: 0, impressions: 0, reach: 0,
      appointments: 0, attendances: 0, sales: 0, revenue: 0
    });
    return details.get(mapKey);
  };
  sales.forEach((sale) => {
    const date = isoSalesDate(sale.date);
    if (!date) return;
    const row = ensure(date, sale);
    row.sales += 1;
    row.revenue += sale.value;
  });
  const scheduled = new Set();
  const attended = new Set();
  appointments.forEach((appointment) => {
    const date = `${month}-${String(appointment.day || "").split("/")[0].padStart(2, "0")}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const row = ensure(date, appointment);
    const dedupe = `${date}|${appointment.key}|${appointment.leadKey}`;
    if (appointment.appointment && !scheduled.has(dedupe)) { row.appointments += 1; scheduled.add(dedupe); }
    if (appointment.attendance && !attended.has(dedupe)) { row.attendances += 1; attended.add(dedupe); }
  });
  const enrich = (row) => ({
    ...row,
    cpl: row.leads ? row.spend / row.leads : null,
    cpc: row.linkClicks ? row.spend / row.linkClicks : null,
    ctr: row.impressions ? (row.linkClicks / row.impressions) * 100 : null,
    cpm: row.impressions ? (row.spend / row.impressions) * 1000 : null,
    leadRate: row.linkClicks ? (row.leads / row.linkClicks) * 100 : null,
    roas: row.spend ? row.revenue / row.spend : null
  });
  const detailRows = [...details.values()].map(enrich).sort((a, b) => a.date.localeCompare(b.date) || b.spend - a.spend);
  const daily = new Map();
  detailRows.forEach((row) => {
    const item = daily.get(row.date) || { date: row.date, spend: 0, leads: 0, linkClicks: 0, impressions: 0, reach: 0 };
    ["spend","leads","linkClicks","impressions","reach","appointments","attendances","sales","revenue"].forEach((metric) => { item[metric] = (item[metric] || 0) + (row[metric] || 0); });
    daily.set(row.date, item);
  });
  return {
    daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)).map(enrich),
    details: detailRows
  };
}

async function integratedDashboard(month, range = "month") {
  const { since, until } = rangeBounds(month, range);
  const inRange = (date) => Boolean(date && date >= since && date <= until);
  const [meta, salesSource, appointmentSource, dailyData] = await Promise.all([
    metaCampaigns(month, range),
    process.env.SALES_SHEET_ID
      ? salesRows(month).then((data) => ({ data, available: true }), () => ({ data: [], available: false }))
      : Promise.resolve({ data: [], available: false }),
    appointmentRows(month),
    metaDaily(month, range)
  ]);
  const sales = salesSource.data.filter((entry) => inRange(isoSalesDate(entry.date)));
  const appointments = appointmentSource.filter((entry) => inRange(month + "-" + entry.day.split("/")[0]));
  const rows = mergeData(meta, sales, appointments);
  const daily = integratedDaily(dailyData, sales, appointments, month);
  const summary = totals(rows);
  if (!salesSource.available) {
    for (const entry of [summary, ...rows, ...daily.daily, ...daily.details]) {
      entry.sales = null;
      entry.revenue = null;
      entry.roasRevenue = null;
      entry.roas = null;
    }
  }
  summary.roas = summary.spend > 0 && summary.roasRevenue != null ? summary.roasRevenue / summary.spend : null;
  return {
    month, scope: rangeScope(month, range), range, mode: salesSource.available ? "integrated" : "appointments-live",
    generatedAt: new Date().toISOString(), totals: summary, rows, daily: daily.daily, dailyDetails: daily.details,
    sources: {
      metaAccounts: (process.env.META_AD_ACCOUNT_IDS || "").split(",").filter(Boolean),
      salesSheet: salesSource.available ? "LEADS VENDAS" : null,
      appointmentSheet: "Agendamentos mensais"
    }
  };
}

async function metaDaily(month, range = "month") {
  const accountIds = (process.env.META_AD_ACCOUNT_IDS || DEFAULT_ACCOUNTS.join(","))
    .split(",").map((id) => id.trim()).filter(Boolean);
  const { since, until } = rangeBounds(month, range);
  const responses = await Promise.all(accountIds.map(async (accountId) => ({
    accountId,
    result: await metaFetch(`act_${accountId}/insights`, {
      level: "campaign", time_range: JSON.stringify({ since, until }), time_increment: "1",
      fields: "date_start,campaign_id,campaign_name,spend,impressions,reach,clicks,inline_link_clicks,actions", limit: "5000"
    })
  })));
  const byDay = new Map();
  const byDayCampaign = new Map();

  responses.forEach(({ accountId, result }) => (result.data || []).forEach((entry) => {
    if (!entry.date_start) return;
    const lead = (entry.actions || []).find((item) => item.action_type === "lead");
    const metrics = {
      spend: asNumber(entry.spend), leads: asNumber(lead?.value),
      linkClicks: asNumber(entry.inline_link_clicks || entry.clicks),
      impressions: asNumber(entry.impressions), reach: asNumber(entry.reach)
    };
    const daily = byDay.get(entry.date_start) || { date: entry.date_start, spend: 0, leads: 0, linkClicks: 0, impressions: 0, reach: 0 };
    Object.entries(metrics).forEach(([name, value]) => { daily[name] += value; });
    byDay.set(entry.date_start, daily);

    const identity = campaignIdentity(entry.campaign_name || "SEM CAMPANHA");
    const detailKey = `${entry.date_start}|${identity.key}`;
    const detail = byDayCampaign.get(detailKey) || {
      date: entry.date_start, key: identity.key, family: identity.family, location: identity.location,
      campaignNames: [], accounts: [], active: true, spend: 0, leads: 0, linkClicks: 0, impressions: 0, reach: 0,
      appointments: null, attendances: null, sales: null, revenue: null, roas: null
    };
    Object.entries(metrics).forEach(([name, value]) => { detail[name] += value; });
    if (entry.campaign_name && !detail.campaignNames.includes(entry.campaign_name)) detail.campaignNames.push(entry.campaign_name);
    if (!detail.accounts.includes(accountId)) detail.accounts.push(accountId);
    byDayCampaign.set(detailKey, detail);
  }));

  const enrich = (row) => ({
    ...row,
    cpl: row.leads ? row.spend / row.leads : null,
    cpc: row.linkClicks ? row.spend / row.linkClicks : null,
    ctr: row.impressions ? (row.linkClicks / row.impressions) * 100 : null,
    cpm: row.impressions ? (row.spend / row.impressions) * 1000 : null,
    leadRate: row.linkClicks ? (row.leads / row.linkClicks) * 100 : null
  });
  return {
    daily: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).map(enrich),
    details: [...byDayCampaign.values()].sort((a, b) => a.date.localeCompare(b.date) || b.spend - a.spend).map(enrich)
  };
}

async function salesRows(month, sheetId = process.env.SALES_SHEET_ID) {
  if (!sheetId) throw new Error("SALES_SHEET_ID não configurada na Vercel.");
  // Fetch only reporting date, campaign, and net value; never fetch name, phone or profession.
  const query = new URLSearchParams({majorDimension: "ROWS", valueRenderOption: "FORMATTED_VALUE"});
  query.append("ranges", "'LEADS VENDAS'!B1:B");
  query.append("ranges", "'LEADS VENDAS'!F1:G");
  const {valueRanges} = await googleSheetsGet(`spreadsheets/${encodeURIComponent(sheetId)}/values:batchGet?${query}`);
  const dates = valueRanges?.[0]?.values || [];
  const entries = valueRanges?.[1]?.values || [];
  if (normal(dates[0]?.[0]) !== "DATA" || normal(entries[0]?.[0]) !== "CAMPANHA" ||
      normal(entries[0]?.[1]) !== "VALOR LIQUIDO") throw new Error("Cabeçalhos de LEADS VENDAS não reconhecidos.");
  return dates.slice(1).flatMap((row, i) => {
    const date = isoSalesDate(row[0]);
    if (!date.startsWith(month + "-")) return [];
    const [campaign, value] = entries[i + 1] || [];
    if (value == null || !/\d/.test(String(value))) return [];
    const identity = String(campaign || "").trim() ? campaignIdentity(campaign)
      : {key: "OUTROS|SEM CAMPANHA IDENTIFICADA", family: "OUTROS", location: "SEM CAMPANHA IDENTIFICADA"};
    return [{date, value: asNumber(value), ...identity}];
  });
}

function appointmentSheetId(month) {
  const key = "APPOINTMENT_SHEET_ID_" + month.replace("-", "_");
  const explicitId = process.env[key]?.trim();
  if (explicitId) return explicitId;
  if (process.env.APPOINTMENT_SHEET_IDS_JSON) {
    let ids;
    try { ids = JSON.parse(process.env.APPOINTMENT_SHEET_IDS_JSON); }
    catch { throw new Error("APPOINTMENT_SHEET_IDS_JSON não é um JSON válido."); }
    if (!ids || typeof ids !== "object" || Array.isArray(ids)) {
      throw new Error("APPOINTMENT_SHEET_IDS_JSON precisa mapear YYYY-MM para IDs de planilha.");
    }
    return Object.hasOwn(ids, month) && typeof ids[month] === "string" ? ids[month].trim() : "";
  }
  return process.env.APPOINTMENT_SHEET_ID?.trim() || "";
}

function appointmentTabsForMonth(sheets, month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const byDay = new Map();
  for (const { properties: { title, hidden } } of sheets) {
    if (hidden) continue;
    const match = /^(\d{2})\/(\d{2})(?:\/(\d{4}|\d{2}))?$/.exec(title.trim());
    if (!match) continue;
    const [, dayText, monthText, yearText] = match;
    const day = Number(dayText);
    if (Number(monthText) !== monthNumber || day < 1 || day > lastDay) continue;
    if (yearText && yearText !== String(year) && yearText !== String(year).slice(-2)) continue;
    const prior = byDay.get(day);
    if (!prior || (!prior.explicitYear && yearText)) {
      byDay.set(day, { title, day: dayText + "/" + monthText, explicitYear: Boolean(yearText) });
    }
  }
  return [...byDay.entries()].sort(([a], [b]) => a - b).map(([, value]) => value);
}

function readAppointmentTab(rows, tab, rules) {
  const headerIndex = rows.slice(0, 12).findIndex((row) => {
    const keys = row.map(normal);
    return keys.includes("NOME") && keys.includes("CAMPANHA") && keys.includes("TELEFONE");
  });
  if (headerIndex < 0) {
    if (rows.some((row) => row.filter((cell) => String(cell ?? "").trim()).length >= 3)) {
      throw new Error("Cabeçalho de agendamento não reconhecido na aba " + tab.title + ".");
    }
    return { entries: [], statusAvailable: true };
  }
  const keys = rows[headerIndex].map(normal);
  const col = (...labels) => labels.map((label) => keys.indexOf(label)).find((index) => index >= 0) ?? -1;
  const indices = {
    sdr: col("SDR"), name: col("NOME"), phone: col("TELEFONE"), profession: col("PROFISSAO"),
    segment: col("ATUACAO", "SEGMENTO", "PUBLICO"), campaign: col("CAMPANHA"), status: col("STATUS"),
    value: col("VALOR VENDA BRUTO", "VALOR BRUTO", "VALOR DA VENDA")
  };
  const statusAvailable = indices.status >= 0;
  const read = (row, key) => row[indices[key]] ?? "";
  const entries = rows.slice(headerIndex + 1).filter((row) =>
    String(read(row, "name")).trim() && String(read(row, "campaign")).trim() &&
    normal(read(row, "name")) !== "NOME"
  ).map((row) => {
    const [sdr, name, phone, profession, segment, campaign, status, value] =
      ["sdr", "name", "phone", "profession", "segment", "campaign", "status", "value"].map((key) => read(row, key));
    const identity = campaignIdentity(campaign);
    const leadKey = normal(phone || name) || identity.key + "|" + normal(name);
    return { day: tab.day, sdr, name, phone, profession, segment, campaign, status,
      value: asNumber(value), leadKey, appointment: statusAvailable && statusMatches(status, rules.appointment),
      attendance: statusAvailable && statusMatches(status, rules.attendance), ...identity };
  });
  return { entries, statusAvailable };
}

async function appointmentRows(month) {
  const sheetId = appointmentSheetId(month);
  if (!sheetId) throw new Error("Planilha mensal não configurada.");
  const meta = await googleSheetsGet("spreadsheets/" + sheetId + "?fields=sheets.properties(title,hidden)");
  const tabs = appointmentTabsForMonth(meta.sheets || [], month);
  if (!tabs.length) throw new Error("A planilha não tem abas diárias do mês solicitado.");
  const params = new URLSearchParams({ majorDimension: "ROWS" });
  for (const tab of tabs) params.append("ranges", "'" + tab.title.replace(/'/g, "''") + "'!A1:R1000");
  const batch = await googleSheetsGet("spreadsheets/" + sheetId + "/values:batchGet?" + params);
  if (batch.valueRanges?.length !== tabs.length) throw new Error("O Google não retornou todas as abas mensais.");
  const results = batch.valueRanges.map((range, i) => readAppointmentTab(range.values || [], tabs[i], statusRules()));
  if (results.some((result) => !result.statusAvailable)) throw new Error("Há aba mensal sem coluna Status. Os dados não foram contabilizados.");
  return results.flatMap((result) => result.entries);
}

function emptyRecord(key, family, location) {
  return { key, family, location, meta: [], sales: [], appointments: [], attendances: [] };
}

function mergeData(meta, sales, appointments) {
  const data = new Map();
  const upsert = (entry) => {
    if (!data.has(entry.key)) data.set(entry.key, emptyRecord(entry.key, entry.family, entry.location));
    return data.get(entry.key);
  };
  meta.forEach((entry) => upsert(entry).meta.push(entry));
  sales.forEach((entry) => upsert(entry).sales.push(entry));
  const seenAppointments = new Set();
  const seenAttendances = new Set();
  appointments.forEach((entry) => {
    const target = upsert(entry);
    const dedupeKey = `${entry.key}|${entry.leadKey}`;
    if (entry.appointment && !seenAppointments.has(dedupeKey)) { target.appointments.push(entry); seenAppointments.add(dedupeKey); }
    if (entry.attendance && !seenAttendances.has(dedupeKey)) { target.attendances.push(entry); seenAttendances.add(dedupeKey); }
  });
  return [...data.values()].map((entry) => {
    const metrics = entry.meta.reduce((total, campaign) => ({
      spend: total.spend + campaign.spend, impressions: total.impressions + campaign.impressions, reach: total.reach + campaign.reach,
      linkClicks: total.linkClicks + campaign.linkClicks, leads: total.leads + campaign.leads
    }), { spend: 0, impressions: 0, reach: 0, linkClicks: 0, leads: 0 });
    const revenue = entry.sales.reduce((total, sale) => total + sale.value, 0);
    return {
      key: entry.key, family: entry.family, location: entry.location,
      campaignNames: [...new Set(entry.meta.map((campaign) => campaign.name))], accounts: [...new Set(entry.meta.map((campaign) => campaign.accountId))],
      active: entry.meta.some((campaign) => campaign.active), ...metrics, sales: entry.sales.length, revenue,
      roasRevenue: metrics.spend > 0 ? revenue : 0,
      appointments: entry.appointments.length, attendances: entry.attendances.length,
      cpl: metrics.leads ? metrics.spend / metrics.leads : null, cpc: metrics.linkClicks ? metrics.spend / metrics.linkClicks : null,
      ctr: metrics.impressions ? (metrics.linkClicks / metrics.impressions) * 100 : null, cpm: metrics.impressions ? (metrics.spend / metrics.impressions) * 1000 : null,
      leadRate: metrics.linkClicks ? (metrics.leads / metrics.linkClicks) * 100 : null,
      cpa: entry.appointments.length ? metrics.spend / entry.appointments.length : null,
      leadToAttendanceRate: metrics.leads ? (entry.attendances.length / metrics.leads) * 100 : null, roas: metrics.spend ? revenue / metrics.spend : null
    };
  }).sort((a, b) => b.spend - a.spend || b.revenue - a.revenue);
}

function totals(rows) {
  return rows.reduce((result, row) => ({
    spend: result.spend + row.spend, leads: result.leads + row.leads, sales: result.sales + row.sales, revenue: result.revenue + row.revenue,
    roasRevenue: result.roasRevenue + (row.roasRevenue ?? 0),
    linkClicks: result.linkClicks + (row.linkClicks || 0), impressions: result.impressions + (row.impressions || 0),
    appointments: result.appointments + row.appointments, attendances: result.attendances + row.attendances
  }), { spend: 0, leads: 0, sales: 0, revenue: 0, roasRevenue: 0, linkClicks: 0, impressions: 0, appointments: 0, attendances: 0 });
}

function snapshotDashboard(month) {
  if (process.env.DASHBOARD_MODE !== "snapshot") return null;
  const monthlySnapshot = /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ? process.env[`DASHBOARD_SNAPSHOT_${month.replace("-", "_")}`]
    : undefined;
  const source = monthlySnapshot || process.env.DASHBOARD_SNAPSHOT;
  if (!source && Object.hasOwn(appointmentHistory, month)) return historicalDashboard(month);
  if (!source) throw new Error("DASHBOARD_SNAPSHOT não configurada na Vercel.");
  let snapshot;
  try { snapshot = JSON.parse(source); } catch { throw new Error("DASHBOARD_SNAPSHOT não é um JSON válido."); }
  if (snapshot.month !== month && !monthlySnapshot && Object.hasOwn(appointmentHistory, month)) {
    return historicalDashboard(month);
  }
  if (snapshot.month !== month) throw new Error(`O snapshot disponível é para ${snapshot.month}.`);
  return { ...snapshot, mode: "snapshot", generatedAt: snapshot.snapshotAt || new Date().toISOString() };
}

function historicalDashboard(month) {
  const rows = appointmentHistory[month].map(([family, location, appointments, attendances]) => ({
    family, location, appointments, attendances, active: null, campaignNames: [],
    spend: null, leads: null, cpl: null, linkClicks: null, cpc: null, ctr: null,
    cpm: null, leadRate: null, sales: null, revenue: null, roas: null
  }));
  const { appointments, attendances } = totals(rows);
  return {
    month, mode: "historical", rows,
    totals: { appointments, attendances, spend: null, leads: null, sales: null, revenue: null }
  };
}

function demoDashboard(month) {
  const rows = [
    { family: "MEDICOS", location: "CURITIBA", active: true, spend: 2400, leads: 142, appointments: 19, attendances: 10, sales: 3, revenue: 8400, campaignNames: ["MÉDICOS CURITIBA · DEMO"], accounts: ["CA01"], impressions: 58500, reach: 28600, linkClicks: 510 },
    { family: "MEDICOS", location: "VITORIA", active: true, spend: 1980, leads: 107, appointments: 14, attendances: 7, sales: 2, revenue: 5600, campaignNames: ["MÉDICOS VITÓRIA · DEMO"], accounts: ["CA01"], impressions: 46100, reach: 21500, linkClicks: 420 },
    { family: "SAUDE", location: "SALVADOR", active: true, spend: 3150, leads: 226, appointments: 31, attendances: 16, sales: 5, revenue: 13750, campaignNames: ["SAÚDE SALVADOR · DEMO"], accounts: ["CA01"], impressions: 98000, reach: 59200, linkClicks: 980 },
    { family: "MEDICOS", location: "CAPITAIS", active: true, spend: 1750, leads: 86, appointments: 12, attendances: 6, sales: 2, revenue: 4900, campaignNames: ["MÉDICOS CAPITAIS · DEMO"], accounts: ["CA02"], impressions: 40700, reach: 24400, linkClicks: 365 },
    { family: "SAUDE", location: "VILA VELHA", active: true, spend: 860, leads: 63, appointments: 9, attendances: 4, sales: 1, revenue: 2450, campaignNames: ["SAÚDE VILA VELHA · DEMO"], accounts: ["CA01"], impressions: 25400, reach: 14100, linkClicks: 210 }
  ].map((row) => ({
    ...row, key: `${row.family}|${row.location}`, cpl: row.spend / row.leads, cpc: row.spend / row.linkClicks,
    ctr: (row.linkClicks / row.impressions) * 100, cpm: (row.spend / row.impressions) * 1000, leadRate: (row.leads / row.linkClicks) * 100,
    cpa: row.spend / row.appointments, leadToAttendanceRate: (row.attendances / row.leads) * 100, roas: row.revenue ? row.revenue / row.spend : 0
  }));
  return { month, mode: "demo", generatedAt: new Date().toISOString(), totals: totals(rows), rows,
    sources: { metaAccounts: ["CA01", "CA02"], salesSheet: "Demonstração", appointmentSheet: "Demonstração" } };
}

// Only aggregate counters are returned here. Source rows never leave this function.
export function publicAppointmentDetails(dashboard, datedGroups, asPair, apply) {
  const visibleCampaigns = new Map(dashboard.rows.map(row=>[row.key,row]));
  const details = new Map(dashboard.dailyDetails.map(row=>[`${row.date}|${row.key}`,row]));
  for (const [id,metrics] of datedGroups) {
    if (!id.startsWith("detail:")) continue;
    const slug = id.slice(7);
    if (details.has(slug) || !asPair(metrics).some(Boolean)) continue;
    const date = slug.slice(0,10), key = slug.slice(11);
    const campaign = visibleCampaigns.get(key);
    if (!campaign) continue;
    // Keep independently sourced appointments on dates without a Meta delivery row.
    details.set(slug,{
      date,key,family:campaign.family,location:campaign.location,campaignNames:campaign.campaignNames,accounts:campaign.accounts,
      spend:0,leads:0,impressions:0,linkClicks:0,reach:0,cpl:null,cpc:null,ctr:null,cpm:null,leadRate:null
    });
  }
  return [...details.entries()].map(([slug,row])=>apply(row,"detail:"+slug));
}

async function publicAppointmentDashboard(month, range) {
  const configured = process.env.DASHBOARD_SHEETS_PUBLIC === "1" &&
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON && appointmentSheetId(month);
  const [dashboard, source] = await Promise.all([
    metaLiveDashboard(month, range),
    configured ? appointmentRows(month).then((data) => ({ data, available: true }),
      () => ({ data: [], available: false })) : Promise.resolve({ data: [], available: false })
  ]);
  if (!source.available) return {
    ...dashboard, mode: "public-meta-only",
    appointmentStatus: configured ? "unavailable" : (appointmentSheetId(month) ? "pending" : "not-configured")
  };

  const { since, until } = rangeBounds(month, range);
  const aggregate = new Map();
  const asPair = (g) => g ? [g.appt.size, g.attend.size] : [0, 0];
  let totalAppointments = 0, totalAttendances = 0;
  const add = (id, lead, item) => {
    let g = aggregate.get(id);
    if (!g) aggregate.set(id, g = { appt: new Set(), attend: new Set() });
    if (item.appointment) g.appt.add(lead);
    if (item.attendance) g.attend.add(lead);
  };

  const byCampaign = new Set();
  for (const entry of source.data) {
    const date = month + "-" + entry.day.split("/")[0];
    if (date < since || date > until) continue;
    const campaign = entry.key;
    if (!campaign || !entry.leadKey) continue;
    const lead = campaign + "\u0000" + entry.leadKey;
    byCampaign.add(campaign);
    add("group:" + campaign, lead, entry);
    add("day:" + date, lead, entry);
    add("detail:" + date + "|" + campaign, lead, entry);
  }
  for (const campaign of byCampaign) {
    const [appt, attend] = asPair(aggregate.get("group:" + campaign));
    totalAppointments += appt;
    totalAttendances += attend;
  }
  const apply = (row, id) => {
    const [appointments, attendances] = asPair(aggregate.get(id));
    return { ...row, appointments, attendances, sales: null, revenue: null, roas: null,
      cpa: appointments ? row.spend / appointments : null,
      leadToAttendanceRate: row.leads ? (attendances / row.leads) * 100 : null };
  };
  const dayByDate = new Map(dashboard.daily.map((row) => [row.date, row]));
  for (const id of aggregate.keys()) {
    if (!id.startsWith("day:")) continue;
    const date = id.slice(4);
    if (!dayByDate.has(date)) dayByDate.set(date, {
      date, spend: 0, leads: 0, linkClicks: 0, impressions: 0, reach: 0,
      cpl: null, cpc: null, ctr: null, cpm: null, leadRate: null
    });
  }
  return {
    ...dashboard, mode: "public-live-totals", appointmentStatus: "live",
    totals: { ...dashboard.totals, appointments: totalAppointments, attendances: totalAttendances },
    rows: dashboard.rows.map((row) => apply(row, "group:" + row.key)),
    daily: [...dayByDate.values()].sort((a, b) => a.date.localeCompare(b.date)).map((row) => apply(row, "day:" + row.date)),
    dailyDetails: publicAppointmentDetails(dashboard, aggregate, asPair, apply),
    sources: { ...dashboard.sources, salesSheet: null, appointmentSheet: "Totais consolidados" }
  };
}

// Catalog audited against the locality names in the dashboard’s 2026 campaigns.
// Unknown/mixed/national labels are not treated as campaign locality attribution.
const trafficLocalities = new Set("APARECIDA GOIANIA|APUCARANA|ARACAJU|ARAPONGAS|ATIBAIA|BAHIA SITE|BALNEARIO CAMBORIU|BELO HORIZONTE|BOTUCATU|BRAGANCA PAULISTA|BRASILIA|CACHOEIRO ITAPEMIRIM|CAMPINAS R|CAMPINAS|CAMPO GRANDE|CAMPOS DOS GOYTACAZES|CASCAVEL|CAXIAS SUL TESTE2|CAXIAS SUL|CUIABA|CURITIBA|DISTRITO FEDERAL SITE|FEIRA SANTANA|FLORIANOPOLIS|FLORIDA|FORTALEZA|FOZ IGUACU WHATSSAPP|FRANCA|GOIANIA|GOIAS|GOVERNADOR VALADARES|GUARULHOS|JABOTICABAL|JOAO PESSOA|JOINVILLE|JUIZ FORA|LONDRINA REGIAO|LONDRINA|MACEIO|MANAUS|MARINGA|MONTES CLAROS|NATAL|PORTO ALEGRE|PRAIA GRANDE SP|RECIFE|RIBEIRAO PRETO R|RIBEIRAO PRETO REGIAO|RIBEIRAO PRETO|RIO JANEIRO|RONDONIA|SALVADOR SITE|SALVADOR|SANTA CATARINA SITE|SANTOS|SAO LUIS|SAO PAULO|SERTAOZINHO|SOROCABA R|SOROCABA|TERESINA|UBERLANDIA REGIAO|VALE ITAJAI|VILA VELHA|VITORIA".split("|"));
const knownTrafficKeys = new Set("SAUDE|APARECIDA GOIANIA;MEDICOS|APUCARANA;MEDICOS|ARACAJU;MEDICOS|ARAPONGAS;MEDICOS|ATIBAIA;MEDICOS|BAHIA SITE;MEDICOS|BALNEARIO CAMBORIU;MEDICOS|BELO HORIZONTE;SAUDE|BELO HORIZONTE;MEDICOS|BOTUCATU;MEDICOS|BRAGANCA PAULISTA;SAUDE|BRASILIA;MEDICOS|BRASILIA;MEDICOS|CACHOEIRO ITAPEMIRIM;MEDICOS|CAMPINAS R;MEDICOS|CAMPINAS;SAUDE|CAMPO GRANDE;SAUDE|CAMPOS DOS GOYTACAZES;MEDICOS|CASCAVEL;SAUDE|CAXIAS SUL TESTE2;SAUDE|CAXIAS SUL;MEDICOS|CUIABA;MEDICOS|CURITIBA;SAUDE|CURITIBA;MEDICOS|DISTRITO FEDERAL SITE;MEDICOS|FEIRA SANTANA;MEDICOS|FLORIANOPOLIS;MEDICOS|FLORIDA;MEDICOS|FORTALEZA;MEDICOS|FOZ IGUACU WHATSSAPP;MEDICOS|FRANCA;MEDICOS|GOIANIA;MEDICOS|GOIAS;MEDICOS|GOVERNADOR VALADARES;SAUDE|GUARULHOS;MEDICOS|JABOTICABAL;MEDICOS|JOAO PESSOA;MEDICOS|JOINVILLE;SAUDE|JOINVILLE;MEDICOS|JUIZ FORA;MEDICOS|LONDRINA REGIAO;MEDICOS|LONDRINA;MEDICOS|MACEIO;MEDICOS|MANAUS;MEDICOS|MARINGA;SAUDE|MONTES CLAROS;MEDICOS|NATAL;SAUDE|PORTO ALEGRE;SAUDE|PRAIA GRANDE SP;MEDICOS|RECIFE;SAUDE|RECIFE;MEDICOS|RIBEIRAO PRETO R;MEDICOS|RIBEIRAO PRETO REGIAO;SAUDE|RIBEIRAO PRETO;MEDICOS|RIBEIRAO PRETO;SAUDE|RIO JANEIRO;MEDICOS|RIO JANEIRO;MEDICOS|RONDONIA;MEDICOS|SALVADOR SITE;SAUDE|SALVADOR;MEDICOS|SALVADOR;MEDICOS|SANTA CATARINA SITE;MEDICOS|SANTOS;MEDICOS|SAO LUIS;SAUDE|SAO PAULO;MEDICOS|SAO PAULO;MEDICOS|SERTAOZINHO;MEDICOS|SOROCABA R;MEDICOS|SOROCABA;MEDICOS|TERESINA;MEDICOS|UBERLANDIA REGIAO;MEDICOS|VALE ITAJAI;SAUDE|VALE ITAJAI;SAUDE|VILA VELHA;MEDICOS|VITORIA;SAUDE|VITORIA".split(";"));
const isLocalTrafficCampaign = (row) => Boolean(row.campaignNames?.length && trafficLocalities.has(row.location));

function publicSalesByDay(dashboard, sales, localKeys, salesTrafficKeys) {
  const campaignByKey = new Map(dashboard.rows.map(row => [row.key,row]));
  const daily = new Map(dashboard.daily.map(row => [row.date, {...row, revenue:0, trafficRevenue:0, trafficSpend:0}]));
  const ensure = (date) => {
    if (!daily.has(date)) daily.set(date, {
      date, spend:0, leads:0, impressions:0, linkClicks:0, reach:0,
      cpl:null, cpc:null, ctr:null, cpm:null, leadRate:null, appointments:null, attendances:null, sales:null,
      revenue:0, trafficRevenue:0, trafficSpend:0, roas:null
    });
    return daily.get(date);
  };
  const details = new Map(dashboard.dailyDetails.map(row => {
    const local = localKeys.has(row.key);
    if (local) ensure(row.date).trafficSpend += row.spend || 0;
    return [`${row.date}|${row.key}`, {...row, isLocalTraffic:local, revenue:0, trafficRevenue:local ? 0 : null}];
  }));
  const dailyCents = new Map(), localCents = new Map(), detailCents = new Map();
  for (const sale of sales) {
    ensure(sale.date);
    const cents = Math.round(sale.value * 100);
    dailyCents.set(sale.date, (dailyCents.get(sale.date) || 0) + cents);
    const local = localKeys.has(sale.key);
    if (salesTrafficKeys.has(sale.key)) localCents.set(sale.date, (localCents.get(sale.date) || 0) + cents);
    const campaign = campaignByKey.get(sale.key);
    if (!campaign) continue;
    const id = `${sale.date}|${sale.key}`;
    if (!details.has(id)) details.set(id, {
      date:sale.date, key:campaign.key, family:campaign.family, location:campaign.location,
      campaignNames:campaign.campaignNames, accounts:campaign.accounts,
      spend:0, leads:0, impressions:0, linkClicks:0, reach:0, appointments:null, attendances:null,
      sales:null, isLocalTraffic:local, revenue:0, trafficRevenue:local ? 0 : null
    });
    detailCents.set(id, (detailCents.get(id) || 0) + cents);
  }
  for (const day of daily.values()) {
    day.revenue = (dailyCents.get(day.date) || 0) / 100;
    day.trafficRevenue = (localCents.get(day.date) || 0) / 100;
    day.roas = day.trafficSpend > 0 ? day.trafficRevenue / day.trafficSpend : null;
  }
  const dailyDetails = [...details.entries()].map(([id,row]) => {
    const revenue = (detailCents.get(id) || 0) / 100;
    return {...row, sales:null, revenue, trafficRevenue:row.isLocalTraffic ? revenue : null,
      roas:row.isLocalTraffic && row.spend > 0 ? revenue / row.spend : null};
  });
  return {daily:[...daily.values()].sort((a,b) => a.date.localeCompare(b.date)), dailyDetails};
}

function mergePublicSales(dashboard, sales) {
  if (!sales.length) return {...dashboard, salesStatus: "no-data"};
  const localKeys = new Set(dashboard.rows.filter(isLocalTrafficCampaign).map(row => row.key));
  const salesTrafficKeys = new Set([...knownTrafficKeys, ...localKeys]);
  const byKey = new Map();
  let totalCents = 0, trafficCents = 0;
  for (const sale of sales) {
    const cents = Math.round(sale.value * 100);
    totalCents += cents;
    if (salesTrafficKeys.has(sale.key)) trafficCents += cents;
    byKey.set(sale.key, (byKey.get(sale.key) || 0) + cents);
  }
  let trafficSpend = 0;
  const rows = dashboard.rows.map(row => {
    const revenue = (byKey.get(row.key) || 0) / 100;
    const isLocalTraffic = localKeys.has(row.key);
    if (isLocalTraffic) trafficSpend += row.spend || 0;
    return {...row, isLocalTraffic, revenue, trafficRevenue:isLocalTraffic ? revenue : null,
      roas:isLocalTraffic && row.spend > 0 ? revenue / row.spend : null};
  });
  const trafficRevenue = trafficCents / 100;
  return {
    ...dashboard, ...publicSalesByDay(dashboard, sales, localKeys, salesTrafficKeys), salesStatus:"live", rows,
    totals:{...dashboard.totals, revenue:totalCents / 100, trafficRevenue, trafficSpend,
      roasRevenue:trafficRevenue, roas:trafficSpend > 0 ? trafficRevenue / trafficSpend : null},
    sources:{...dashboard.sources, salesSheet:"Faturamento consolidado"}
  };
}

async function publicDashboardWithSales(month, range) {
  if (process.env.DASHBOARD_SALES_PUBLIC !== "1" || !process.env.PUBLIC_SALES_SHEET_ID)
    return publicAppointmentDashboard(month, range);
  const {since, until} = rangeBounds(month, range);
  const [dashboard, sales] = await Promise.all([
    publicAppointmentDashboard(month, range),
    salesRows(month, process.env.PUBLIC_SALES_SHEET_ID).then(rows => rows.filter(row => row.date >= since && row.date <= until)).catch(() => null)
  ]);
  return sales === null ? {...dashboard, salesStatus: "unavailable"} : mergePublicSales(dashboard, sales);
}

export default async function handler(request, response) {
  if (request.method !== "GET") return response.status(405).json({ error: "Método não permitido." });
  const month = String(request.query.month || new Date().toISOString().slice(0, 7));
  const range = ["1", "3", "7", "14"].includes(String(request.query.range)) ? String(request.query.range) : "month";
  try {
    if (process.env.VERCEL_ENV === "production") {
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json(await publicDashboardWithSales(month, range));
    }
    const snapshot = snapshotDashboard(month);
    if (snapshot) return response.status(200).json(snapshot);
    if (process.env.DASHBOARD_MODE === "demo") return response.status(200).json(demoDashboard(month));
    const isProtectedPreview = process.env.VERCEL_ENV === "preview" && process.env.DASHBOARD_SHEETS_PREVIEW === "1";
    const sheetsConfigured = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON && appointmentSheetId(month));
    if (isProtectedPreview && sheetsConfigured) {
      response.setHeader("Cache-Control", "private, no-store");
      return response.status(200).json(await integratedDashboard(month, range));
    }
    return response.status(200).json(await metaLiveDashboard(month, range));
  } catch (error) {
    return response.status(500).json({ error: error.message, setup: true });
  }
}
