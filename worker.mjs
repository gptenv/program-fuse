import { Hono } from 'hono';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { bazaarResourceServerExtension, declareDiscoveryExtension } from '@x402/extensions/bazaar';
import { paymentMiddleware, x402ResourceServer } from '@x402/hono';

const route = '/v1/fuse';
const price = '0.04';
const network = 'eip155:8453';
const usdc = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const name = 'Program Fuse';
const description = 'Finds same-day muscle-group overlap and recovery conflicts when combining two user-provided training plans.';
const example = { sessions: [
  { program: 'A', day: 'Mon', exercises: [{ name: 'Squat', muscles: ['quads', 'glutes'], sets: 4, rpe: 8 }] },
  { program: 'B', day: 'Mon', exercises: [{ name: 'Lunge', muscles: ['quads', 'glutes'], sets: 3, rpe: 8 }] },
  { program: 'B', day: 'Tue', exercises: [{ name: 'Bench', muscles: ['chest', 'triceps'], sets: 4, rpe: 7 }] },
] };

function fuse(input) {
  if (!input || !Array.isArray(input.sessions) || input.sessions.length < 2 || input.sessions.length > 42) throw new Error('sessions must contain 2–42 entries');
  const sessions = input.sessions.map((s, i) => {
    if (!s || typeof s.day !== 'string' || !s.day.trim() || !Array.isArray(s.exercises)) throw new Error(`sessions[${i}] needs a day and exercises array`);
    const exercises = s.exercises.map((e, j) => {
      if (!e || typeof e.name !== 'string' || !Array.isArray(e.muscles) || !e.muscles.length) throw new Error(`sessions[${i}].exercises[${j}] needs a name and muscle groups`);
      const sets = Number(e.sets ?? 0), rpe = Number(e.rpe ?? 0);
      if (!Number.isFinite(sets) || sets < 0 || sets > 30 || !Number.isFinite(rpe) || rpe < 0 || rpe > 10) throw new Error(`sessions[${i}].exercises[${j}] has invalid sets or RPE`);
      return { name: e.name, muscles: [...new Set(e.muscles.map(m => String(m).trim().toLowerCase()).filter(Boolean))], sets, rpe };
    });
    return { program: String(s.program ?? 'unnamed'), day: s.day.trim(), exercises };
  });
  const byDay = new Map();
  for (const s of sessions) byDay.set(s.day.toLowerCase(), [...(byDay.get(s.day.toLowerCase()) ?? []), s]);
  const conflicts = [];
  for (const [day, group] of byDay) {
    const load = new Map();
    for (const s of group) for (const e of s.exercises) for (const muscle of e.muscles) {
      const item = load.get(muscle) ?? { sets: 0, hardSets: 0, exercises: [] };
      item.sets += e.sets; item.hardSets += e.rpe >= 7 ? e.sets : 0; item.exercises.push(e.name); load.set(muscle, item);
    }
    for (const [muscle, item] of load) if (group.length > 1 && item.sets >= 6) conflicts.push({ day, muscle_group: muscle, total_sets: item.sets, hard_sets_rpe_7_plus: item.hardSets, exercises: [...new Set(item.exercises)], note: 'Same-day overlap across multiple sessions; consider moving or reducing work if this exceeds your planned volume.' });
  }
  const dayKeys = [...byDay.keys()];
  const adjacent = [];
  const weekday = ['sun','mon','tue','wed','thu','fri','sat'];
  for (let i=0;i<weekday.length;i++) {
    const a=weekday[i], b=weekday[(i+1)%7];
    if (dayKeys.includes(a) && dayKeys.includes(b)) {
      const muscles = new Set(sessions.filter(s=>s.day.toLowerCase().startsWith(a)).flatMap(s=>s.exercises.flatMap(e=>e.muscles)));
      const shared = [...new Set(sessions.filter(s=>s.day.toLowerCase().startsWith(b)).flatMap(s=>s.exercises.flatMap(e=>e.muscles)))].filter(m=>muscles.has(m));
      if(shared.length) adjacent.push({ first_day:a, next_day:b, repeated_muscle_groups:shared, note:'Back-to-back exposure; review recovery against your own training history.' });
    }
  }
  return { summary: `${sessions.length} sessions, ${conflicts.length} same-day overlap flags, ${adjacent.length} adjacent-day recovery flags.`, conflicts, adjacent_day_flags: adjacent, notes: ['Heuristic review only; not medical advice or a training prescription.', 'RPE and set thresholds are transparent rules, not individualized recovery predictions.'] };
}

const app = new Hono();
const scheme = new ExactEvmScheme();
const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: 'https://facilitator.payai.network' })).register(network, scheme).registerExtension(bazaarResourceServerExtension);
const ex = fuse(example);
app.get('/health', c => c.json({ status:'ok' }));
app.get('/example', c => c.json({ request: example, result: ex }));
app.get('/.well-known/x402', c => c.json({ x402Version:2, name, resources:[{ url:new URL(route,c.req.url).href, method:'POST', description, network, price_usdc:price, example_url:new URL('/example',c.req.url).href, probe_body:example, accepts:[{ scheme:'exact', network, payTo:c.env.PAY_TO, asset:usdc, amount:'40000' }] }] }));
app.get('/', c => c.html(`<h1>${name}</h1><p>${description}</p><p>Each analysis costs ${price} USDC on Base.</p><p><a href="/example">Free worked example</a> · <a href="/.well-known/x402">x402 terms</a></p><p>POST JSON to ${route}. No training data is stored. Heuristic output is not medical advice.</p>`));
app.post(route, async (c,next) => {
  let result;
  try { result=fuse(await c.req.json()); } catch(e) { return c.json({error:e.message},400); }
  const accepts=[{scheme:'exact',network,payTo:c.env.PAY_TO,price:`$${price}`}];
  const pay=paymentMiddleware({[`POST ${route}`]:{accepts,description,mimeType:'application/json',serviceName:name,extensions:declareDiscoveryExtension({bodyType:'json',inputSchema:{type:'object',properties:{sessions:{type:'array'}},required:['sessions']},input:example,output:{example:ex,schema:{type:'object'}}})}},server);
  const response=await pay(c, async()=>c.json(result));
  if(response) return response;
  const encoded=c.res.headers.get('payment-response');
  if(encoded) { try { const r=JSON.parse(atob(encoded)); if(r.success && r.transaction) console.info(JSON.stringify({event:'program_fuse_settlement',gross_usdc:price,tx:r.transaction})); } catch {} }
});
export default app;
