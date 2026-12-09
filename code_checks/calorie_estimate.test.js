import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { create_app } from "../server/app.js";
import { create_usage_store } from "../server/usage_store.js";
import { local_calorie_estimate, normalize_calorie_text, validate_calorie_estimate } from "../server/calorie_estimate.js";
const answer = {items:[{name:"Gatorade Thirst Quencher",quantity:20,unit:"fl oz",grams_or_ml:591,calories:130,protein_g:0,fiber_g:0,fruit_veg_servings:0,confidence:"medium"}]};
test("normalization keeps portions; estimates validate and clamp without trusting model totals", () => {
 assert.equal(normalize_calorie_text("  20 OZ  Gatorade  "),"20 oz gatorade");
 assert.notEqual(normalize_calorie_text("20 oz Gatorade"),normalize_calorie_text("12 oz Gatorade"));
 assert.equal(validate_calorie_estimate({...answer,total_calories:999}).total_calories,130);
 assert.equal(validate_calorie_estimate({items:[...answer.items,...answer.items,...answer.items].map((x)=>({...x,calories:9999.8}))}).total_calories,6000);
 for (const bad of [NaN,-1,"130",Infinity]) assert.throws(()=>validate_calorie_estimate({items:[{...answer.items[0],calories:bad}]}));
 assert.throws(()=>validate_calorie_estimate({items:[{...answer.items[0],confidence:"sure"}]}));
});
test("zero-calorie shortcuts and basic USDA portions need no AI", () => {
 for (const text of ["water","black coffee","plain tea","diet coke","20 oz water"]) assert.equal(local_calorie_estimate(text).total_calories,0);
 assert.equal(local_calorie_estimate("coffee with milk and sugar"),null);
 assert.equal(local_calorie_estimate("2 eggs and toast").items.length,2);
 assert.equal(local_calorie_estimate("2 eggs").total_calories,143);
});
async function start(t,{limit=60,fail=false,paid=false}={}) {
 const store = create_usage_store({MM_CALORIE_FREE_DAILY:String(limit)});
 let calls=0;
 const app = create_app({store,env:{OPENAI_API_KEY:"test"},premium:async()=>paid,authorize:async(req)=>req.headers.authorization ? {uid:req.headers.authorization} : false,log:{warn:()=>undefined},fetch_impl:async()=>{calls++;return {ok:!fail,status:fail?503:200,headers:{get:()=>null},json:async()=>({status:"completed",usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:"message",role:"assistant",content:[{type:"output_text",text:JSON.stringify(answer)}]}]})};}});
 const server=createServer(app);await new Promise((resolve)=>server.listen(0,"127.0.0.1",resolve));
 t.after(()=>new Promise((resolve)=>server.close(resolve)));
 return {store,calls:()=>calls,post:async(body,auth=true)=>{const response=await fetch(`http://127.0.0.1:${server.address().port}/api/calorie-estimate`,{method:"POST",headers:{"Content-Type":"application/json",...(auth?{Authorization:"alice"}:{})},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};}};
}
test("route requires sign-in, validates input, caches across normalized requests and shortcuts zero drinks",async(t)=>{
 const s=await start(t);
 assert.equal((await s.post({text:"water"},false)).status,401);
 for (const body of [{text:""},{text:"x".repeat(501)},{text:"water",kind:"medicine"}]) assert.equal((await s.post(body)).status,400);
 assert.equal((await s.post({text:"water"})).body.total_calories,0);assert.equal(s.calls(),0);
 assert.equal((await s.post({text:"20 OZ Gatorade"})).body.total_calories,130);
 assert.equal((await s.post({text:" 20 oz  Gatorade "})).body.total_calories,130);assert.equal(s.calls(),1);
});
test("per-account daily limit counts uncached estimates, and AI failures are clear",async(t)=>{
 const s=await start(t,{limit:1});
 assert.equal((await s.post({text:"water"})).status,200);
 assert.equal((await s.post({text:"black coffee"})).status,429);
 assert.equal((await s.post({text:"water"})).status,200);
 const broken=await start(t,{fail:true}); const reply=await broken.post({text:"restaurant sandwich"});
 assert.equal(reply.status,502);assert.equal(reply.body.error,"Couldn't estimate. You can type the calories.");
});

test("default daily allowances distinguish free and Premium accounts",()=>{
 const store=create_usage_store();
 for(let i=0;i<60;i++) store.use_calorie_estimate("free",false);
 assert.throws(()=>store.use_calorie_estimate("free",false));
 for(let i=0;i<180;i++) store.use_calorie_estimate("paid",true);
 assert.throws(()=>store.use_calorie_estimate("paid",true));
});

test("estimates carry protein, fiber and fruit and veg servings per item, validated and capped", () => {
 const meal = {items:[
  {name:"grilled chicken breast",quantity:1,unit:"breast",grams_or_ml:170,calories:280,protein_g:52.44,fiber_g:0,fruit_veg_servings:0,confidence:"medium"},
  {name:"side salad",quantity:1,unit:"bowl",grams_or_ml:160,calories:40,protein_g:2,fiber_g:3.2,fruit_veg_servings:2,confidence:"medium"},
 ]};
 const out = validate_calorie_estimate(meal);
 assert.deepEqual(out.items.map((i)=>[i.protein_g,i.fiber_g,i.fruit_veg_servings]),[[52.4,0,0],[2,3.2,2]]);
 assert.equal(out.total_protein_g,54.4);assert.equal(out.total_fiber_g,3.2);assert.equal(out.total_fruit_veg_servings,2);
 const huge = validate_calorie_estimate({items:[{...meal.items[0],protein_g:9999,fiber_g:999,fruit_veg_servings:99}]}).items[0];
 assert.deepEqual([huge.protein_g,huge.fiber_g,huge.fruit_veg_servings],[300,100,20]);
 for (const bad of [NaN,-1,"12",Infinity]) for (const key of ["protein_g","fiber_g","fruit_veg_servings"]) assert.throws(()=>validate_calorie_estimate({items:[{...meal.items[0],[key]:bad}]}));
 // An answer without them (older cache or a partial reply) reads as unknown, never as zero.
 const older = validate_calorie_estimate({items:[{name:"toast",quantity:1,unit:"slice",grams_or_ml:25,calories:70,confidence:"high"}]});
 assert.equal(older.items[0].protein_g,null);assert.equal(older.total_protein_g,null);
 const local = local_calorie_estimate("2 bananas");
 assert.equal(local.items[0].fruit_veg_servings,3);assert.ok(local.total_protein_g>2);assert.ok(local.total_fiber_g>5);
 assert.equal(local_calorie_estimate("2 eggs").total_fruit_veg_servings,0);
});
test("the AI is asked for the new fields, and the route returns them from the mocked AI",async(t)=>{
 const {calorie_payload} = await import("../server/calorie_estimate.js");
 const schema = calorie_payload("a sandwich","food","m").text.format.schema.properties.items.items;
 for (const key of ["protein_g","fiber_g","fruit_veg_servings"]) { assert.ok(schema.required.includes(key)); assert.equal(schema.properties[key].type,"number"); }
 const s=await start(t);
 const reply=await s.post({text:"20 oz gatorade"});
 assert.equal(reply.status,200);assert.equal(reply.body.items[0].protein_g,0);assert.equal(reply.body.total_fruit_veg_servings,0);assert.equal(s.calls(),1);
});
