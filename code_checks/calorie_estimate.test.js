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
async function start(t,{limit=60,fail=false,paid=false,reply_answer=answer}={}) {
 const store = create_usage_store({MM_CALORIE_FREE_DAILY:String(limit)});
 let calls=0;
 const app = create_app({store,env:{OPENAI_API_KEY:"test"},premium:async()=>paid,authorize:async(req)=>req.headers.authorization ? {uid:req.headers.authorization} : false,log:{warn:()=>undefined},fetch_impl:async()=>{calls++;return {ok:!fail,status:fail?503:200,headers:{get:()=>null},json:async()=>({status:"completed",usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:"message",role:"assistant",content:[{type:"output_text",text:JSON.stringify(reply_answer)}]}]})};}});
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

test("estimates carry carbs, fat, sugar, saturated fat and sodium, validated, capped and null when unknown", () => {
 const meal = {items:[
  {name:"bagel",quantity:1,unit:"bagel",grams_or_ml:105,calories:280,protein_g:11,carbs_g:55.04,fat_g:1.7,sugar_g:5.55,saturated_fat_g:0.3,sodium_mg:480.4,fiber_g:2.4,fruit_veg_servings:0,confidence:"medium"},
  {name:"cream cheese",quantity:2,unit:"tbsp",grams_or_ml:29,calories:100,protein_g:1.8,carbs_g:1.6,fat_g:10,sugar_g:1.1,saturated_fat_g:5.7,sodium_mg:91,fiber_g:0,fruit_veg_servings:0,confidence:"medium"},
 ]};
 const out = validate_calorie_estimate(meal);
 assert.deepEqual(out.items.map((i)=>[i.carbs_g,i.fat_g,i.sugar_g,i.saturated_fat_g,i.sodium_mg]),[[55,1.7,5.6,0.3,480.4],[1.6,10,1.1,5.7,91]]);
 assert.equal(out.total_carbs_g,56.6);assert.equal(out.total_fat_g,11.7);assert.equal(out.total_sugar_g,6.7);
 assert.equal(out.total_saturated_fat_g,6);assert.equal(out.total_sodium_mg,571.4);
 const huge = validate_calorie_estimate({items:[{...meal.items[0],carbs_g:9999,fat_g:9999,sugar_g:9999,saturated_fat_g:9999,sodium_mg:99999}]}).items[0];
 assert.deepEqual([huge.carbs_g,huge.fat_g,huge.sugar_g,huge.saturated_fat_g,huge.sodium_mg],[750,340,750,340,20000]);
 for (const bad of [NaN,-1,"12",Infinity]) for (const key of ["carbs_g","fat_g","sugar_g","saturated_fat_g","sodium_mg"]) assert.throws(()=>validate_calorie_estimate({items:[{...meal.items[0],[key]:bad}]}));
 // Unknown (missing or null) stays null; the total is null only when no item knows it.
 const partial = validate_calorie_estimate({items:[{...meal.items[0],fat_g:null},{...meal.items[1],fat_g:undefined,sugar_g:undefined}]});
 assert.deepEqual([partial.items[0].fat_g,partial.items[1].fat_g,partial.items[1].sugar_g],[null,null,null]);
 assert.equal(partial.total_fat_g,null);assert.equal(partial.total_sugar_g,5.6);
 const older = validate_calorie_estimate({items:[{name:"toast",quantity:1,unit:"slice",grams_or_ml:25,calories:70,confidence:"high"}]});
 assert.equal(older.items[0].carbs_g,null);assert.equal(older.total_sodium_mg,null);
 // Local USDA answers fill them in, and zero-calorie drinks are zero.
 const eggs = local_calorie_estimate("2 eggs");
 assert.equal(eggs.items[0].fat_g,9.5);assert.equal(eggs.items[0].sodium_mg,142);assert.equal(eggs.items[0].carbs_g,0.7);
 assert.equal(local_calorie_estimate("water").total_fat_g,0);
});
test("the AI is asked for the five new fields, the cache key moved on (now v5), and the route returns them",async(t)=>{
 const {calorie_payload} = await import("../server/calorie_estimate.js");
 const payload = calorie_payload("a sandwich","food","m");
 const schema = payload.text.format.schema.properties.items.items;
 for (const key of ["carbs_g","fat_g","sugar_g","saturated_fat_g","sodium_mg"]) { assert.ok(schema.required.includes(key)); assert.equal(schema.properties[key].type,"number"); }
 assert.match(payload.input[0].content,/sodium \(mg\)/);
 const s=await start(t);
 // An older v2 answer in the cache isn't reused: it has no carbs or fat.
 s.store.set_calorie_cache("v2:auto:20 oz gatorade",{items:[{...answer.items[0],calories:999}]});
 const reply=await s.post({text:"20 oz gatorade"});
 assert.equal(reply.status,200);assert.equal(reply.body.total_calories,130);assert.equal(s.calls(),1);
 assert.equal(reply.body.items[0].carbs_g,null);assert.equal(reply.body.total_fat_g,null);
 assert.ok(s.store.get_calorie_cache("v5:auto:20 oz gatorade"));
});


test("mixed food and drinks carry capped alcohol grams through the mocked AI route and v5 cache", async (t) => {
 const item={quantity:1,unit:"portion",grams_or_ml:100,calories:300,protein_g:20,fiber_g:1,fruit_veg_servings:0,confidence:"medium"};
 const mixed={items:[{...item,name:"Turkey sandwich",kind:"food",alcohol_g:40},{...item,name:"Beer",kind:"drink",calories:97,protein_g:0,alcohol_g:10}]};
 const s=await start(t,{reply_answer:mixed});
 const response=await s.post({text:"turkey sandwich and a beer"});
 assert.equal(response.status,200);
 assert.deepEqual(response.body.items.map((i)=>[i.kind,i.alcohol_g]),[["food",0],["drink",10]]);
 assert.equal(response.body.total_alcohol_g,10);
 assert.equal(s.calls(),1);
 assert.ok(s.store.get_calorie_cache("v5:auto:turkey sandwich and a beer"));
 const capped=validate_calorie_estimate({items:[{...item,name:"Beer",kind:"drink",calories:97,alcohol_g:9999}]}).items[0];
 assert.ok(capped.alcohol_g*7<=capped.calories);
 assert.equal(validate_calorie_estimate({items:[{...item,name:"Alcohol-free beer",kind:"drink",alcohol_g:20}]}).items[0].alcohol_g,0);
 for(const value of [-1,"10",NaN,Infinity]) assert.throws(()=>validate_calorie_estimate({items:[{...item,name:"Beer",alcohol_g:value}]}));
});
test("eggs answer from USDA in plain serving words, by size and preparation, without AI", () => {
 const one = local_calorie_estimate(normalize_calorie_text("1 serving of eggs"));
 assert.equal(one.understood_as,"1 large egg");
 assert.deepEqual([one.total_calories,one.total_protein_g,one.total_carbs_g,one.total_fat_g],[72,6.3,0.4,4.8]);
 assert.equal(local_calorie_estimate("one large egg").understood_as,"1 large egg");
 assert.equal(local_calorie_estimate("eggs").understood_as,"1 large egg");
 const two = local_calorie_estimate("2 eggs");
 assert.equal(two.understood_as,"2 large eggs");
 // Two eggs are exactly twice one: nothing scales twice.
 assert.equal(two.total_calories,143);assert.equal(two.total_protein_g,12.6);
 const fried = local_calorie_estimate("2 eggs fried in butter");
 assert.equal(fried.understood_as,"2 large eggs, fried");
 assert.ok(fried.total_fat_g > two.total_fat_g && fried.total_calories > two.total_calories);
 assert.equal(local_calorie_estimate("a hard-boiled egg").understood_as,"1 large egg, hard-boiled");
 assert.equal(local_calorie_estimate("boiled eggs").understood_as,"1 large egg, hard-boiled");
 assert.equal(local_calorie_estimate("two jumbo eggs").items[0].grams_or_ml,126);
 assert.equal(local_calorie_estimate("2 eggs and 2 slices of toast").understood_as,"2 large eggs, 2 slices white bread");
 // Recipes with more in them (scrambled with milk, omelettes) go to the AI, and unknown foods aren't guessed.
 for (const text of ["scrambled eggs","cheese omelette","egg whites","chicken caesar salad","eggs benedict"]) assert.equal(local_calorie_estimate(text),null);
 for (const key of ["sugar_g","saturated_fat_g","sodium_mg","fiber_g"]) assert.equal(typeof one[`total_${key}`],"number");
});
test("the AI is asked for natural serving units with preparation", async (t) => {
 const { calorie_payload } = await import("../server/calorie_estimate.js");
 const prompt = JSON.stringify(calorie_payload("2 eggs scrambled in butter","food","m"));
 assert.match(prompt,/large egg/);assert.match(prompt,/prepared/);
});
test("the AI's serving reads in plain words, never repeating the count", async () => {
 const { serving_words } = await import("../server/calorie_estimate.js");
 assert.equal(serving_words({quantity:1,unit:"egg",name:"eggs"}),"1 egg");
 assert.equal(serving_words({quantity:2,unit:"large egg",name:"large egg, fried in butter"}),"2 large eggs, fried in butter");
 assert.equal(serving_words({quantity:12,unit:"fl oz",name:"beer"}),"12 fl oz beer");
});
