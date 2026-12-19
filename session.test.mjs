import {test, after} from "node:test";
import assert from "node:assert/strict";
import {local} from "./local.mjs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";

const {handler,server} = await local(true);
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
after(()=>{db.destroy();server.close()});

async function send(workspace, role, body, expected = 200, path = "/api") {
  const r = await handler({
    rawPath: path, headers: {"x-workspace": workspace,"x-demo-role": role},
    requestContext: {http:{method: body ? "POST" : "GET"}},
    body: JSON.stringify(body),
  });
  assert.equal(r.statusCode,expected,r.body);
  return JSON.parse(r.body);
}
const open = (mode = "sample", status = 201) => send(null,null,{mode},status,"/api/workspaces");
const board = (id,role="desk") => send(id,role);
test("no implicit shared board, unknown handles and invalid modes fail", async()=>{
  await send(undefined,"desk",undefined,401);
  await send(crypto.randomUUID(),"desk",undefined,410);
  await open("other",400);
});
test("two workspaces isolate reads, capacity, writes, races and listings",async()=>{
  const [a,b] = await Promise.all([open("empty"),open("empty")]);
  assert.notEqual(a.workspace,b.workspace);
  const listing = {action:"create",qty:4,pickup:"West Gate",shelter:0,requestId:crypto.randomUUID()};
  const first = await send(a.workspace,"desk",listing,201);
  assert.equal((await board(b.workspace)).items.length,0);
  const second = await send(b.workspace,"desk",listing,201);
  assert.notEqual(first.id,second.id);
  await send(b.workspace,"dev",{action:"claim",id:first.id,workspace:a.workspace},409);
  await send(b.workspace,"desk",{action:"request",shelter:1,qty:5,revision:1});
  await Promise.all([a,b].map(d=>send(d.workspace,"desk",{action:"race"})));
  const snapshot=await board(a.workspace);
  assert.deepEqual(snapshot.targets,[40,30,50]);
  assert.deepEqual(snapshot.items,[first]);
  assert.equal(snapshot.revision,1);
});
test("sample supports real owner, reroute, acknowledgment, PIN rotation and delivery",async()=>{
  const {workspace:id}=await open();
  const start=await board(id);
  assert.deepEqual(start.items.map(x=>x.state),["Ready","Claimed","In transit","Delivered"]);
  const [ready,held,trip]=start.items;
  assert(!JSON.stringify(start).includes(id));
  const dev=await board(id,"dev");
  assert(!dev.items.some(x=>x.pin||x.handoffCode));
  await send(id,"dev",{action:"collect",id:held.id,reservation:held.reservation},409);
  await send(id,"mira",{action:"collect",id:held.id,reservation:held.reservation});
  await send(id,"dev",{action:"claim",id:ready.id});
  const moved=await send(id,"desk",{action:"reroute",id:trip.id,revision:0,shelter:0});
  assert.notEqual(moved.pin,trip.pin);
  const cmd={action:"deliver",routeId:moved.routeId,id:trip.id,pin:moved.pin};
  await send(id,"dev",cmd,409);
  await send(id,"dev",{action:"ack",id:trip.id,routeId:moved.routeId});
  await send(id,"dev",{...cmd,pin:trip.pin},409);
  await send(id,"dev",cmd);
  assert.equal((await board(id)).items.filter(x=>x.state==="Delivered").length,2);
});
test("all rows have one expiry and an expired session cannot read or write before TTL deletes it",async t=>{
  const {workspace,expiresAt}=await open();
  await send(workspace,"desk",{action:"race"});
  await send(workspace,"desk",{action:"create",pickup:"West Gate",qty:3,shelter:0},201);
  const {Items}=await db.send(new QueryCommand({TableName:"Sessions",KeyConditionExpression:"#w = :w",ExpressionAttributeNames:{"#w":"workspace"},ExpressionAttributeValues:{":w":workspace}}));
  assert.equal(Items.length,7);
  assert(Items.every(x=>x.expiresAt===expiresAt));
  t.mock.method(Date,"now",()=>expiresAt*1000);
  await send(workspace,"desk",undefined,410);
  await send(workspace,"desk",{action:"race"},410);
});

test("browser tabs share a default drive, preserve their own drive and recover after expiry", async t => {
  const {currentDrive, enterDrive, forgetDrive} = await import("./workspace.ts");
  function store() {
    const entries = new Map();
    return {getItem:k=>entries.get(k), setItem:(k,v)=>entries.set(k,v), removeItem:k=>entries.delete(k)};
  }
  const tabA=store(), tabB=store();
  globalThis.sessionStorage=tabA;
  globalThis.localStorage=store();
  const fetch = globalThis.fetch;
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    if (url !== "/api/workspaces") return fetch(url,opts);
    return Response.json(await open(JSON.parse(opts.body).mode),{status:201});
  });
  const first=await enterDrive("sample",false);
  globalThis.sessionStorage=tabB;
  assert.deepEqual(await enterDrive("sample",false),first);
  const next=await enterDrive("empty",true);
  assert.notEqual(first.workspace,next.workspace);
  globalThis.sessionStorage=tabA;
  assert.deepEqual(currentDrive(),first);
  forgetDrive(first.workspace);
  assert.deepEqual(currentDrive(),next);
  t.mock.method(Date,"now",()=>next.expiresAt*1000);
  assert.equal(currentDrive(),null);
});

test("forecast uses IST night hours, caches, and fails without invented temperatures", async t=>{
  const now=Date.UTC(2026,11,18,10,30);
  const clock=t.mock.method(Date,"now",()=>now);
  const time=Array.from({length:48},(_,i)=>(now-16*3600000)/1000+i*3600);
  const temperatures=time.map((_,i)=>i===12?-5:i===28?6:14);
  let calls=0;
  t.mock.method(globalThis,"fetch",async url=>{
    calls++;
    assert.equal(url.hostname,"api.open-meteo.com");
    return Response.json({current:{time:now/1000,temperature_2m:14},
      hourly:{time,temperature_2m:temperatures}});
  });
  const read = status => send(null,null,null,status,"/api/forecast");
  assert.equal((await read(200)).low,6);
  assert.equal((await read(200)).current,14);
  assert.equal(calls,1);
  temperatures[28]=null;
  clock.mock.mockImplementation(()=>now+16*60000);
  await read(503);
});

test("scheduled expiry is idempotent and skips collections and newer claims",async t=>{
  const start=Date.now();
  const clock=t.mock.method(Date,"now",()=>start);
  const {workspace}=await open();
  const [ready,held]= (await board(workspace)).items;
  await send(workspace,"mira",{action:"collect",id:held.id,reservation:held.reservation});
  await send(workspace,"dev",{action:"claim",id:ready.id});
  const sweep=()=>handler({task:"check-holds"});
  clock.mock.mockImplementation(()=>start+900000);
  assert.deepEqual((await board(workspace)).operations, {region:null,reopened:0});
  await sweep();
  assert.equal((await board(workspace)).operations.reopened,1);
  let [again,trip]=(await board(workspace)).items;
  assert.equal(again.state,"Ready");
  assert.equal(again.previous,"Dev");
  assert.equal(trip.state,"In transit");
  await send(workspace,"dev",{action:"claim",id:ready.id});
  await sweep();
  assert.equal((await board(workspace)).operations.reopened,0);
  const latest=(await board(workspace)).items[0];
  assert.equal(latest.state,"Claimed");
  assert(!latest.expired && !latest.previous);
});

test("jacket stock has independent requests, claims and role-filtered handover",async()=>{
  const {workspace}=await open();
  async function jacket(role,body,status=200,resource="jackets"){
    const r=await handler({rawPath:"/api",headers:{"x-workspace":workspace,"x-resource":resource,"x-demo-role":role},
      requestContext:{http:{method:body?"POST":"GET"}},body:JSON.stringify(body)});
    assert.equal(r.statusCode,status,r.body);
    return JSON.parse(r.body);
  }
  const before=await board(workspace);
  const stock=await jacket("desk");
  assert.deepEqual(stock.targets,[15,12,18]);
  assert.equal(stock.items.length,1);
  const id=stock.items[0].id;
  await jacket("dev",undefined,401,"unknown");
  await send(workspace,"dev",{action:"claim",id},409);
  const {reservation}=await jacket("dev",{action:"claim",id});
  await jacket("dev",{action:"collect",id,reservation});
  const {pin}=(await jacket("desk")).items[0];
  assert.ok(pin);
  assert.equal((await jacket("dev")).items[0].pin,undefined);
  await jacket("dev",{action:"deliver",id,pin});
  assert.equal((await jacket("desk")).items[0].state,"Delivered");
  assert.deepEqual((await board(workspace)).items,before.items);
});

test("WebSocket subscriptions are scoped to an active workspace and supply type",async t=>{
  const {localSockets}=await import("./api.mjs");
  const {workspace}=await open();
  const received=[];
  localSockets.set("observer",{send:msg=>received.push(msg)});
  t.after(()=>localSockets.delete("observer"));
  const watch=id=>handler({requestContext:{connectionId:"observer",routeKey:"$default"},
    body:JSON.stringify({"x-workspace":id,"x-resource":"jackets"})});
  assert.equal((await watch(crypto.randomUUID())).statusCode,403);
  assert.equal((await watch(workspace)).statusCode,200);
  await send(workspace,"dev",{action:"claim",id:(await board(workspace)).items[0].id});
  assert.deepEqual(received,["ready"]);
  const create=async id=>handler({rawPath:"/api",headers:{"x-workspace":id,"x-resource":"jackets","x-demo-role":"desk"},
    requestContext:{http:{method:"POST"}},body:JSON.stringify({action:"create",pickup:"West Gate",qty:3,shelter:0})});
  await create((await open()).workspace);
  assert.deepEqual(received,["ready"]);
  assert.equal((await create(workspace)).statusCode,201);
  assert.deepEqual(received,["ready","changed"]);
});
