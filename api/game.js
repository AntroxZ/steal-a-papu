/* Steal a Papu - servidor de cuentas y progreso (Vercel Function, sin dependencias) */
const crypto = require('crypto');
const PSR = require('./_pase.js');   /* reglas del Pase Papu: las mismas que usa el juego */

const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const SECRET = process.env.SECRET || '';
const ADMIN_USER = process.env.ADMIN_USER || '';
const ADMIN_PASS = process.env.ADMIN_PASS || '';

/* mismos valores que el juego: nivel -> ingreso por segundo y precio */
const INC = [.25, 1.25, 3, 6, 12.5, 2.5, 10, 1375, 5500, 10000, 40000, 175, 700, 19, 75, 150000, 625000];
const PRICE = [0, 0, 0, 0, 0, 50, 200, 60000, 240000, 600000, 2400000, 6000, 24000, 500, 2000, 15000000, 100000000];
/* evento en vivo: Papu Golden Time (el admin lo inicia; los jugadores lo reciben al sincronizar) */
const EV_MS = 120000;
/* Super Papu Rainbow Time: 5 minutos, solo lo inicia el admin */
const RB_MS = 300000;
/* estado de eventos para los jugadores: Golden Time, Papus invocados por el admin y la hora del servidor */
async function evInfo(keepNx) {
  const [gt, sm, cl, rm, am0, pg0, pgnx, rb0, bs0] = (await db('MGET', 'ev:gt', 'ev:sm', 'srv:closed', 'rm', 'ev:msg', 'ev:pg', 'pg:nx', 'ev:rb', 'ev:bs')) || [];   /* una sola consulta trae todo (la Purga también) */
  const now = Date.now(), left = gt ? +gt - now : 0;
  let list = []; try { list = sm ? JSON.parse(sm) : []; } catch (e) { list = []; }
  const out = { ev: left > 0 ? left : 0, rb: rb0 && +rb0 > now ? +rb0 - now : 0, sm: list.filter(m => now - m.ts < 30000).map(m => ({ id: m.id, lvl: m.lvl, age: now - m.ts })), now, closed: !!cl, rc: rm || null, am: amView(am0, now), pg: pgView(pg0, now), bs: bs0 && +bs0 > 0 ? +bs0 : 1 };
  if (keepNx) out._nx = +pgnx || 0;
  return out;   /* rc = código de la sala activa (lo decide el servidor) */
}
/* ---- LA PAPU PURGA: 30 s con todas las bases abiertas. La inicia el admin cuando quiera o el servidor solo (raro): con 4+ jugadores en la sala se tira un dado cada 5 min (3 %), y tras cada Purga hay 10 min sin dado ---- */
const PG_SECS = 120, PG_MIN_PLAYERS = 4, PG_ROLL_MS = 300000, PG_P = 0.03, PG_COOLDOWN_MS = 600000;
function pgView(v, now) { if (!v) return null; try { const m = JSON.parse(v), age = now - m.ts; return age < m.secs * 1000 ? { id: m.id, secs: m.secs, age } : null; } catch (e) { return null; } }
/* durante un evento (Golden Time o Purga) nadie nuevo puede entrar: solo siguen los que ya estaban jugando. El admin siempre puede */
async function evBusy() { const [gt, pg, rb] = (await db('MGET', 'ev:gt', 'ev:pg', 'ev:rb')) || [], now = Date.now(); return (!!gt && +gt > now) || (!!rb && +rb > now) || !!pgView(pg, now); }
const EV_REJOIN_MS = 120000;
const EV_BLOCK = 'No puedes entrar durante un evento. Inténtalo más tarde.';
async function pgStart(now) {
  const m = { id: crypto.randomBytes(4).toString('hex'), ts: now, secs: PG_SECS };
  await Promise.all([db('SET', 'ev:pg', JSON.stringify(m), 'EX', PG_SECS + 15), db('SET', 'pg:nx', String(now + PG_SECS * 1000 + PG_COOLDOWN_MS), 'EX', 1500)]);
  return { id: m.id, secs: m.secs, age: 0 };
}
/* mensaje del admin en pantalla: vive solo mientras dura (+4 s de margen); viaja en la misma consulta de siempre, sin comandos extra */
function amView(v, now) { if (!v) return null; try { const m = JSON.parse(v), age = now - m.ts; return age < m.secs * 1000 + 4000 ? { id: m.id, text: m.text, secs: m.secs, age } : null; } catch (e) { return null; } }
async function rbLeft() { const v = await db('GET', 'ev:rb'); const left = v ? +v - Date.now() : 0; return left > 0 ? left : 0; }
async function evLeft() { const v = await db('GET', 'ev:gt'); const left = v ? +v - Date.now() : 0; return left > 0 ? left : 0; }
/* decoracion de bases: 1-10 colores de estructura (de barato a caro), 11 = efecto Papu Fuego */
const DPRICE = [0, 470000, 6800000, 410000000, 1200000000, 2900000000, 9400000000, 4600000000000, 49000000000, 120000000000, 500000000000, 80000000000000];
/* pisos de la base: se empieza con 1 (10 espacios) y se pueden comprar hasta 5; precio del piso numero n */
/* BASE 001 (guardada): Papus nuevos 17..51, mismos valores que el cliente. Solo el admin puede invocarlos en la cinta. */
[[5, 10], [5, 25], [7, 10], [7, 25], [9, 10], [9, 25], [11, 10], [11, 25], [13, 10], [13, 25]].forEach(([b, m]) => { INC.push(INC[b] * m); PRICE.push(PRICE[b] * m); });
INC.push(INC[16] * 10); PRICE.push(PRICE[16] * 10);
[[18, 1000], [26, 1700], [35, 2500], [600, 650000], [2100, 3600000], [4000, 7200000]].forEach(([i, p]) => [1, 4, 10, 25].forEach(m => { INC.push(i * m); PRICE.push(p * m); }));
/* PAPUDARK (niveles 52..63): mismos valores que el cliente */
[250e3, 1.2e6, 1.8e6, 2.6e6, 3.5e6, 8e6, 25e6, 60e6, 150e6, 210e6, 400e6, 50e9].forEach((v, i) => { INC[52 + i] = v; });
[5e6, 50e6, 100e6, 170e6, 250e6, 900e6, 18e9, 65e9, 240e9, 360e9, 720e9, 20e12].forEach((v, i) => { PRICE[52 + i] = v; });
/* DIVINO (niveles 64..75): mismos valores que el cliente */
[49e12, 78.8e12, 94.5e12, 117e12, 128e12, 154e12, 172e12, 280e12, 752e12, 1.57e15, 3.67e15, 945e15].forEach((v, i) => { INC[64 + i] = v; });
[9.97e15, 17.5e15, 22.8e15, 28e15, 31.5e15, 40.2e15, 45.5e15, 82.2e15, 262e15, 648e15, 1.75e18, 1.38e21].forEach((v, i) => { PRICE[64 + i] = v; });
const MAXLVL = INC.length - 1;
/* BASE 001 ACTIVA: ingresos y precios finales de los Papus 5..51 (mismos valores que el cliente) */
const B1_INC = [2500, 10000, 250000, 1000000, 1500000, 6000000, 80000, 320000, 12000, 48000, 120000000, 500000000, 25000, 62500, 2500000, 6250000, 15000000, 37500000, 800000, 2000000, 120000, 300000, 5000000000, 18000, 72000, 180000, 450000, 26000, 104000, 260000, 650000, 35000, 140000, 350000, 875000, 600000, 2400000, 6000000, 15000000, 2100000, 8400000, 21000000, 52500000, 4000000, 16000000, 40000000, 100000000], B1_PR = [50000, 200000, 180000000, 720000000, 2400000000, 9600000000, 9000000, 36000000, 500000, 2000000, 120000000000, 500000000000, 500000, 1250000, 1800000000, 4500000000, 24000000000, 60000000000, 90000000, 225000000, 5000000, 12500000, 2000000000000, 1000000, 4000000, 10000000, 25000000, 1700000, 6800000, 17000000, 42500000, 2500000, 10000000, 25000000, 62500000, 650000000, 2600000000, 6500000000, 16250000000, 3600000000, 14400000000, 36000000000, 90000000000, 7200000000, 28800000000, 72000000000, 180000000000];
B1_INC.forEach((v, i) => { INC[5 + i] = v; PRICE[5 + i] = B1_PR[i]; });
/* TABLA BALANCEADA v3 (ingreso y costo segun la probabilidad, sin repetidos) */
[[5,2500,50000],[6,5500,130000],[7,5900,140000],[8,13000,360000],[9,38000,1300000],[10,84000,3400000],[11,4800,110000],[12,11000,290000],[13,4000,88000],[14,8900,230000],[15,1600000,120000000],[16,71000000,11000000000],[17,42000,1500000],[18,270000,14000000],[19,100000,4200000],[20,630000,38000000],[21,650000,39000000],[22,4000000,350000000],[23,81000,3300000],[24,510000,30000000],[25,68000,2600000],[26,430000,24000000],[27,5000000000,1800000000000],[28,6500,160000],[29,14300,410000],[30,110000,4700000],[31,690000,42000000],[32,8600,220000],[33,19000,570000],[34,150000,6800000],[35,920000,60000000],[36,7800,200000],[37,17000,500000],[38,130000,5700000],[39,820000,52000000],[40,14000,400000],[41,32000,1100000],[42,240000,12000000],[43,1500000,110000000],[44,79000,3200000],[45,170000,8000000],[46,1300000,91000000],[47,8400000,850000000],[48,190000,9000000],[49,410000,23000000],[50,3200000,270000000],[51,20000000,2400000000],[52,280000000,57000000000],[53,450000000,100000000000],[54,730000000,180000000000],[55,980000000,260000000000],[56,880000000,230000000000],[57,540000000,130000000000],[58,670000000,160000000000],[59,1600000000,470000000000],[60,4300000000,1500000000000],[61,9000000000,3700000000000],[62,21000000000,10000000000000],[63,5400000000000,7900000000000000]].forEach(([i, a, b]) => { INC[i] = a; PRICE[i] = b; });
/* Rebirth: dinero, multiplicador y Papus (nivel del Papu, cantidad) que debes tener en tu base. Reiniciar todo menos lo exclusivo */
const REB = [{"n": 1, "money": 230000000, "mult": 1.5, "papus": [[41, 1]]}, {"n": 2, "money": 550000000, "mult": 2, "papus": [[17, 1]]}, {"n": 3, "money": 3000000000, "mult": 2.5, "papus": [[19, 1], [17, 1]]}, {"n": 4, "money": 11000000000, "mult": 3, "papus": [[42, 1], [19, 1]]}, {"n": 5, "money": 30000000000, "mult": 3.5, "papus": [[49, 1], [42, 1]]}, {"n": 6, "money": 86000000000, "mult": 4, "papus": [[35, 1], [49, 1]]}, {"n": 7, "money": 200000000000, "mult": 4.5, "papus": [[46, 1], [35, 1]]}, {"n": 8, "money": 550000000000, "mult": 5, "papus": [[50, 1], [46, 1]]}, {"n": 9, "money": 1900000000000, "mult": 5.5, "papus": [[47, 1], [50, 1]]}, {"n": 10, "money": 6100000000000, "mult": 6, "papus": [[51, 1], [47, 1]]}, {"n": 11, "money": 28000000000000, "mult": 7, "papus": [[16, 1], [51, 1], [47, 1]]}, {"n": 12, "money": 150000000000000, "mult": 8, "papus": [[52, 1], [16, 1], [51, 1]]}, {"n": 13, "money": 490000000000000, "mult": 9.5, "papus": [[57, 1], [52, 1], [16, 1]]}, {"n": 14, "money": 1200000000000000, "mult": 11, "papus": [[54, 1], [57, 1], [52, 1]]}, {"n": 15, "money": 2500000000000000, "mult": 13, "papus": [[55, 1], [54, 1], [57, 1]]}, {"n": 16, "money": 11000000000000000, "mult": 15, "papus": [[59, 1], [16, 1], [27, 1]]}, {"n": 17, "money": 24000000000000000, "mult": 18, "papus": [[60, 1], [59, 1], [27, 1]]}, {"n": 18, "money": 75000000000000000, "mult": 21, "papus": [[61, 1], [60, 1], [27, 2]]}, {"n": 19, "money": 180000000000000000, "mult": 25, "papus": [[62, 1], [61, 1], [27, 2]]}, {"n": 20, "money": 35000000000000000000, "mult": 30, "papus": [[63, 1], [62, 1], [61, 1]]}];
const REBM = [1].concat(REB.map(x => x.mult));
/* SALA ACTIVA: el servidor guarda el código de la sala (clave 'rm', caduca en 35 s si el anfitrión no la renueva). Así nunca hay dos salas ni una sala fantasma. */
/* la sala está 'viva' si su anfitrión la renovó hace menos de ~25 s; el admin solo puede reemplazar una sala MUERTA, nunca una sala con gente jugando */
const RM_TTL = 50, RM_STALE = 25000;
/* ---- Servidor de relevo (TURN) de Cloudflare: lo usan los jugadores que NO pueden conectarse directo (distinto WiFi/operador). Las claves van SOLO en variables de entorno de Vercel (CF_TURN_ID y CF_TURN_TOKEN); sin ellas el juego usa los relevos públicos de siempre ---- */
let _ice = null, _iceT = 0;
async function turnIce() {
  /* opción sin Cloudflare (ExpressTURN, Metered, etc.): usuario y contraseña del relevo en variables de entorno TURN_USER / TURN_PASS, y TURN_URLS con las direcciones separadas por coma */
  if (process.env.TURN_USER && process.env.TURN_PASS && process.env.TURN_URLS) return [{ urls: process.env.TURN_URLS.split(',').map(x => x.trim()).filter(Boolean), username: process.env.TURN_USER, credential: process.env.TURN_PASS }];
  const id = process.env.CF_TURN_ID, tk = process.env.CF_TURN_TOKEN;
  if (!id || !tk) return null;
  if (_ice && Date.now() - _iceT < 3 * 3600 * 1000) return _ice;   /* se reutiliza 3 h: casi nunca llama a Cloudflare */
  try {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 2500);
    const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(id) + '/credentials/generate', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }), signal: ac.signal });
    clearTimeout(to);
    const j = await r.json(), ic = j && j.iceServers;
    if (ic) { _ice = Array.isArray(ic) ? ic : [ic]; _iceT = Date.now(); return _ice; }
  } catch (e) {}
  return _ice;
}
async function rmDead() { const t = await db('PTTL', 'rm'); return !(t > RM_STALE); }
const okCode = c => typeof c === 'string' && /^[A-Za-z0-9]{3,16}$/.test(c);
/* versión del cliente: si una pestaña vieja (otra versión) sigue abierta, se le pide recargar para que nunca haya dos versiones jugando en salas distintas */
const CV = 9;
const FPRICE = [0, 0, 6800000000, 110000000000, 2400000000000, 46000000000000, 410000000000000, 3000000000000000], MAXF = 7, SLOTF = 10;
const OPRICE = { bat: 200000000, push: 450000000, bomba: 2500000000, freezer: 5800000000, dance: 120000000000000, freddy: 240000000000000, perd: 100000000000000, clon: 9000000000, mask: 16000000000, ng: 50000000000000, lh: 90000000000000 }, MAXM = 1e27, START = 50000, NSLOT = 70, NSKIN = 12, TOKEN_DAYS = 30, MAX_DT = 25000;

async function db(...cmd) {
  const r = await fetch(DB_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + DB_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
const ukey = u => 'u:' + u.toLowerCase();
const emptySlots = () => Array(NSLOT).fill(-1);
/* EXCLUSIVO: objetos que NUNCA se pierden al reiniciar progreso ni al hacer Rebirth (misma lista que el cliente) */
const EXCLUSIVO = ['dance', 'freddy', 'perd', 'sm', 'bb', 'oj', 'lp', 'tl', 'ng', 'lh'];
const SOON = [];   /* en la tienda sin precio: PRÓXIMAMENTE */
const ADMIN_TOOLS = ['bat', 'push', 'bomba', 'freezer', 'mask'];
const ADMIN_KEEP = ['mask', 'clon'];   /* no estan en la tienda: la cuenta admin siempre las tiene */
/* el admin recibe una vez todas las armas para probarlas; si hace Rebirth las pierde igual que todos */
function adminGift(r) { if (!isAdminUser(r.user)) return; const iv = Array.isArray(r.inv) ? r.inv : (r.inv = []); ADMIN_KEEP.forEach(i => { if (!iv.includes(i)) iv.push(i); }); if (r.gift === 1) return; ADMIN_TOOLS.forEach(i => { if (!iv.includes(i)) iv.push(i); }); r.gift = 1; }
const RETIRED = ['dance'];   /* ya no se vende; quien lo compró a tiempo lo conserva */
/* reinicio de progreso a cero (reiniciar cuenta o Rebirth): conserva siempre los objetos exclusivos */
function resetProgress(r) {
  const keep = (Array.isArray(r.inv) ? r.inv : []).filter(i => EXCLUSIVO.includes(i));
  r.slots = emptySlots(); r.hn = 0; r.fl = 1; r.dco = { o: [], c: 0, f: 0 }; r.inv = keep; r.held = -1; r.hpaid = 0; r.money = START; r.t = Date.now(); delete r.px;
}
/* ===== PASE PAPU Y MISIONES =====
   r.ps = avance de la temporada (XP, nivel, misiones, diarias) · r.car = autos que tienes · r.rl = el que te toco en la ruleta · r.tk = Papu Tokens.
   Nada de esto se pierde con un Rebirth. El juego avisa que paso (b.pe) y aqui se cuenta; lo que pasa en el servidor (colocar, robar, comprar, Rebirth, apuestas) se cuenta solo. No usa comandos extra: viaja en el sync de siempre */
const RAR = [0,0,0,0,0,0,3,2,3,2,3,1,3,0,3,2,4,5,6,5,6,5,6,5,6,5,6,4,1,3,5,6,1,3,5,6,1,3,5,6,2,3,5,6,2,3,5,6,2,3,5,6,7,7,7,7,7,7,7,7,7,7,7,7,8,8,8,8,8,8,8,8,8,8,8,8];   /* categoria de cada Papu: 3 dorado, 5 diamante, 6 rainbow, 7 papudark, 8 divino */
const ARMAS = ['bat', 'push', 'bomba', 'freezer', 'clon', 'mask'], NCAT = 71;
const PCH = new WeakSet();   /* cuentas cuyo avance cambio en esta peticion: la respuesta lo incluye */
function pase(r) {
  if (!r.ps || r.ps.s !== PSR.S) { r.ps = PSR.nuevo(r.money); PCH.add(r); }
  if (PSR.hoy(r.ps, Date.now()) | PSR.vence(r.ps, Date.now())) { r.ps.v++; PCH.add(r); }
  return r.ps;
}
const nCat = r => Object.keys(r.cat || {}).filter(l => +l >= 5 && +l <= MAXLVL).length;
function daCosa(r, q) {
  if (q === 'token') r.tk = (r.tk | 0) + 1;
  else if (PSR.CARS.includes(q)) { const c = r.car || (r.car = []); if (!c.includes(q)) c.push(q); }
  else if (PSR.DAN.includes(q)) { const iv = Array.isArray(r.inv) ? r.inv : (r.inv = []); if (!iv.includes(q)) iv.push(q); }
}
/* bolsas: un porcentaje de lo que cuesta tu proximo Rebirth */
const bolsa = (r, q) => Math.round(REB[Math.min(r.rb | 0, REB.length - 1)].money * PSR.BOL[q]);
/* subir de nivel solo abre los premios; se entregan cuando los reclamas (prec). La bolsa se calcula con tu Rebirth de ese momento */
function psPremios(r) { PSR.premios(r.ps, Date.now()); }
function psDa(r, q) { if (PSR.BOL[q]) { const a = bolsa(r, q); r.money = Math.min(MAXM, r.money + a); return a; } daCosa(r, q); return 0; }
const psHecha = (r, id) => { const q = PSR.POR[id]; if (q && q.pr) q.pr.forEach(x => daCosa(r, x)); };
function psEv(r, ...evs) {
  const ps = pase(r), now = Date.now(), lis = []; let ch = 0;
  for (const e of evs) ch |= PSR.aplica(ps, e, now, lis);
  if (!ch) return 0;
  lis.forEach(id => psHecha(r, id)); psPremios(r); ps.v++; PCH.add(r); return 1;
}
function psFin(r, q) { const ps = pase(r); ps.d.push(q.id); delete ps.m[q.id]; if (q.x) PSR.xp(ps, q.x); psHecha(r, q.id); psPremios(r); ps.v++; PCH.add(r); }
/* avisos que manda el juego: cada tipo tiene un minimo de segundos entre uno y otro, y los de distancia o tiempo no pueden pasar del tiempo real */
/* caja negra: el motivo cuando el juego de alguien se recarga o se cierra solo. Lo ve el admin en su panel (pestaña Fallos). Se guardan los últimos 60 */
const FALLOS = 60;
async function guardaFallos(r, L) {
  const now = Date.now(), tx = (v, n) => String(v == null ? '' : v).slice(0, n), q = L.slice(0, 3).filter(x => x && x.m).map(x => JSON.stringify({ u: tx(r.nick || r.user, 24), t: Math.min(now, Math.max(now - 3 * 864e5, +x.t || now)), m: tx(x.m, 100), d: tx(x.d, 240), s: tx(x.s, 140), n: Math.max(1, Math.min(99, x.n | 0)) }));
  if (!q.length) return;
  await db('LPUSH', 'fallos', ...q); await db('LTRIM', 'fallos', 0, FALLOS - 1);
}
const PS_MIN = { rc: 40, o1: 20, o2: 12, tz: 6, tf: 6, tt: 30, sk: 6, fn: 10, lp: 6, sp: 2, pu: 90 };
function psLote(r, b) {
  if (!Array.isArray(b.pe) || !b.pe.length) return;
  const ps = pase(r), id = String(b.pq || '').slice(0, 16), now = Date.now(), lt = ps.lt || (ps.lt = {});
  if (id && ps.q === id) { PCH.add(r); return; }   /* ya se habia contado (la respuesta no te llego) */
  const L = [];
  for (const x of b.pe.slice(0, 60)) {
    const e = PSR.limpia(x); if (!e) continue;
    if (!process.env.PS_LIBRE) {
      const dt = (now - (lt[e.k] || 0)) / 1000;
      if (PS_MIN[e.k] && dt < PS_MIN[e.k]) continue;
      if (e.k === 'km') { e.n = Math.min(e.n, Math.floor(95 * Math.min(dt, 180)) + 300); }
      else if (e.k === 'ot' || e.k === 'is') e.n = Math.min(e.n, Math.floor(Math.min(dt, 1200)) + 15);
    }
    lt[e.k] = now; L.push(e);
  }
  if (id) ps.q = id;
  if (L.length) psEv(r, ...L);
}
/* ya juntaste el doble de lo que tenias al empezar */
function psDinero(r) { const ps = pase(r); if (!ps.d.includes('l10') && r.money >= 2 * Math.max(ps.m0 || 0, START)) psEv(r, { k: 'x2' }); }
/* ¿que misiones ya no se pueden cumplir? */
function psCtx(r) {
  const iv = Array.isArray(r.inv) ? r.inv : [], o = (r.dco && r.dco.o) || [], c = r.car || [];
  return { rbMax: (r.rb | 0) >= REB.length, faltan: NCAT - nCat(r), armas: ARMAS.every(i => iv.includes(i)), todo: (r.fl || 1) >= MAXF && Object.keys(OPRICE).every(i => RETIRED.includes(i) || iv.includes(i)) && Object.keys(PSR.CPR).every(i => c.includes(i)) && DPRICE.every((p, i) => !i || o.includes(i)) };
}
/* un Papu entro a tu base: nu = es nuevo (comprado, robado, recogido o ganado), no uno que solo moviste */
function psPapu(r, lvl, slot, nu, reg) {
  const p = Math.floor(slot / SLOTF) * SLOTF, E = [{ k: 'pl', nu: nu ? 1 : 0, ra: RAR[lvl] || 0, fu: r.slots.slice(p, p + SLOTF).every(l => l >= 0) ? 1 : 0 }];
  if (reg) E.push({ k: 'cn', n: 1 });
  psEv(r, ...E);
}
/* mult de Rebirth: nivel r.rb (0..10) */
const rbMult = r => REBM[Math.max(0, Math.min(20, r.rb | 0))] || 1;

/* ---- cifrado reversible de la contraseña (el admin puede verla; la base de datos sola no la revela) ---- */
const aesKey = () => crypto.createHash('sha256').update('pw:' + SECRET).digest();
function encPass(p) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', aesKey(), iv);
  const ct = Buffer.concat([c.update(p, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map(b => b.toString('base64')).join('.');
}
function decPass(s) {
  try {
    const [iv, tag, ct] = s.split('.').map(x => Buffer.from(x, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', aesKey(), iv); d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
  } catch (e) { return '(no se pudo leer)'; }
}
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/* ---- sesiones firmadas ---- */
const b64u = b => Buffer.from(b).toString('base64url');
function signTok(o) {
  const body = b64u(JSON.stringify(o));
  return body + '.' + crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}
function readTok(t) {
  try {
    const [body, sig] = String(t).split('.');
    const ok = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
    if (!safeEq(sig, ok)) return null;
    const o = JSON.parse(Buffer.from(body, 'base64url').toString());
    return o.exp > Date.now() ? o : null;
  } catch (e) { return null; }
}

class Err extends Error { constructor(msg, code) { super(msg); this.code = code || 'err'; } }

const BET_EXP = 40 * 60 * 1000, BET_REFUND_MS = 15000, BET_CLAIM_MS = 40000, BET_NOPAY_MS = 25 * 60 * 1000;
/* ===== REPARTO DE LAS APUESTAS CON VARIOS JUGADORES =====
   - Si el primer lugar general es un jugador real: se lleva TODO lo apostado, sin tope.
   - Si el primer lugar es un bot: el jugador real mejor colocado recupera lo suyo y elige UNA de las apuestas de los demas (betpick). Lo que no elige se pierde: se lo quedan los bots.
   - Torneo con final de puros bots: nadie recupera nada (betpay a '-').
   BET_RESTO: 'bots' = lo que no se elige se pierde; 'dueno' = regresa a quien lo puso (cambiar solo esta palabra) */
const BET_RESTO = 'bots', BET_OFF_MS = 25000;
const betVal = it => it.k === 'm' ? it.a : (PRICE[it.l] || 0);
const betMejor = L => L.reduce((a, q) => !a || betVal(q) > betVal(a) ? q : a, null);   /* la mas valiosa: es la que se da si no eligio a tiempo */
const betFuera = (v, now) => !!v.off || now - (v.seen || 0) > BET_OFF_MS;
const okRid = x => /^[a-z0-9]{6,16}$/.test(String(x || ''));
/* mete un Papu en la base: su lugar de antes si esta libre, si no el primero libre. Devuelve false si la base esta llena */
function betPlace(r, lvl, pref) {
  const lim = Math.min(NSLOT, SLOTF * (r.fl || 1));
  let s = (Number.isInteger(pref) && pref >= 0 && pref < lim && r.slots[pref] < 0) ? pref : -1;
  if (s < 0) for (let i = 0; i < lim; i++) if (r.slots[i] < 0) { s = i; break; }
  if (s < 0) return false;
  r.slots[s] = lvl; touchCat(r); if (!r.cat[lvl]) r.cat[lvl] = Date.now();
  return true;
}
/* Papu ganado (o devuelto) que no cabe en la base: espera en tu cuenta (r.px) y entra solo en cuanto haya un lugar libre. Nunca se pierde */
const betGuarda = (r, lvl) => { (r.px = r.px || []).push(lvl); };
function betEntra(r) { while (r.px && r.px.length && betPlace(r, r.px[0])) r.px.shift(); if (r.px && !r.px.length) delete r.px; }
/* premios de apuestas: se sacan de la lista del ganador (pz:cuenta) y del pozo de la carrera (pf:rid) */
async function betPop(r, rid, pool) {
  const key = 'pz:' + r.aid, keep = [], mine = [];
  for (let i = 0; i < 40; i++) { const x = await db('LPOP', key); if (!x) break; let it = null; try { it = JSON.parse(x); } catch (er) {} if (it && (!rid || it.rid === rid)) { it._k = key; mine.push(it); } else if (it) keep.push(x); }
  for (const x of keep) await db('RPUSH', key, x);
  if (rid && pool) for (let i = 0; i < 8; i++) { const x = await db('LPOP', 'pf:' + rid); if (!x) break; let it = null; try { it = JSON.parse(x); } catch (er) {} if (it) { it._k = 'pf:' + rid; mine.push(it); } }
  return mine;
}
async function betUnpop(r, mine) { for (const it of mine) { const k = it._k; delete it._k; await db('RPUSH', k, JSON.stringify(it)); await db('EXPIRE', k, 3 * 86400); } }
function betTake(r, it, out) {
  out.n++;
  if (it.k === 'm') { r.money = Math.min(MAXM, r.money + it.a); out.m += it.a; }
  else { const reg = !(r.cat && r.cat[it.l]); if (betPlace(r, it.l)) { out.got.push(it.l); psPapu(r, it.l, r.slots.indexOf(it.l), 1, reg); } else { betGuarda(r, it.l); out.wait.push(it.l); } }
}
/* recupera su propia apuesta (sale de la custodia) */
function betSuya(r, e, out) { if (e.k === 'm') r.money = Math.min(MAXM, r.money + e.a); else if (!betPlace(r, e.l, e.s)) { betGuarda(r, e.l); if (out) out.wait.push(e.l); } }
/* al entrar: si cerraste el juego justo al ganar, tu premio y tu apuesta te esperan aqui */
async function betSweep(r) {
  const mine = await betPop(r, null, false), e = r.esc;
  if (e && !mine.some(it => it.rid === e.rid)) {   /* cerraste el juego y todos los demas ya se habian salido: ganaste tu */
    const k = e.rid, n = +(await db('LLEN', 'pf:' + k)) || 0; if (n > 0 && n >= (+(await db('SCARD', 'bs:' + k)) || 0) - 1) mine.push(...await betPool(k));
  }
  if (!mine.length) return null;
  const out = { m: 0, got: [], wait: [], n: 0 };
  if (e && mine.some(it => it.rid === e.rid)) { mine.push(...await betPool(e.rid)); r.esc = null; betSuya(r, e, out); }
  /* te tocaba elegir una recompensa y cerraste el juego: recibes la mas valiosa. Si ya habias elegido, lo que llego tarde no se junta */
  const C = [...new Set(mine.filter(it => it.c).map(it => it.rid).concat(e && e.c ? [e.rid] : []))], mk = [];
  for (const it of mine) if (!C.includes(it.rid)) betTake(r, it, out);
  for (const k of C) { if (await db('GET', 'bp:' + k + ':' + r.aid)) continue; const M = mine.filter(it => it.rid === k), q = (e && e.rid === k && e.cf && M.find(it => it.f === e.cf)) || betMejor(M); if (q) { betTake(r, q, out); mk.push(k); } }
  return { mine, out, mk };
}
/* gano un bot: se pierde lo que siga en custodia de quienes cerraron el juego (los que siguen conectados entregan la suya solos) */
async function betQuema(rid, no, recs, now) {
  for (const aid of ((await db('SMEMBERS', 'bs:' + rid)) || [])) { if (no.includes(aid)) continue;
    const vu = await db('GET', 'a:' + aid), v = vu ? await loadRec(vu) : null; if (!v || !v.esc || v.esc.rid !== rid || !betFuera(v, now)) continue;
    v.lp = { rid, a: v.esc.a || 0 }; v.esc = null; recs.push(v); }
}
async function betPool(rid) { const a = []; for (let i = 0; i < 8; i++) { const x = await db('LPOP', 'pf:' + rid); if (!x) break; try { const it = JSON.parse(x); it._k = 'pf:' + rid; a.push(it); } catch (er) {} } return a; }
/* nadie gano (empate o se fueron todos): lo que quedo en el pozo regresa a quien lo puso, directo a su cuenta */
async function betDevuelve(items, recs) {
  for (const it of items) { if (!it.f) continue;
    let v = recs.find(q => q.aid === it.f); if (!v) { const vu = await db('GET', 'a:' + it.f); v = vu ? await loadRec(vu) : null; if (!v) continue; recs.push(v); }
    if (it.k === 'm') v.money = Math.min(MAXM, v.money + it.a); else if (!betPlace(v, it.l)) betGuarda(v, it.l); }
}
async function saveSweep(r) {
  const w = await betSweep(r); try { await saveRec(r); } catch (er) { if (w) await betUnpop(r, w.mine); throw er; }
  if (w) for (const k of w.mk) await db('SET', 'bp:' + k + ':' + r.aid, '1', 'EX', 3 * 86400);
  return w ? { pz: w.out } : {};
}
/* ---- ingresos: el servidor calcula el dinero, el cliente no puede inventarlo ---- */
function accrue(r, now) {
  const dms = Math.min(Math.max(now - (r.t || now), 0), MAX_DT), dt = dms / 1000;
  if (r.esc && now - r.esc.ts > BET_EXP) { const e = r.esc; r.esc = null; if (e.k === 'm') r.money += e.a; else if (!betPlace(r, e.l, e.s)) betGuarda(r, e.l); }   /* nadie gano ni la reclamo (se cayo toda la sala): se devuelve. Si te sales tu, se la lleva el ganador */
  if (r.px) betEntra(r);
  r.pt = (r.pt || 0) + dms;   /* tiempo jugado (ms), para la tabla de clasificación */
  let inc = 0; r.slots.forEach(l => { if (l >= 0) inc += INC[l] || 0; });
  r.money = Math.min(MAXM, r.money + inc * rbMult(r) * dt); r.t = now; r.seen = now; r.off = 0;
}
const psVista = ps => { const o = Object.assign({}, ps); delete o.lt; return o; };
const view = r => Object.assign({ car: r.car || [], rl: r.rl || '', tk: isAdminUser(r.user) ? -1 : r.tk | 0 }, PCH.has(r) && r.ps ? { ps: psVista(r.ps) } : null, { esc: r.esc ? { rid: r.esc.rid, k: r.esc.k, a: r.esc.a || 0, l: r.esc.l == null ? -1 : r.esc.l } : null, rb: r.rb | 0, sk: r.sk | 0, nick: r.nick, skin: r.skin, money: Math.round(r.money * 100) / 100, slots: r.slots, aid: r.aid, held: r.held == null ? -1 : r.held, cat: r.cat || {}, deco: decoView(r), inv: Array.isArray(r.inv) ? r.inv : [], vol: r.vol || null, dw: r.dw || null, px: (r.px || []).length, cmd: (r.cmd && Date.now() - r.cmd.ts < 90000) ? { id: r.cmd.id, on: r.cmd.on, age: Date.now() - r.cmd.ts } : null });
function decoView(r) { const d = r.dco || {}; return { o: Array.isArray(d.o) ? d.o : [], c: d.c | 0, f: d.f ? 1 : 0, n: r.fl || 1 }; }
/* catálogo (bitácora): primera vez que colocaste cada Papu en tu base. Los Papus que ya tenías puestos antes del catálogo se anotan una sola vez */
function touchCat(r) {
  if (!r.cat) r.cat = {};
  if (!r.catv) { r.catv = 1; const n = Date.now(); r.slots.forEach(l => { if (l >= 5 && !r.cat[l]) r.cat[l] = n; }); }
}
/* id público de cuenta (para robar): no revela el usuario ni la contraseña */
async function ensureAid(r) {
  if (!r.aid) { r.aid = crypto.randomBytes(6).toString('base64url'); }
  await db('SET', 'a:' + r.aid, r.user);
}
/* si te sales con un Papu en la mano no se guarda: se te devuelve lo que pagaste */
function settleHeld(r) {
  if (r.held != null && r.held >= 0) { r.money += r.hpaid || 0; }
  r.held = -1; r.hpaid = 0;
}
const isAdminUser = u => !!ADMIN_USER && String(u).toLowerCase() === ADMIN_USER.toLowerCase();
/* el admin tambien juega: tiene su propio registro de jugador (la contraseña real nunca se guarda ahi) */
async function adminRec() {
  let r = await loadRec(ADMIN_USER);
  if (r) return r;
  const now = Date.now();
  r = { user: ADMIN_USER, pass: encPass(crypto.randomBytes(12).toString('base64url')), nick: cleanNick('Admin'), skin: 0, money: START, slots: emptySlots(), held: -1, hpaid: 0, t: now, seen: now, created: now, sid: crypto.randomBytes(9).toString('base64url') };
  r.aid = crypto.randomBytes(6).toString('base64url');
  await db('SET', ukey(ADMIN_USER), JSON.stringify(r), 'NX');
  await db('SADD', 'users', ADMIN_USER.toLowerCase());
  return (await loadRec(ADMIN_USER)) || r;
}
async function loadRec(user) {
  const s = await db('GET', ukey(user));
  if (!s) return null;
  const r = JSON.parse(s);
  while (r.slots.length < NSLOT) r.slots.push(-1);   /* cuentas viejas tenian 10 espacios */
  Object.defineProperty(r, '_v', { value: r.vr | 0, writable: true, enumerable: false });   /* version con la que se leyo */
  return r;
}
/* ---- GUARDADO SEGURO: cada cuenta lleva un numero de version (vr). Solo se guarda si nadie mas la cambio entre la lectura y la escritura;
   si dos peticiones del mismo jugador llegan juntas (robo + sync, cerrar la pestaña + pagar una apuesta...) la segunda se repite sola con los datos nuevos.
   Es un solo comando, igual que el SET de antes. Tambien guarda dos cuentas a la vez (robos) sin que se pueda duplicar ni perder un Papu ---- */
class Conflict extends Error {}
const CAS = `for i=1,#KEYS do local c=redis.call('GET',KEYS[i]) if not c then return -1 end local v=string.match(c,'"vr":(%d+)') or '0' if v~=ARGV[i*2] then return 0 end end for i=1,#KEYS do redis.call('SET',KEYS[i],ARGV[i*2-1]) end return 1`;
let noEval = false;
async function saveRec(...rs) {
  const keys = [], args = [];
  for (const r of rs) { const v0 = r._v | 0; r.vr = v0 + 1; keys.push(ukey(r.user)); args.push(JSON.stringify(r), String(v0)); }
  let x = null;
  if (!noEval) { try { x = await db('EVAL', CAS, String(keys.length), ...keys, ...args); } catch (e) { if (!/eval|script|unknown command|not allowed|permission|NOPERM/i.test(String(e && e.message))) throw e; noEval = true; console.error('sin EVAL:', e.message); } }
  if (noEval) { for (let i = 0; i < keys.length; i++) await db('SET', keys[i], args[i * 2]); x = 1; }
  if (+x === 0) throw new Conflict('conflicto');
  if (+x === -1) throw rs.length > 1 ? new Conflict('cuenta borrada') : new Err('Esta cuenta ya no existe.', 'auth');
  for (const r of rs) { if (r._v === undefined) Object.defineProperty(r, '_v', { value: r.vr, writable: true, enumerable: false }); else r._v = r.vr; }
  return 'OK';
}

async function userFromTok(tok) {
  const t = readTok(tok);
  if (!t || t.u === '*admin') throw new Err('Sesión no válida. Inicia sesión de nuevo.', 'auth');
  const r = await loadRec(t.u);
  if (!r) throw new Err('Esta cuenta ya no existe.', 'auth');
  if (r.sid !== t.sid) throw new Err('Tu cuenta se abrió en otro lugar.', 'auth');
  if (r.kk) { r.kk = 0; r.sid = crypto.randomBytes(9).toString('base64url'); r.kk = 0; await saveRec(r); throw new Err('Un administrador te expulsó de la partida.', 'auth'); }
  return r;
}
function adminFromTok(tok) {
  const t = readTok(tok);
  if (!t || !t.adm) throw new Err('No autorizado.', 'auth');
}

/* ---- freno contra adivinar contraseñas ---- */
async function guard(user) {
  const k = 'f:' + user.toLowerCase();
  const n = +(await db('GET', k)) || 0;
  if (n >= 8) throw new Err('Demasiados intentos. Espera unos minutos.', 'locked');
}
async function fail(user) {
  const k = 'f:' + user.toLowerCase();
  await db('INCR', k); await db('EXPIRE', k, 600);
}


/* ---- CODIGO DE VERIFICACION para cuentas nuevas: se genera aqui y solo el admin lo ve en su panel (pestaña "Correo") ---- */
const VC_TTL = 600000, VC_MAX = 40, VC_OFF = process.env.VC_DISABLE === '1';
const vcParse = v => { try { const o = JSON.parse(v); return o && o.code ? o : null; } catch (e) { return null; } };
async function vcAll() {
  const a = (await db('HGETALL', 'vc')) || [], now = Date.now(), out = [], dead = [];
  for (let i = 0; i + 1 < a.length; i += 2) { const o = vcParse(a[i + 1]); if (o && now - o.ts < VC_TTL) out.push(Object.assign({ key: a[i] }, o)); else dead.push(a[i]); }
  if (dead.length) await db('HDEL', 'vc', ...dead);
  return out;
}

const CLOSED_MSG = 'El servidor está cerrado por el administrador. Intenta más tarde.';
const isClosed = async () => !!(await db('GET', 'srv:closed'));
const checkUser = u => /^[A-Za-z0-9_]{3,16}$/.test(u);
const cleanNick = n => String(n || '').trim().replace(/\s+/g, ' ').slice(0, 14);

/* ---- TABLA DE CLASIFICACIÓN: un solo registro 'lb' con el top 5 de cada categoría (m dinero, p tiempo jugado en s, s robos).
   Se actualiza dentro del sync que ya existe (sin peticiones nuevas) y se lee una sola vez al abrir la tabla ---- */
const LBN = 5;
function lbApply(lb, r) {
  if (!r.aid) return false;   /* el admin también aparece en la tabla */
  const vals = { m: Math.floor(r.money), p: Math.floor((r.pt || 0) / 1000), s: r.sc | 0, r: r.rb | 0 };
  let structural = false, changed = false;
  for (const k of ['m', 'p', 's', 'r']) {
    const a = lb[k] || (lb[k] = []), v = vals[k], before = a.map(e => e[0]).join();
    const i = a.findIndex(e => e[0] === r.aid);
    /* el admin solo aparece en dinero; la cuenta de pruebas (usuario 1234) no aparece en ninguna tabla */
    if (String(r.user) === '1234' || (k !== 'm' && isAdminUser(r.user))) { if (i >= 0) { a.splice(i, 1); changed = true; } if (a.map(e => e[0]).join() !== before) structural = true; continue; }
    if (i >= 0) { if (v <= 0) { a.splice(i, 1); changed = true; } else if (a[i][2] !== v || a[i][1] !== r.nick) { a[i][2] = v; a[i][1] = r.nick; changed = true; } }
    else if (v > 0 && (a.length < LBN || v > a[a.length - 1][2])) { a.push([r.aid, r.nick, v]); changed = true; }
    a.sort((x, y) => y[2] - x[2]); if (a.length > LBN) a.length = LBN;
    if (a.map(e => e[0]).join() !== before) structural = true;
  }
  return changed ? (structural ? 2 : 1) : 0;   /* 2 = cambió el puesto de alguien, 1 = solo cambiaron números */
}
const lbParse = s => { try { const o = s ? JSON.parse(s) : {}; return { m: o.m || [], p: o.p || [], s: o.s || [], r: o.r || [], t: o.t || 0 }; } catch (e) { return { m: [], p: [], s: [], r: [], t: 0 }; } };

const actions = {
  async register(b) {
    if (await isClosed()) throw new Err(CLOSED_MSG, 'closed');
    if (await evBusy()) throw new Err(EV_BLOCK, 'event');
    const user = String(b.user || '').trim(), pass = String(b.pass || ''), nick = cleanNick(b.nick);
    if (!checkUser(user)) throw new Err('Usuario: de 3 a 16 letras, números o _ (sin espacios).');
    if (pass.length < 4 || pass.length > 32) throw new Err('La contraseña debe tener de 4 a 32 caracteres.');
    if (!nick) throw new Err('Escribe un nickname.');
    if (ADMIN_USER && user.toLowerCase() === ADMIN_USER.toLowerCase()) throw new Err('Ese usuario ya existe.');
    if (!VC_OFF) {   /* cuentas nuevas: hace falta el código de 6 dígitos que ve el admin */
      const code = String(b.code || '').replace(/\s/g, ''), ent = vcParse(await db('HGET', 'vc', user.toLowerCase()));
      if (!code) throw new Err('Necesitas el código de verificación.', 'vcode');
      if (!ent || Date.now() - ent.ts > VC_TTL) throw new Err('El código expiró o no existe. Pide uno nuevo.', 'vcode');
      if ((ent.att | 0) >= 5) { await db('HDEL', 'vc', user.toLowerCase()); throw new Err('Demasiados intentos. Pide un código nuevo.', 'vcode'); }
      if (!safeEq(code, ent.code)) { ent.att = (ent.att | 0) + 1; await db('HSET', 'vc', user.toLowerCase(), JSON.stringify(ent)); throw new Err('Código incorrecto.', 'vcode'); }
    }
    const sid = crypto.randomBytes(9).toString('base64url'), now = Date.now();
    const r = { user, pass: encPass(pass), nick, skin: 0, money: START, slots: emptySlots(), held: -1, hpaid: 0, t: now, seen: now, created: now, lin: now, sid };
    r.aid = crypto.randomBytes(6).toString('base64url');
    const ok = await db('SET', ukey(user), JSON.stringify(r), 'NX');
    if (!ok) throw new Err('Ese usuario ya existe.');
    await ensureAid(r);
    await db('SADD', 'users', user.toLowerCase());
    if (!VC_OFF) await db('HDEL', 'vc', user.toLowerCase());
    pase(r); PCH.add(r);
    return { tok: signTok({ u: user, sid, exp: Date.now() + TOKEN_DAYS * 864e5 }), st: view(r) };
  },
  /* paso previo al registro: pide el código de verificación (llega al panel del admin) */
  async rcode(b) {
    if (await isClosed()) throw new Err(CLOSED_MSG, 'closed');
    if (await evBusy()) throw new Err(EV_BLOCK, 'event');
    const user = String(b.user || '').trim(), pass = String(b.pass || ''), nick = cleanNick(b.nick);
    if (!checkUser(user)) throw new Err('Usuario: de 3 a 16 letras, números o _ (sin espacios).');
    if (pass.length < 4 || pass.length > 32) throw new Err('La contraseña debe tener de 4 a 32 caracteres.');
    if (!nick) throw new Err('Escribe un nickname.');
    if ((ADMIN_USER && user.toLowerCase() === ADMIN_USER.toLowerCase()) || await db('EXISTS', ukey(user))) throw new Err('Ese usuario ya existe.');
    if (VC_OFF) return { ok: true, off: true };
    const all = await vcAll(), mine = all.find(e => e.key === user.toLowerCase());
    if (mine && Date.now() - mine.ts < 15000) throw new Err('Espera unos segundos antes de pedir otro código.', 'vcode');
    if (!mine && all.length >= VC_MAX) throw new Err('Hay demasiadas solicitudes pendientes. Intenta en unos minutos.', 'vcode');
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await db('HSET', 'vc', user.toLowerCase(), JSON.stringify({ u: user, nick, code, ts: Date.now(), att: 0 }));
    await db('EXPIRE', 'vc', 900);
    return { ok: true };
  },
  /* admin: códigos pendientes (pestaña "Correo") */
  async acodes(b) {
    adminFromTok(b.tok);
    const now = Date.now();
    return { codes: (await vcAll()).sort((x, y) => y.ts - x.ts).map(e => ({ user: e.u, nick: e.nick, code: e.code, age: Math.round((now - e.ts) / 1000) })) };
  },
  async login(b) {
    const user = String(b.user || '').trim(), pass = String(b.pass || '');
    if (!user || !pass) throw new Err('Escribe tu usuario y contraseña.');
    await guard(user);
    if (ADMIN_USER && ADMIN_PASS && safeEq(user.toLowerCase(), ADMIN_USER.toLowerCase())) {
      if (!safeEq(pass, ADMIN_PASS)) { await fail(user); throw new Err('Usuario o contraseña incorrectos.'); }
      const r = await adminRec();
      r.sid = crypto.randomBytes(9).toString('base64url'); r.kk = 0; r.t = Date.now(); r.seen = r.t; r.off = 0; r.lin = r.t;
      settleHeld(r); touchCat(r); adminGift(r); pase(r); PCH.add(r); await ensureAid(r);
      await db('SADD', 'users', ADMIN_USER.toLowerCase());
      const pz = await saveSweep(r);
      return { admin: true, tok: signTok({ u: r.user, sid: r.sid, adm: 1, exp: Date.now() + 7 * 864e5 }), st: view(r), ...pz, ...(await evInfo()) };
    }
    const r = await loadRec(user);
    if (!r || !safeEq(decPass(r.pass), pass)) { await fail(user); throw new Err('Usuario o contraseña incorrectos.'); }
    if (await isClosed()) throw new Err(CLOSED_MSG, 'closed');
    if ((await evBusy()) && !(r.seen && Date.now() - r.seen < EV_REJOIN_MS)) throw new Err(EV_BLOCK, 'event');   /* quien ya estaba jugando y se cayó puede volver; las cuentas que llevaban rato fuera no
    r.sid = crypto.randomBytes(9).toString('base64url'); r.kk = 0; r.t = Date.now(); r.seen = r.t; r.off = 0; r.lin = r.t; /* sin ingresos mientras estuviste fuera */
    settleHeld(r); touchCat(r); pase(r); PCH.add(r); await ensureAid(r);
    const pz = await saveSweep(r);
    return { tok: signTok({ u: r.user, sid: r.sid, exp: Date.now() + TOKEN_DAYS * 864e5 }), st: view(r), ...pz, ...(await evInfo()) };
  },
  async resume(b) {
    const t = readTok(b.tok);
    if (t && t.adm && t.u === '*admin') throw new Err('Inicia sesión de nuevo.', 'auth');
    if (!(t && t.adm) && await isClosed()) throw new Err(CLOSED_MSG, 'closed');
    if (!(t && t.adm) && await evBusy()) { const rr = await userFromTok(b.tok).catch(() => null); if (!(rr && rr.seen && Date.now() - rr.seen < EV_REJOIN_MS)) throw new Err(EV_BLOCK, 'event'); }   /* reconexión: si estabas jugando hace menos de 2 min (se cayó la sala por lag) puedes volver */
    const r = await userFromTok(b.tok);
    r.t = Date.now(); r.seen = r.t; r.off = 0; settleHeld(r); touchCat(r); adminGift(r); pase(r); PCH.add(r); await ensureAid(r); const pz = await saveSweep(r);
    return { tok: b.tok, st: view(r), ...pz, ...(t && t.adm ? { admin: true } : {}), ...(await evInfo()) };
  },
  /* la pestaña se cerro o el navegador paso al fondo: se guarda el progreso y se marca fuera de linea al instante (una sola peticion, solo al salir) */
  async away(b) {
    if (okCode(b.hc) && readTok(b.tok) && (await db('GET', 'rm')) === b.hc) await db('DEL', 'rm');   /* el anfitrión se fue solo: la sala queda libre al instante */
    const r = await userFromTok(b.tok); accrue(r, Date.now()); psLote(r, b); r.off = 1; r.mob = b.mob ? 1 : 0; await saveRec(r); return { ok: true };
  },
  async sync(b) {
    if (b.cv !== CV && !process.env.NO_CV_CHECK) throw new Err('Hay una versión nueva del juego. Recargando…', b.vr ? 'ver' : 'auth');   /* 'ver': el juego se recarga solo sin cerrar la sesión (las pestañas de antes solo entienden 'auth') */
    const skipLb = !!b.nl;   /* el cliente pide el ranking solo 1 de cada 3 veces: menos comandos */
    const [r, info, lbs] = await Promise.all([userFromTok(b.tok), evInfo(!!(b.hc && (b.np | 0) >= PG_MIN_PLAYERS)), skipLb ? null : db('GET', 'lb')]);   /* en paralelo: menos tiempo de funcion */
    accrue(r, Date.now());
    pase(r); psLote(r, b); psDinero(r); if (b.pv !== undefined && b.pv !== r.ps.v) PCH.add(r);   /* avance del pase: viaja aqui mismo */
    const lb = skipLb ? null : lbParse(lbs), ch = skipLb ? 0 : lbApply(lb, r), nowT = Date.now();
    const tk = readTok(b.tok), hc = okCode(b.hc) ? b.hc : null;
    if (hc && (!info.rc || info.rc === hc || (tk && tk.adm && await rmDead()))) { info.rc = hc; await db('SET', 'rm', hc, 'EX', RM_TTL); }   /* el admin siempre manda: su sala reemplaza a cualquier otra */
    /* disparo automático de la Purga: solo lo evalúa el anfitrión (sabe cuántos hay en la sala). Sin comandos extra salvo cada 5 min */
    if (hc && info.rc === hc && (b.np | 0) >= PG_MIN_PLAYERS && !info.pg) {
      if (!info._nx) await db('SET', 'pg:nx', String(nowT + PG_ROLL_MS), 'EX', 700);   /* el grupo tiene que sostenerse 5 min antes del primer dado */
      else if (nowT >= info._nx) { await db('SET', 'pg:nx', String(nowT + PG_ROLL_MS), 'EX', 700); if (Math.random() < PG_P) info.pg = await pgStart(nowT); }
    }
    delete info._nx;
    const jobs = [saveRec(r)];
    if (Array.isArray(b.cx) && b.cx.length) jobs.push(guardaFallos(r, b.cx).catch(() => {}));   /* solo cuando el juego de alguien se cerró o se recargó solo */   /* el progreso se guarda siempre, incluso si el servidor esta cerrado */
    if (!skipLb && (ch === 2 || (ch === 1 && nowT - lb.t > 25000))) { lb.t = nowT; jobs.push(db('SET', 'lb', JSON.stringify(lb))); }
    await Promise.all(jobs);
    const t = readTok(b.tok);
    if (info.closed && !(t && t.adm)) throw new Err('El servidor se cerró. Tu progreso se guardó.', 'closed');
    return { st: view(r), ...info };
  },
  /* comprar un Papu de la cinta: se cobra al agarrarlo (si lo pierdes, lo pierdes) */
  async buy(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const lvl = b.lvl;
    if (!Number.isInteger(lvl) || lvl < 5 || lvl > MAXLVL) throw new Err('Jugada no válida.', 'bad');
    if (r.held >= 0) { await saveRec(r); throw Object.assign(new Err('Ya llevas un Papu.', 'bad'), { st: view(r) }); }
    if (r.money < PRICE[lvl]) { await saveRec(r); throw Object.assign(new Err('No te alcanza el dinero.', 'bad'), { st: view(r) }); }
    r.money -= PRICE[lvl]; r.held = lvl; r.hpaid = PRICE[lvl]; r.hn = 1; psEv(r, { k: 'by', ra: RAR[lvl] || 0 });
    await saveRec(r); return { st: view(r) };
  },
  /* colocar en tu base el Papu que llevas (comprado, recogido del suelo o robado) */
  async place(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const slot = b.slot, lvl = r.held;
    if (!Number.isInteger(slot) || slot < 0 || slot >= NSLOT || slot >= SLOTF * (r.fl || 1)) throw new Err('Jugada no válida.', 'bad');
    if (lvl == null || lvl < 0) { await saveRec(r); throw Object.assign(new Err('No llevas ningún Papu.', 'bad'), { st: view(r) }); }
    const cur = r.slots[slot];
    if (cur >= 0 && INC[lvl] <= INC[cur]) { await saveRec(r); throw Object.assign(new Err('Ese lugar ya tiene uno igual o mejor.', 'bad'), { st: view(r) }); }
    const reg = !(r.cat && r.cat[lvl]), nu = r.hn;
    r.slots[slot] = lvl; r.held = -1; r.hpaid = 0;
    touchCat(r); if (!r.cat[lvl]) r.cat[lvl] = Date.now();
    r.hn = 0; psPapu(r, lvl, slot, nu, reg);
    await saveRec(r); return { st: view(r) };
  },
  /* el Papu cae al suelo (aturdido): se puede recoger durante unos segundos */
  async drop(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const gid = String(b.gid || '');
    if (!/^[a-z0-9]{4,12}$/.test(gid)) throw new Err('Jugada no válida.', 'bad');
    if (r.held >= 0) { await db('SET', 'g:' + gid, String(r.held) + (r.hn ? '' : 'm'), 'EX', b.p ? 86400 : b.q ? 4 : 14);   /* b.p: Papu sacado de una base y soltado por un ladrón: se queda en el suelo hasta que alguien lo agarre */ r.held = -1; r.hpaid = 0; }
    await saveRec(r); return { st: view(r) };
  },
  async pick(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const gid = String(b.gid || '');
    if (!/^[a-z0-9]{4,12}$/.test(gid) || r.held >= 0) { await saveRec(r); return { ok: false, st: view(r) }; }
    const v = await db('GETDEL', 'g:' + gid);
    if (v == null) { await saveRec(r); return { ok: false, st: view(r) }; }
    r.held = parseInt(v, 10); r.hpaid = 0; r.hn = /m$/.test(v) ? 0 : 1;   /* m = solo lo estabas moviendo: no cuenta como nuevo */
    try { await saveRec(r); } catch (e) { if (e instanceof Conflict) await db('SET', 'g:' + gid, v, 'EX', 60); throw e; }
    return { ok: true, lvl: r.held, st: view(r) };
  },
  /* robar de la base de otro jugador (el cliente exige mantener E 7 s) */
  async steal(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const aid = String(b.aid || ''), slot = b.slot;
    if (!/^[A-Za-z0-9_-]{4,16}$/.test(aid) || !Number.isInteger(slot) || slot < 0 || slot >= NSLOT) throw new Err('Jugada no válida.', 'bad');
    if (r.held >= 0) { await saveRec(r); throw Object.assign(new Err('Ya llevas un Papu.', 'bad'), { st: view(r) }); }
    const vu = await db('GET', 'a:' + aid);
    const v = vu ? await loadRec(vu) : null;
    if (!v || v.user === r.user) { await saveRec(r); return { ok: false, st: view(r) }; }
    /* celular con la pantalla apagada: su base ya no esta en la partida, no se le puede robar */
    if (v.off && v.mob && !pgView(await db('GET', 'ev:pg'), Date.now())) { await saveRec(r); throw Object.assign(new Err('Ese jugador no está disponible.', 'bad'), { st: view(r) }); }
    accrue(v, Date.now());
    const lvl = v.slots[slot];
    if (lvl == null || lvl < 0) { await saveRec(r); return { ok: false, st: view(r) }; }
    v.slots[slot] = -1;
    r.held = lvl; r.hpaid = 0; r.hn = 1; r.sc = (r.sc || 0) + 1; psEv(r, { k: 'ro' }); await saveRec(v, r);   /* un robo más para la tabla de clasificación */
    return { ok: true, lvl, st: view(r) };
  },
  /* traspaso de anfitrion: el admin pide una prueba corta y el anfitrion actual la verifica (la prueba no sirve para nada mas) */
  /* reclamar la sala: el primero en llegar la crea; los demás reciben el código ganador. El admin puede reemplazar una sala caída. */
  async claim(b) {
    const t = readTok(b.tok); if (!t) throw new Err('Sesión no válida. Inicia sesión de nuevo.', 'auth');
    if (!okCode(b.code)) throw new Err('Jugada no válida.', 'bad');
    if (t.adm && b.force && await rmDead()) { await db('SET', 'rm', b.code, 'EX', RM_TTL); return { rc: b.code, won: true }; }   /* sala muerta: el admin la reemplaza; si hay gente jugando, el admin se une a ella */
    if ((await db('SET', 'rm', b.code, 'NX', 'EX', RM_TTL)) === 'OK') return { rc: b.code, won: true };
    const cur = await db('GET', 'rm');
    /* el anfitrion anterior (yo mismo) vuelve a entrar: su sala ya no existe porque su pestaña se cerró; la retoma al instante */
    if (cur && b.prev && okCode(b.prev) && cur === b.prev) { await db('SET', 'rm', b.code, 'EX', RM_TTL); return { rc: b.code, won: true }; } return { rc: cur || b.code, won: !cur, w: cur ? Math.max(0, +(await db('PTTL', 'rm')) || 0) : 0 };   /* w = cuánto le queda a la sala registrada (ms): el cliente sabe si el anfitrión está vivo o la sala es fantasma */
  },
  /* latido del anfitrión cuando su pestaña está oculta (el sync normal no corre oculto) */
  async hb(b) {
    const t = readTok(b.tok); if (!t) throw new Err('Sesión no válida. Inicia sesión de nuevo.', 'auth');
    if (!okCode(b.hc)) throw new Err('Jugada no válida.', 'bad');
    const cur = await db('GET', 'rm');
    if (!cur || cur === b.hc || (t.adm && await rmDead())) { await db('SET', 'rm', b.hc, 'EX', RM_TTL); return { rc: b.hc }; }
    return { rc: cur };
  },
  /* tabla de clasificación: una sola lectura, sin recorrer cuentas */
  async top(b) {
    if (!readTok(b.tok)) throw new Err('Sesión no válida. Inicia sesión de nuevo.', 'auth');
    const lb = lbParse(await db('GET', 'lb'));
    return { lb: { m: lb.m, p: lb.p, s: lb.s, r: lb.r } };
  },
  /* fallos registrados (solo el admin) */
  async afallos(b) {
    adminFromTok(b.tok);
    const L = (await db('LRANGE', 'fallos', 0, FALLOS - 1)) || [];
    return { fl: L.map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean) };
  },
  async hproof(b) { adminFromTok(b.tok); return { pr: signTok({ h: 1, exp: Date.now() + 60000 }) }; },
  async hchk(b) { const t = readTok(b.pr); return { ok: !!(t && t.h === 1) }; },
  /* mover un Papu de tu base: lo levanta a la mano (se coloca con place) */
  async lift(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const slot = b.slot;
    if (!Number.isInteger(slot) || slot < 0 || slot >= NSLOT) throw new Err('Jugada no válida.', 'bad');
    if (r.held >= 0) { await saveRec(r); throw Object.assign(new Err('Ya llevas un Papu.', 'bad'), { st: view(r) }); }
    const lvl = r.slots[slot];
    if (lvl == null || lvl < 0) { await saveRec(r); return { ok: false, st: view(r) }; }
    r.slots[slot] = -1; r.held = lvl; r.hpaid = 0; r.hn = 0; await saveRec(r);
    return { ok: true, lvl, st: view(r) };
  },
  /* eliminar un Papu de tu base (sin reembolso) */
  async delslot(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const slot = b.slot;
    if (!Number.isInteger(slot) || slot < 0 || slot >= NSLOT) throw new Err('Jugada no válida.', 'bad');
    r.slots[slot] = -1; await saveRec(r);
    return { ok: true, st: view(r) };
  },
  /* decoracion: comprar un color o el Papu Fuego (se paga una sola vez) */
  async dbuy(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const id = b.id;
    if (!Number.isInteger(id) || id < 1 || id > 11) throw new Err('Jugada no válida.', 'bad');
    const d = r.dco || (r.dco = { o: [], c: 0, f: 0 });
    if (d.o.includes(id)) { await saveRec(r); throw Object.assign(new Err('Ya lo compraste.', 'bad'), { st: view(r) }); }
    if (r.money < DPRICE[id]) { await saveRec(r); throw Object.assign(new Err('No te alcanza el dinero.', 'bad'), { st: view(r) }); }
    r.money -= DPRICE[id]; d.o.push(id); psEv(r, { k: 'sh' });
    await saveRec(r); return { st: view(r) };
  },
  /* objetos (inventario): se compran una sola vez */
  async obuy(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const id = String(b.id || '');
    /* objetos PRÓXIMAMENTE (sin precio): solo el admin los puede tomar para probarlos */
    if (SOON.includes(id)) {
      if (!isAdminUser(r.user)) throw new Err('Ese objeto llega próximamente.', 'bad');
      const iv = Array.isArray(r.inv) ? r.inv : (r.inv = []);
      if (!iv.includes(id)) iv.push(id);
      await saveRec(r); return { st: view(r) };
    }
    if (!OPRICE[id]) throw new Err('Jugada no válida.', 'bad');
    if (RETIRED.includes(id)) throw new Err('Ese objeto ya no está a la venta.', 'bad');
    const inv = Array.isArray(r.inv) ? r.inv : (r.inv = []);
    if (inv.includes(id)) { await saveRec(r); throw Object.assign(new Err('Ya lo compraste.', 'bad'), { st: view(r) }); }
    if (r.money < OPRICE[id]) { await saveRec(r); throw Object.assign(new Err('No te alcanza el dinero.', 'bad'), { st: view(r) }); }
    r.money -= OPRICE[id]; inv.push(id); psEv(r, { k: 'sh', a: ARMAS.includes(id) ? 1 : 0 });
    await saveRec(r); return { st: view(r) };
  },
  /* ajustes de sonido por cuenta */
  async vol(b) {
    const r = await userFromTok(b.tok);
    const m = Number(b.m), f = Number(b.f);
    if (!(m >= 0 && m <= 1 && f >= 0 && f <= 1)) throw new Err('Valor no válido.', 'bad');
    r.vol = { m: Math.round(m * 100) / 100, f: Math.round(f * 100) / 100 };
    await saveRec(r); return { ok: true };
  },
  /* acomodo de la mochila: los 8 bailes de la primera rueda (f) y los que el jugador saco de ahi (r); las 5 armas de la barra rapida (q) y las guardadas (qo). t, qt = cuando lo cambio */
  async dws(b) {
    const r = await userFromTok(b.tok), ok = x => typeof x === 'string' && /^[a-z0-9_]{1,10}$/.test(x);
    if (!Array.isArray(b.f) && !Array.isArray(b.q)) throw new Err('Valor no válido.', 'bad');
    const tt = v => Math.max(0, Math.min(Date.now() + 60000, Math.floor(+v || 0)));
    r.dw = Object.assign({}, r.dw || {});
    if (Array.isArray(b.f)) Object.assign(r.dw, { f: b.f.slice(0, 8).map(x => ok(x) ? x : 0), r: (Array.isArray(b.r) ? b.r : []).filter(ok).slice(0, 80), t: tt(b.t) });
    if (Array.isArray(b.q)) Object.assign(r.dw, { q: b.q.slice(0, 5).map(x => ok(x) ? x : 0), qo: (Array.isArray(b.qo) ? b.qo : []).filter(ok).slice(0, 40), qt: tt(b.qt) });
    await saveRec(r); return { ok: true };
  },
  /* equipar / quitar: un solo color a la vez; el Papu Fuego se activa aparte */
  async dequip(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const id = b.id;
    if (!Number.isInteger(id) || id < 1 || id > 11) throw new Err('Jugada no válida.', 'bad');
    const d = r.dco || (r.dco = { o: [], c: 0, f: 0 });
    if (!d.o.includes(id)) { await saveRec(r); throw Object.assign(new Err('Primero cómpralo.', 'bad'), { st: view(r) }); }
    if (id === 11) d.f = d.f ? 0 : 1; else d.c = d.c === id ? 0 : id;
    await saveRec(r); return { st: view(r) };
  },
  /* comprar el siguiente piso de la base (permanente, hasta 7 pisos) */
  async fbuy(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const n = r.fl || 1;
    if (n >= MAXF) { await saveRec(r); throw Object.assign(new Err('Tu base ya tiene todos los pisos.', 'bad'), { st: view(r) }); }
    if (Number.isInteger(b.n) && b.n !== n + 1) { await saveRec(r); throw Object.assign(new Err('Compra los pisos en orden.', 'bad'), { st: view(r) }); }
    if (r.money < FPRICE[n + 1]) { await saveRec(r); throw Object.assign(new Err('No te alcanza el dinero.', 'bad'), { st: view(r) }); }
    r.money -= FPRICE[n + 1]; r.fl = n + 1; psEv(r, { k: 'sh' });
    await saveRec(r); return { st: view(r) };
  },
  /* REBIRTH: necesitas el dinero y los Papus del siguiente nivel en tu base; se reinicia todo menos lo exclusivo y subes el multiplicador */
  async rebirth(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const n = (r.rb | 0) + 1;
    if (n > REB.length) { await saveRec(r); throw Object.assign(new Err('Ya completaste todos los Rebirth.', 'bad'), { st: view(r) }); }
    if (Number.isInteger(b.n) && b.n !== n) { await saveRec(r); throw Object.assign(new Err('Haz los Rebirth en orden.', 'bad'), { st: view(r) }); }
    if (b.tk) {   /* PAPU TOKEN: te regala el siguiente Rebirth. No pide nada y no te quita nada */
      if (!isAdminUser(r.user)) { if ((r.tk | 0) < 1) { await saveRec(r); throw Object.assign(new Err('No tienes Papu Tokens.', 'bad'), { st: view(r) }); } r.tk = (r.tk | 0) - 1; }
      r.rb = n; r.rbt = Date.now(); psEv(r, { k: 'rb' });
      await saveRec(r); return { st: view(r) };
    }
    if (r.esc) { await saveRec(r); throw Object.assign(new Err('Tienes una apuesta en curso: espera a que termine para hacer Rebirth.', 'bad'), { st: view(r) }); }
    const L = REB[n - 1];
    if (r.money < L.money) { await saveRec(r); throw Object.assign(new Err('No te alcanza el dinero para el Rebirth.', 'bad'), { st: view(r) }); }
    const cnt = {}; r.slots.forEach(l => { if (l >= 0) cnt[l] = (cnt[l] || 0) + 1; });
    if (!L.papus.every(([l, q]) => (cnt[l] || 0) >= q)) { await saveRec(r); throw Object.assign(new Err('Te faltan Papus en tu base para este Rebirth.', 'bad'), { st: view(r) }); }
    settleHeld(r); resetProgress(r); r.rb = n; r.rbt = Date.now(); psEv(r, { k: 'rb' });
    await saveRec(r); return { st: view(r) };
  },
  /* ===== PASE PAPU ===== */
  /* avisos del juego que no esperan al siguiente sync (acabaste una partida, te sentaste en el bar...) */
  async pev(b) { const r = await userFromTok(b.tok); accrue(r, Date.now()); pase(r); psLote(r, b); psDinero(r); await saveRec(r); return { st: view(r) }; },
  /* la ruleta del auto: una sola vez; el resultado queda guardado en cuanto giras */
  async rulet(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now()); pase(r);
    if (!r.rl) { r.rl = PSR.RUL[crypto.randomInt(0, PSR.RUL.length)]; daCosa(r, r.rl); psEv(r, { k: 'rl' }); }
    await saveRec(r); return { rl: r.rl, st: view(r) };
  },
  /* comprar el pase pagado: conservas tu nivel y se abren los premios de los niveles que ya subiste */
  async pcom(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now()); const ps = pase(r);
    if (ps.p) { await saveRec(r); throw Object.assign(new Err('Ya tienes el Pase Papu.', 'bad'), { st: view(r) }); }
    if (!isAdminUser(r.user)) { if (r.money < PSR.PRECIO) { await saveRec(r); throw Object.assign(new Err('No te alcanza el dinero.', 'bad'), { st: view(r) }); } r.money -= PSR.PRECIO; }
    ps.p = 1; psPremios(r); ps.v++; PCH.add(r); await saveRec(r); return { ok: true, st: view(r) };
  },
  /* reclamar un premio del pase (id = 'g10.m', 'p20.mclaren'...) */
  async prec(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now()); const ps = pase(r), id = String(b.id || '').slice(0, 24), ve = (ps.xv || []).includes(id), q = PSR.reclama(ps, id, Date.now());
    if (!q) { await saveRec(r); PCH.add(r); throw Object.assign(new Err(ve ? 'Ese premio ya venció: tenías 24 horas para reclamarlo.' : 'Ese premio ya no está por reclamar.', 'bad'), { st: view(r) }); }
    const a = psDa(r, q); ps.v++; PCH.add(r); psDinero(r); await saveRec(r); return { ok: true, q, a, st: view(r) };
  },
  /* cobrar una mision: el catalogo completo, o una que ya es imposible de cumplir */
  async pcob(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now()); const ps = pase(r), q = PSR.POR[String(b.id || '')];
    if (!q || q.soon || ps.d.includes(q.id)) { await saveRec(r); throw Object.assign(new Err('Esa misión ya está cobrada.', 'bad'), { st: view(r) }); }
    if (!(q.k === 'cat' ? nCat(r) >= NCAT : PSR.imposible(q, ps.m[q.id], psCtx(r)))) { await saveRec(r); throw Object.assign(new Err('Todavía no cumples esa misión.', 'bad'), { st: view(r) }); }
    psFin(r, q); await saveRec(r); return { ok: true, st: view(r) };
  },
  /* comprar un auto */
  async cbuy(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const id = String(b.id || ''), pr = PSR.CPR[id]; if (!pr) throw new Err('Jugada no válida.', 'bad');
    if ((r.car || []).includes(id)) { await saveRec(r); throw Object.assign(new Err('Ya lo compraste.', 'bad'), { st: view(r) }); }
    if (r.money < pr) { await saveRec(r); throw Object.assign(new Err('No te alcanza el dinero.', 'bad'), { st: view(r) }); }
    r.money -= pr; daCosa(r, id); psEv(r, { k: 'sh' });
    await saveRec(r); return { st: view(r) };
  },
  /* pruebas: SOLO la cuenta admin, y solo sobre su propia cuenta */
  async padm(b) {
    adminFromTok(b.tok); const r = await userFromTok(b.tok); accrue(r, Date.now()); let ps = pase(r); const id = String(b.id || ''), q = PSR.POR[id], di = /^d(\d+)$/.exec(id);
    if (b.op === 'si') {   /* completar */
      if (q) { if (!ps.d.includes(id)) psFin(r, q); }
      else if (di && PSR.diarias(ps.dy).includes(+di[1]) && !ps.dn.includes(+di[1])) { ps.dn.push(+di[1]); delete ps.dm[di[1]]; PSR.xp(ps, PSR.DXP); psPremios(r); }
    } else if (b.op === 'no') {   /* reiniciar */
      if (q) { ps.d = ps.d.filter(x => x !== id); delete ps.m[id]; } else if (di) { ps.dn = ps.dn.filter(x => x !== +di[1]); delete ps.dm[di[1]]; }
    } else if (b.op === 'niv') { const n = PSR.nivel(ps.x); if (n < PSR.NV) ps.x = PSR.ACU[n + 1]; psPremios(r); }   /* subir un nivel */
    else if (b.op === 'cero') { const p = b.p ? 0 : ps.p; ps = r.ps = PSR.nuevo(r.money); ps.v = (b.v | 0) + 1; ps.p = p; PSR.hoy(ps, Date.now()); }   /* todo el pase desde cero */
    else if (b.op === 'rul') r.rl = '';   /* volver a girar la ruleta */
    ps.v++; PCH.add(r); await saveRec(r); return { ok: true, st: view(r) };
  },
  /* ===== APUESTAS (Papu Kart, Obby, Suika, Papu-Tazos y Night Funky) =====
     betlock: al confirmar, el servidor retira del jugador el dinero o el Papu apostado (queda en custodia).
     betpay: el PERDEDOR (su propio cliente) entrega su apuesta al ganador (que debe tener una apuesta del mismo tipo en la misma carrera). c=1: el ganador solo puede elegir UNA. to='-': gano un bot y nadie se la lleva.
     betpick: el mejor de los jugadores reales (cuando gano un bot) recupera la suya y elige una de las demas.
     betclaim: el GANADOR cobra lo que le pagaron y recupera la suya. betrefund: solo en los primeros 15 s (si se cancela antes de empezar).
     betdraw: empate. Cada quien recupera lo suyo cuando todos los que apostaron dicen que fue empate (o ya no estan). bs:rid = quienes apostaron. */
  async betlock(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    if (!okRid(b.rid)) throw new Err('Jugada no válida.', 'bad');
    if (r.esc) { await saveRec(r); throw Object.assign(new Err('Ya tienes una apuesta en curso.', 'bad'), { st: view(r) }); }
    if (b.k === 'm') {
      const a = Math.floor(+b.amt);
      if (!isFinite(a) || a < 1) throw new Err('Apuesta no válida.', 'bad');
      if (a > r.money) { await saveRec(r); throw Object.assign(new Err('No tienes tanto dinero.', 'bad'), { st: view(r) }); }
      r.money -= a; r.esc = { rid: b.rid, k: 'm', a, ts: Date.now() };
    } else if (b.k === 'p') {
      const slot = b.slot;
      if (!Number.isInteger(slot) || slot < 0 || slot >= NSLOT || r.slots[slot] < 0) { await saveRec(r); throw Object.assign(new Err('Ese Papu ya no está en tu base.', 'bad'), { st: view(r) }); }
      r.esc = { rid: b.rid, k: 'p', l: r.slots[slot], s: slot, ts: Date.now() }; r.slots[slot] = -1;
    } else throw new Err('Jugada no válida.', 'bad');
    await db('SET', 'bl:' + b.rid + ':' + r.aid, JSON.stringify({ k: r.esc.k, a: r.esc.a || 0 }), 'EX', 10800);
    await db('SADD', 'bs:' + b.rid, r.aid); await db('EXPIRE', 'bs:' + b.rid, 10800);
    await saveRec(r); return { st: view(r) };
  },
  async betrefund(b) {
    const r = await userFromTok(b.tok); accrue(r, Date.now());
    const e = r.esc;
    if (!e || e.rid !== b.rid || Date.now() - e.ts > BET_REFUND_MS) { await saveRec(r); return { ok: false, st: view(r) }; }
    r.esc = null;
    if (e.k === 'm') r.money += e.a; else if (!betPlace(r, e.l, e.s)) betGuarda(r, e.l);
    await db('DEL', 'bl:' + b.rid + ':' + r.aid); await db('SREM', 'bs:' + b.rid, r.aid);
    await saveRec(r); return { ok: true, st: view(r) };
  },
  /* to='*' = me salgo a media carrera: mi apuesta queda en el pozo de esa carrera (pf:rid) y se la lleva quien gane */
  async betpay(b) {
    const now = Date.now(), r = await userFromTok(b.tok); accrue(r, now);
    const aid = String(b.to || ''), e = r.esc, pool = aid === '*', bots = aid === '-';
    if (r.lp && r.lp.rid === b.rid && !(e && e.rid === b.rid)) { await saveRec(r); return { ok: true, paid: r.lp.a, st: view(r) }; }   /* ya se habia entregado (la respuesta no te llego) */
    if (!e || e.rid !== b.rid || !(pool || bots || /^[A-Za-z0-9_-]{4,16}$/.test(aid))) { await saveRec(r); return { ok: false, st: view(r) }; }
    if (!pool && !bots) { let bv = null; try { bv = JSON.parse(await db('GET', 'bl:' + e.rid + ':' + aid)); } catch (er) {} if (!bv || bv.k !== e.k || aid === r.aid) { await saveRec(r); return { ok: false, st: view(r) }; } }
    const paid = e.k === 'm' ? e.a : 0;
    r.esc = null; r.lp = { rid: e.rid, a: paid };
    if (bots) {   /* gano un bot: lo apostado se pierde, tambien lo de quienes se salieron o cerraron el juego */
      const recs = [r]; await betQuema(e.rid, [r.aid], recs, now); await saveRec(...recs); await db('DEL', 'pf:' + e.rid);
      return { ok: true, paid, st: view(r) };
    }
    const item = e.k === 'm' ? { rid: e.rid, k: 'm', a: e.a, f: r.aid } : { rid: e.rid, k: 'p', l: e.l, f: r.aid }; if (b.c && !pool) item.c = 1;
    await saveRec(r);   /* primero sale de tu cuenta (una sola vez) y despues entra al premio */
    const key = (pool ? 'pf:' + e.rid : 'pz:' + aid), js = JSON.stringify(item);
    await db('RPUSH', key, js); await db('EXPIRE', key, pool ? 3 * 86400 : 30 * 86400);
    if (item.c && await db('GET', 'bp:' + e.rid + ':' + aid)) await db('LREM', key, 0, js);   /* el que elige ya eligio: lo tuyo no se junta con lo que se llevo */
    /* se salieron todos los que apostaron: no hay ganador, cada quien recupera lo suyo */
    if (pool && (await db('LLEN', key)) >= (await db('SCARD', 'bs:' + e.rid))) {
      const q = await betPool(e.rid), recs = [];
      for (let k = 0; q.length && k < 5; k++) { recs.length = 0; await betDevuelve(q, recs); try { await saveRec(...recs); q.length = 0; } catch (er) { await new Promise(z => setTimeout(z, 40 + Math.random() * 120)); } }
      if (q.length) await betUnpop(r, q.map(it => Object.assign(it, { _k: 'pz:' + it.f, rid: '-' })));   /* muy ocupado: lo recibe al volver a entrar */
      const me = recs.find(v => v.aid === r.aid); return { ok: true, paid, back: 1, st: view(me || r) };
    }
    return { ok: true, paid, st: view(r) };
  },
  /* gano un bot y tu fuiste el mejor de los jugadores reales: recuperas lo tuyo y eliges UNA de las otras apuestas.
     f = cuenta de quien puso la que quieres (vacio = solo dime que hay). auto: 1 = la mas valiosa cuando ya esten todas, 2 = la mas valiosa de las que haya */
  async betpick(b) {
    const now = Date.now(), r = await userFromTok(b.tok); accrue(r, now);
    if (!okRid(b.rid)) throw new Err('Jugada no válida.', 'bad');
    const lc = r.lc && r.lc.rid === b.rid ? r.lc : null, e = r.esc && r.esc.rid === b.rid ? r.esc : null;
    if (!e) { await saveRec(r); return lc && lc.pk != null ? { ok: true, pk: lc.pk, res: lc, st: view(r) } : { ok: false, gone: 1, st: view(r) }; }   /* ya habias elegido (la respuesta no te llego) */
    if (now - e.ts < BET_CLAIM_MS) { await saveRec(r); throw Object.assign(new Err('La partida aún no termina.', 'bad'), { st: view(r) }); }
    const mine = await betPop(r, b.rid, true), O = mine.map(it => ({ f: it.f, k: it.k, a: it.a || 0, l: it.l, ok: 1 })), V = {};
    for (const aid of ((await db('SMEMBERS', 'bs:' + b.rid)) || [])) {
      if (aid === r.aid || O.some(o => o.f === aid)) continue;
      const vu = await db('GET', 'a:' + aid), v = vu ? await loadRec(vu) : null;
      if (v && v.esc && v.esc.rid === b.rid) { V[aid] = v; O.push({ f: aid, k: v.esc.k, a: v.esc.a || 0, l: v.esc.l, ok: betFuera(v, now) ? 1 : 0 }); }   /* el que se desconecto sin entregarla: su apuesta estaba en custodia */
    }
    const L = O.filter(o => o.ok), fal = O.length - L.length, sel = L.find(o => b.f && o.f === b.f) || ((b.auto === 2 || b.auto && !fal) ? betMejor(L) : null);
    if (!sel && (O.length || b.auto !== 2)) { e.c = 1; if (b.f) e.cf = String(b.f).slice(0, 16); await betUnpop(r, mine); await saveRec(r); return { ok: false, wait: true, opts: O, fal, st: view(r) }; }
    const out = { m: 0, got: [], wait: [], n: 0 }, recs = [r];
    r.esc = null; betSuya(r, e, out); if (sel) { betTake(r, sel, out); psEv(r, { k: 'ap' }); }   /* llevarte una recompensa tambien cuenta como apuesta ganada */
    for (const aid in V) { const v = V[aid], x = v.esc; if (!betFuera(v, now)) continue; v.lp = { rid: b.rid, a: x.a || 0 }; v.esc = null; if (BET_RESTO === 'dueno' && !(sel && sel.f === aid)) betSuya(v, x); recs.push(v); }
    if (BET_RESTO === 'dueno') await betDevuelve(mine.filter(it => !(sel && it.f === sel.f)), recs);
    r.lc = { rid: b.rid, m: out.m, got: out.got, wait: out.wait, back: 1, n: out.n, draw: 0, pk: sel ? sel.f : '', e: { k: e.k, a: e.a || 0 } };
    try { await saveRec(...recs); } catch (er) { await betUnpop(r, mine); throw er; }
    await db('SET', 'bp:' + b.rid + ':' + r.aid, '1', 'EX', 3 * 86400);   /* bl se queda: los que paguen despues de que elegi tambien entregan la suya */
    return { ok: true, pk: sel ? sel.f : '', op: sel, res: out, st: view(r) };
  },
  /* cobrar. from = cuentas de los demas apostadores: si alguno se desconecto sin pagar, su apuesta (que ya estaba en custodia) se entrega aqui */
  async betclaim(b) {
    const now = Date.now(), r = await userFromTok(b.tok); accrue(r, now);
    if (!okRid(b.rid)) throw new Err('Jugada no válida.', 'bad');
    const e = (r.esc && r.esc.rid === b.rid) ? r.esc : null, age = e ? now - e.ts : 1e12;
    if (e && age < BET_CLAIM_MS) { await saveRec(r); throw Object.assign(new Err('La partida aún no termina.', 'bad'), { st: view(r) }); }
    const lc = (r.lc && r.lc.rid === b.rid) ? r.lc : null, own = e || (lc && lc.e);
    const out = lc ? { m: lc.m, got: lc.got, wait: lc.wait || [], back: !!lc.back, n: lc.n, draw: lc.draw || 0 } : { m: 0, got: [], wait: [], back: false, n: 0, draw: 0 };
    if (!own) { await saveRec(r); return { ok: false, wait: false, res: out, st: view(r) }; }
    if (lc && lc.pk != null) { await saveRec(r); return { ok: true, wait: false, res: out, st: view(r) }; }   /* ya habias elegido tu recompensa: no se cobra nada mas */
    const mine = await betPop(r, b.rid, true), recs = [r], take = mine.slice();
    if (mine.some(it => it.c)) { await betUnpop(r, mine); await saveRec(r); return { ok: false, pick: 1, st: view(r) }; }   /* los demas vieron ganar a un bot: solo puedes elegir una */
    if (Array.isArray(b.from)) for (const aid of b.from.slice(0, 7)) {
      if (typeof aid !== 'string' || !/^[A-Za-z0-9_-]{4,16}$/.test(aid) || aid === r.aid) continue;
      const vu = await db('GET', 'a:' + aid), v = vu ? await loadRec(vu) : null;
      if (!v || !v.esc || v.esc.rid !== b.rid || v.esc.k !== own.k || !betFuera(v, now)) continue;
      take.push(v.esc.k === 'm' ? { k: 'm', a: v.esc.a } : { k: 'p', l: v.esc.l });
      v.lp = { rid: b.rid, a: v.esc.a || 0 }; v.esc = null; recs.push(v);
    }
    /* dos pantallas creen que ganaron (se corto la conexion entre ellas): nadie cobra y cada quien recupera lo suyo al momento */
    if (e && !take.length && !out.n) {
      await db('SET', 'bc:' + b.rid + ':' + r.aid, '1', 'EX', 10800);
      for (const a of ((await db('SMEMBERS', 'bs:' + b.rid)) || [])) if (a !== r.aid && await db('GET', 'bc:' + b.rid + ':' + a)) { out.draw = 1; break; }
    }
    if (e && (out.n > 0 || take.length || out.draw || age >= BET_NOPAY_MS)) {   /* primero recupera su propia apuesta (cuando ya le pagaron, si hubo empate o si pasaron 25 min sin que nadie la pague) */
      r.esc = null; out.back = true; betSuya(r, e, out);
    }
    for (const it of take) betTake(r, it, out);
    if (take.length && !out.draw && !(lc && lc.n > 0)) psEv(r, { k: 'ap' });   /* mision: ganar apuestas */
    r.lc = { rid: b.rid, m: out.m, got: out.got, wait: out.wait, back: out.back ? 1 : 0, n: out.n, draw: out.draw, e: { k: own.k, a: own.a || 0 } };
    try { await saveRec(...recs); } catch (er) { await betUnpop(r, mine); throw er; }
    if (out.back && e) await db('DEL', 'bl:' + b.rid + ':' + r.aid);
    return { ok: out.back || out.n > 0, wait: !!r.esc, res: out, st: view(r) };
  },
  /* empate: cada quien recupera lo suyo cuando todos los que apostaron dicen que fue empate (o ya cerraron la suya, o ya no estan) */
  async betdraw(b) {
    const now = Date.now(), r = await userFromTok(b.tok); accrue(r, now);
    if (!okRid(b.rid)) throw new Err('Jugada no válida.', 'bad');
    const e = r.esc && r.esc.rid === b.rid ? r.esc : null;
    if (!e) { await saveRec(r); return { ok: true, st: view(r) }; }   /* ya la habias recuperado (la respuesta no te llego) */
    await db('SET', 'bd:' + b.rid + ':' + r.aid, '1', 'EX', 10800);
    for (const a of ((await db('SMEMBERS', 'bs:' + b.rid)) || [])) {
      if (a === r.aid || await db('GET', 'bd:' + b.rid + ':' + a)) continue;
      const vu = await db('GET', 'a:' + a), v = vu ? await loadRec(vu) : null;
      if (v && v.esc && v.esc.rid === b.rid && !v.off && now - (v.seen || 0) <= 25000) { await saveRec(r); return { ok: false, wait: true, st: view(r) }; }
    }
    r.esc = null;
    if (e.k === 'm') r.money += e.a; else if (!betPlace(r, e.l, e.s)) betGuarda(r, e.l);
    const recs = [r], q = await betPool(b.rid); await betDevuelve(q, recs);   /* los que ya se habian salido tambien recuperan lo suyo */
    try { await saveRec(...recs); } catch (er) { await betUnpop(r, q); throw er; }
    await db('DEL', 'bl:' + b.rid + ':' + r.aid);
    return { ok: true, st: view(r) };
  },
  async clear(b) { const r = await userFromTok(b.tok); accrue(r, Date.now()); r.slots = emptySlots(); await saveRec(r); return { st: view(r) }; },
  /* "Reiniciar todo" ya no existe para los jugadores: solo el admin reinicia cuentas (aclear) */
  async reset(b) { await userFromTok(b.tok); throw new Err('Solo el administrador puede reiniciar cuentas.', 'bad'); },
  async nick(b) {
    const r = await userFromTok(b.tok), n = cleanNick(b.nick);
    if (!n) throw new Err('Escribe un nickname.');
    r.nick = n; await saveRec(r); return { st: view(r) };
  },
  /* record de Papu-Suika: vive en la cuenta (se ve igual en la compu y en el celular) y solo puede subir */
  async skrec(b) {
    const r = await userFromTok(b.tok), p = Math.floor(+b.p);
    if (!(p > 0 && p <= 200000)) throw new Err('Récord no válido.', 'bad');
    if (p > (r.sk | 0)) { r.sk = p; await saveRec(r); }
    return { st: view(r) };
  },
  async skin(b) {
    const r = await userFromTok(b.tok), k = b.k;
    if (!Number.isInteger(k) || k < 0 || k >= NSKIN) throw new Err('Skin no válida.');
    if (k === 11 && !isAdminUser(r.user) && !(Array.isArray(r.inv) && r.inv.includes('freddy'))) throw new Err('Primero compra la skin Freddy Papu en la tienda.', 'bad');   /* Freddy Papu: exclusiva de tienda (o admin) */
    r.skin = k; await saveRec(r); return { st: view(r) };
  },

  /* ---------- panel admin ---------- */
  async alist(b) {
    adminFromTok(b.tok);
    const names = (await db('SMEMBERS', 'users')) || [], out = [];
    for (const n of names) {
      const r = await loadRec(n);
      if (!r) { await db('SREM', 'users', n); continue; }
      out.push({ lin: r.lin || r.created || 0, aid: r.aid || null, user: r.user, pass: isAdminUser(r.user) ? '(cuenta admin)' : decPass(r.pass), admin: isAdminUser(r.user), nick: r.nick, money: Math.floor(r.money), papus: r.slots.filter(l => l >= 0).length, fl: r.fl || 1, slots: r.slots, cat: r.cat || {}, created: r.created, seen: r.seen, online: !r.off && Date.now() - r.seen < 25000 });
    }
    /* en línea arriba por orden de entrada (el que entró primero, primero); fuera de línea abajo: el que entró más recientemente arriba y el que lleva más tiempo sin entrar hasta abajo */
    out.sort((a, b) => (b.online - a.online) || (a.online ? (a.lin - b.lin) : (b.seen - a.seen)));
    return { users: out, now: Date.now(), ev: await evLeft(), rb: await rbLeft(), closed: await isClosed() };
  },
  async aset(b) {
    adminFromTok(b.tok);
    const r = await loadRec(String(b.user || '')); if (!r) throw new Err('Ese usuario no existe.');
    const m = Number(b.money); if (!isFinite(m) || m < 0 || m > MAXM) throw new Err('Cantidad no válida.');
    r.money = Math.floor(m); r.t = Date.now(); await saveRec(r); return { ok: true };
  },
  /* el admin activa o desactiva la barrera de un jugador en línea (sin enfriamiento para el admin) */
  async abar(b) {
    adminFromTok(b.tok);
    const r = await loadRec(String(b.user || '')); if (!r) throw new Err('Ese usuario no existe.');
    r.cmd = { id: crypto.randomBytes(5).toString('base64url'), on: !!b.on, ts: Date.now() }; await saveRec(r); return { ok: true };
  },
  /* expulsar: se guarda su progreso, se marca fuera de linea y en su siguiente peticion (<=10 s) se le cierra la sesion */
  async akick(b) {
    adminFromTok(b.tok);
    const r = await loadRec(String(b.user || '')); if (!r) throw new Err('Ese usuario no existe.');
    if (isAdminUser(r.user)) throw new Err('No puedes expulsar al administrador.');
    accrue(r, Date.now()); r.off = 1; r.kk = 1; await saveRec(r); return { ok: true };
  },
  async aclear(b) {
    adminFromTok(b.tok);
    const r = await loadRec(String(b.user || '')); if (!r) throw new Err('Ese usuario no existe.');
    resetProgress(r); r.rb = 0; await saveRec(r); return { ok: true };
  },
  /* eventos: iniciar o detener el Papu Golden Time */
  async amsg(b) {
    adminFromTok(b.tok);
    const text = String(b.text || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ').trim().slice(0, 140), secs = [1, 2, 3, 5, 10].includes(b.secs) ? b.secs : 5;
    if (!text) throw new Err('Escribe un mensaje.', 'bad');
    const m = { id: crypto.randomBytes(5).toString('hex'), text, secs, ts: Date.now() };
    await db('SET', 'ev:msg', JSON.stringify(m), 'EX', 30);
    return { ok: true, am: { id: m.id, text, secs, age: 0 } };
  },
  async aev(b) {
    adminFromTok(b.tok);
    if (b.k === 'bs') {   /* velocidad de la cinta (1 = normal) */
      const v = Math.max(0.2, Math.min(10, Math.round((+b.v || 1) * 100) / 100));
      if (v === 1) await db('DEL', 'ev:bs'); else await db('SET', 'ev:bs', String(v));
      return { bs: v };
    }
    if (b.k === 'rb') {   /* Super Papu Rainbow Time */
      if (b.on) await db('SET', 'ev:rb', String(Date.now() + RB_MS), 'EX', 330); else await db('DEL', 'ev:rb');
      return { rb: await rbLeft() };
    }
    if (b.on) await db('SET', 'ev:gt', String(Date.now() + EV_MS), 'EX', 180); else await db('DEL', 'ev:gt');
    return { ev: await evLeft() };
  },
  /* la Papu Purga la inicia (o detiene) el admin cuando quiera; también arranca el cooldown de 10 min del disparo automático */
  async apg(b) {
    adminFromTok(b.tok);
    const now = Date.now();
    if (b.on) return { pg: await pgStart(now) };
    await Promise.all([db('DEL', 'ev:pg'), db('SET', 'pg:nx', String(now + PG_COOLDOWN_MS), 'EX', 700)]);
    return { pg: null };
  },
  /* cerrar / abrir el servidor: cerrado, solo entra el admin (para pruebas); los jugadores en linea son sacados al sincronizar */
  async aclose(b) {
    adminFromTok(b.tok);
    if (b.on) await db('SET', 'srv:closed', '1'); else await db('DEL', 'srv:closed');
    return { closed: await isClosed() };
  },
  /* invocar un Papu: aparece asegurado en la cinta para todos */
  async asummon(b) {
    adminFromTok(b.tok);
    const lvl = b.lvl; if (!Number.isInteger(lvl) || lvl < 5 || lvl > MAXLVL) throw new Err('Papu no válido.');
    const now = Date.now(); let list = [];
    try { const v = await db('GET', 'ev:sm'); list = v ? JSON.parse(v) : []; } catch (e) { list = []; }
    list = list.filter(m => now - m.ts < 30000).slice(-9);
    const m = { id: crypto.randomBytes(5).toString('hex'), lvl, ts: now }; list.push(m);
    await db('SET', 'ev:sm', JSON.stringify(list), 'EX', 60);
    return { ok: true, id: m.id };
  },
  /* restablecer el catálogo de una cuenta (solo admin) */
  async acat(b) {
    adminFromTok(b.tok);
    const r = await loadRec(String(b.user || '')); if (!r) throw new Err('Ese usuario no existe.');
    r.cat = {}; r.catv = 1; await saveRec(r); return { ok: true };
  },
  async adel(b) {
    adminFromTok(b.tok);
    const u = String(b.user || ''); if (isAdminUser(u)) throw new Err('La cuenta de administrador no se puede borrar.');
    { const d = await loadRec(u); if (d && d.aid) { const lb = lbParse(await db('GET', 'lb')); let c = false; for (const k of ['m', 'p', 's', 'r']) { const n = lb[k].filter(e => e[0] !== d.aid); if (n.length !== lb[k].length) { lb[k] = n; c = true; } } if (c) await db('SET', 'lb', JSON.stringify(lb)); } }
    await db('DEL', ukey(u)); await db('SREM', 'users', u.toLowerCase()); return { ok: true };
  }
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ err: 'Método no permitido' });
  if (!DB_URL || !DB_TOKEN || !SECRET) return res.status(500).json({ err: 'El servidor aún no está configurado (falta la base de datos o SECRET).', code: 'cfg' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const fn = actions[b.a];
  if (!fn) return res.status(400).json({ err: 'Acción desconocida' });
  try {
    let out;
    for (let n = 0; ; n++) { try { out = await fn(b); break; } catch (e) { if (!(e instanceof Conflict) || n >= 7) throw e; await new Promise(z => setTimeout(z, 12 + Math.random() * 40 * (n + 1))); } }
    if (out && (b.a === 'login' || b.a === 'register' || b.a === 'resume')) { const ic = await turnIce(); if (ic) out.ice = ic; }
    res.status(200).json(out);
  } catch (e) {
    if (e instanceof Conflict) return res.status(200).json({ err: 'El servidor está ocupado, intenta de nuevo.', code: 'net' });
    if (e instanceof Err) return res.status(e.code === 'auth' ? 401 : 200).json({ err: e.message, code: e.code, st: e.st });
    console.error(e);
    res.status(500).json({ err: 'Error del servidor. Intenta de nuevo.', code: 'srv' });
  }
};
module.exports._actions = actions;
