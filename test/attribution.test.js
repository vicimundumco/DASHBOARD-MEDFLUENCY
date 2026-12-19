import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignIdentity, statusMatches, publicAppointmentDetails } from "../api/dashboard.js";

test("agrupa rótulos verificados sem misturar públicos, cidades ou canais genéricos",()=>{
  const key=name=>campaignIdentity(name).key;
  for(const name of ["MEDICOS CAPITAIS", "MÉDICOS CAPITAIS - 03", "MEDICOS CAPITAL", "MEDICOS CAPITAIS - CONSOLIDADA"])
    assert.equal(key(name),"MEDICOS|CAPITAIS CONSOLIDADA");
  assert.equal(key("SAUDE CAMPO DOS GOYTACAZES"),key("SAÚDE CAMPOS DOS GOYTACAZES"));
  assert.equal(key("SAUDE CAMPOS DO GOYATACAZES"),key("SAÚDE CAMPOS DOS GOYTACAZES"));
  assert.equal(key("MÉDICOS JOINVILE"),key("MÉDICOS JOINVILLE"));
  assert.notEqual(key("SAÚDE GOIÂNIA"),key("SAÚDE APARECIDA DE GOIÂNIA"));
  assert.notEqual(key("MÉDICOS BRASÍLIA"),key("SAÚDE BRASÍLIA"));
  assert.equal(key("SITE"),"OUTROS|SITE");
});

test("reconhece chamada realizada com compra, sem marcar falta como atendimento",()=>{
  assert.equal(statusMatches("REALIZOU CHAMADA E COMPROU",["CHAMADA REALIZADA"]),true);
  assert.equal(statusMatches("CHAMADA REALIZADA, NÃO COMPROU",["CHAMADA REALIZADA"]),true);
  assert.equal(statusMatches("NÃO REALIZOU CHAMA",["CHAMADA REALIZADA"]),false);
});

test("preenche dias sem entrega somente para grupos de campanha já públicos",()=>{
  const key="MEDICOS|CAPITAIS CONSOLIDADA";
  const campaign={key,family:"MEDICOS",location:"CAPITAIS CONSOLIDADA",campaignNames:["MEDICOS CAPITAIS - CONSOLIDADA"]};
  const existing={...campaign,date:"2026-12-10",spend:10};
  const dated=new Map([
    ["detail:2026-12-10|"+key,[3,2]],
    ["detail:2026-12-11|"+key,[2,1]],
    ["detail:2026-12-11|OUTROS|SITE",[5,4]],
    ["detail:2026-12-12|"+key,[0,0]]
  ]);
  const actual=publicAppointmentDetails({rows:[campaign],dailyDetails:[existing]},dated,x=>x,
    (row,id)=>({...row,counts:dated.get(id)}));
  assert.equal(actual.length,2);
  assert.deepEqual(actual.map(x=>[x.date,x.spend,x.counts]),[["2026-12-10",10,[3,2]],["2026-12-11",0,[2,1]]]);
  assert.ok(actual.every(x=>x.key===key));
});
