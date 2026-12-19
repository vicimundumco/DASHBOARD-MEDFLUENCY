import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import handler from "../api/mcp.js";

test("consulta MCP por HTTP limita dados, respeita filtros e não altera campanhas",async(t)=>{
  const fetchOriginal=globalThis.fetch;
  const calls=[];
  const month = new Intl.DateTimeFormat("en-CA", {year:"numeric",month:"2-digit",timeZone:"America/Sao_Paulo"}).format(new Date());
  const common={appointments:4,attendances:2,trafficRevenue:225,trafficSpend:100,revenue:400,roas:2.25,leads:10,spend:120};
  const payload={
    mode:"public-live-totals",month,scope:"Mês de teste",appointmentStatus:"live",salesStatus:"live",
    totals:{...common,phone:"do not return"},daily:[{...common,date:month+"-01",name:"do not return"}],
    rows:[
      {...common,family:"MEDICOS",location:"SÃO PAULO",spend:100,cpl:10,active:true,isLocalTraffic:true,campaignNames:["Med SP"],email:"do not return"},
      {...common,family:"SAUDE",location:"SALVADOR",spend:10,cpl:1,active:false,isLocalTraffic:true,campaignNames:["Salvador"]},
      {...common,family:"MEDICOS",location:"SÃO PAULO",spend:80,cpl:8,active:false,isLocalTraffic:true,campaignNames:["Inativa"]}
    ],
    dailyDetails:[{name:"do not return"}]
  };
  globalThis.fetch=async(input,opts)=>{
    const url=new URL(typeof input==="string"||input instanceof URL?input:input.url);
    if(url.hostname==="dashboard-med-fluency.vercel.app"){
      calls.push(url.href);
      return Response.json({...payload,month:url.searchParams.get("month")});
    }
    return fetchOriginal(input,opts);
  };
  t.after(()=>{globalThis.fetch=fetchOriginal;});
  const local=createServer(handler);
  await new Promise(resolve=>local.listen(0,"127.0.0.1",resolve));
  t.after(()=>{local.close();local.closeAllConnections();});
  const url=new URL("http://127.0.0.1:"+local.address().port+"/mcp");
  const client=new Client({name:"test",version:"1.0.0"});
  await client.connect(new StreamableHTTPClientTransport(url));
  t.after(()=>client.close());
  const list=await client.listTools();
  assert.deepEqual(list.tools.map(x=>x.name).sort(),["listar_campanhas","resumo_mensal","serie_diaria"]);
  assert.ok(list.tools.every(x=>x.annotations.readOnlyHint&&x.annotations.destructiveHint===false));
  const summary=await client.callTool({name:"resumo_mensal",arguments:{mes:month}});
  assert.equal(summary.structuredContent.totais.faturamento_geral,400);
  assert.equal(summary.structuredContent.totais.faturamento_do_trafego,225);
  assert.equal(summary.structuredContent.totais.roas_do_trafego_com_imposto,2);
  const rows=await client.callTool({name:"listar_campanhas",arguments:{mes:month,publico:"medicos",localidade:"sao paulo",somente_ativas:true,ordenar_por:"cpl",ordem:"asc",limite:4}});
  assert.equal(rows.structuredContent.quantidade_encontrada,1);
  assert.deepEqual(rows.structuredContent.campanhas[0].campanhas_meta,["Med SP"]);
  const days=await client.callTool({name:"serie_diaria",arguments:{mes:month,data_inicial:month+"-01",data_final:month+"-01"}});
  assert.deepEqual(days.structuredContent.dias.map(d=>d.data),[month+"-01"]);
  const invalid=await client.callTool({name:"serie_diaria",arguments:{mes:month,data_inicial:"2000-01-01"}});
  assert.equal(invalid.isError,true);
  assert.equal(calls.length,1);
  assert.ok(!JSON.stringify([summary,days,rows]).includes("do not return"));
  const rejected=await fetchOriginal(url,{method:"POST",headers:{origin:"https://example.net"}});
  assert.equal(rejected.status,403);
  const get=await fetchOriginal(url);
  assert.equal(get.status,405);
});
