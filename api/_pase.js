/* ===== PASE PAPU · TEMPORADA 1 · REGLAS =====
   Este mismo archivo lo usan el juego y el servidor (api/_pase.js es una copia): niveles, premios, misiones, diarias y XP.
   El servidor es el que cuenta y guarda; el juego solo avisa que paso y dibuja lo que el servidor contesta. */
const PSR=(()=>{
const S=1,NV=50,PRECIO=2.5e12,TZ=6*36e5;   /* TZ = hora del centro de Mexico (UTC-6): las diarias cambian a esa medianoche */
/* ---------- niveles ---------- */
const PER=n=>n<=10?1200:n<=20?2400:n<=30?3800:n<=40?5400:7200,ACU=[0];for(let n=1;n<=NV;n++)ACU.push(ACU[n-1]+PER(n));
const MAX=ACU[NV],nivel=x=>{let n=0;while(n<NV&&x>=ACU[n+1])n++;return n};
/* ---------- premios por nivel: c chica, m mediana, g grande, k cofre, x impulso de XP; lo demas es un auto, un baile o el token ---------- */
const BOL={c:.02,m:.05,g:.10,k:.25};
const GR={1:['c'],4:['c'],7:['c'],10:['m'],13:['c'],16:['c'],20:['bb'],22:['c'],25:['m'],28:['c'],30:['m'],34:['c'],37:['m'],40:['g'],43:['m'],46:['m'],50:['k']};
const PG={1:['m'],2:['c'],5:['m'],6:['x'],8:['c'],10:['sm'],12:['m'],14:['c'],15:['r34'],17:['m'],19:['x'],20:['mclaren'],23:['c'],24:['m'],25:['oj'],27:['m'],29:['m'],30:['ven'],32:['x'],33:['g'],35:['lp'],36:['k'],38:['g'],40:['dmc'],42:['g'],44:['g'],45:['tl'],47:['g'],49:['k'],50:['rb19','token']};
const CARS=['mclaren','inc','oct','kart','por','bug','mus','mq','ven','dmc','pag','r34','rb19','heli'],DAN=['sm','bb','oj','lp','tl','ng','lh','perd','dance'];
const RUL=['por','mus','oct'],CPR={mus:9e9,oct:10e9,por:12e9,pag:3e14,bug:5e14},CEX=['pag','bug'];   /* ruleta, autos de la tienda y cuales son exclusivos */
const tipo=q=>BOL[q]?'din':q==='x'?'xp':q==='token'?'token':CARS.includes(q)?'auto':DAN.includes(q)?'baile':'';
/* ---------- misiones ----------
   n meta; u unidad (se guarda en metros o segundos y se muestra en km o minutos)
   k: c suma · s cosas distintas · l lugares distintos · m mejor marca · r seguidas (se reinicia) · p partes · cat catalogo
   f(e) lee un aviso del juego y dice cuanto avanza. En linea: ol:1 */
const ok=e=>e.ok||e.r,GM={rc:0,o1:1,tz:2,sk:3,fn:4},un=c=>c?1:0;
const gana=e=>e.k==='rc'&&e.p===1&&ok(e)?0:e.k==='o2'&&e.w?1:e.k==='tz'&&e.w&&ok(e)?2:e.k==='sk'&&e.v&&e.w&&ok(e)?3:e.k==='fn'&&e.w&&ok(e)?4:-1;
const real=e=>un(e.r&&GM[e.k]!==undefined),K1=e=>e.k==='rc'&&e.p===1;
const G=[
['ini','Para empezar',[
 {id:'i1',t:'Gira la ruleta, saca tu auto y da una vuelta completa al anillo',x:200,n:3,k:'s',pt:['Gira la ruleta','Saca tu auto del garage','Da una vuelta completa al anillo'],f:e=>e.k==='rl'?0:e.k==='sp'?1:e.k==='lp'?2:-1},
 {id:'i2',t:'Juega una partida de cada minijuego (los 5)',x:400,n:5,k:'s',pt:['Papu Kart Turbo','Papu Obby','Papu-Tazos','Papu-Suika','Papu Night Funky'],f:e=>GM[e.k]===undefined?-1:GM[e.k]},
 {id:'i3',t:'Entra al casino y siéntate en el Bar Papu',x:150,n:2,k:'s',pt:['Entra al casino','Siéntate en el Bar Papu'],f:e=>e.k==='ci'?0:e.k==='st'&&e.b?1:-1},
 {id:'i4',t:'Súbete al Papuring',x:150,n:1,k:'c',f:e=>un(e.k==='rg')},
 {id:'i5',t:'Coloca 5 Papus en tu base',x:200,n:5,k:'c',f:e=>un(e.k==='pl'&&e.nu)},
 {id:'i6',t:'Registra 10 Papus en tu catálogo',x:300,n:10,k:'c',f:e=>e.k==='cn'?e.n:0},
 {id:'i7',t:'Compra tu primer objeto o color de base en la tienda',x:200,n:1,k:'c',f:e=>un(e.k==='sh')},
 {id:'i8',t:'Acomoda un botón a tu gusto en Ajustes, Controles',x:150,n:1,k:'c',f:e=>un(e.k==='ct')},
 {id:'i9',t:'Queda en 1.er lugar en 4 minijuegos distintos (en Difícil o con un jugador real)',x:900,n:4,k:'s',pt:['Papu Kart Turbo','Papu Obby','Papu-Tazos','Papu-Suika','Papu Night Funky'],f:gana}]],
['kart','Papu Kart Turbo',[
 {id:'k1',t:'Termina 15 carreras',x:500,n:15,k:'c',f:e=>un(e.k==='rc')},
 {id:'k2',t:'Queda en el podio 6 veces (en Difícil o con un jugador real)',x:300,n:6,k:'c',f:e=>un(e.k==='rc'&&e.p<=3&&ok(e))},
 {id:'k3',t:'Gana 3 carreras en Medio',x:350,n:3,k:'c',f:e=>un(K1(e)&&e.d>=1)},
 {id:'k4',t:'Gana 2 carreras en Difícil',x:550,n:2,k:'c',f:e=>un(K1(e)&&e.d===2)},
 {id:'k5',t:'Gana en Vía Galáctica (en Difícil o con un jugador real)',x:200,n:1,k:'c',f:e=>un(K1(e)&&ok(e)&&e.m===1)},
 {id:'k6',t:'Gana en Autopista Neón (en Difícil o con un jugador real)',x:200,n:1,k:'c',f:e=>un(K1(e)&&ok(e)&&e.m===2)},
 {id:'k7',t:'Gana en las 3 pistas del juego (en Difícil o con un jugador real)',x:500,n:3,k:'s',pt:['Gran Estadio Papu','Vía Galáctica','Autopista Neón'],f:e=>K1(e)&&ok(e)?e.m:-1},
 {id:'k8',t:'Usa 30 objetos',x:250,n:30,k:'c',f:e=>e.k==='ru'?e.n:0},
 {id:'k9',t:'Golpea con objetos a 12 rivales (jugador real o bot Difícil)',x:250,n:12,k:'c',f:e=>e.k==='rh'?e.n:0},
 {id:'k10',t:'Golpea con objetos a 40 rivales (jugador real o bot Difícil)',x:650,n:40,k:'c',f:e=>e.k==='rh'?e.n:0},
 {id:'k11',t:'Queda en 1.er lugar 20 veces (en Difícil o con un jugador real)',x:2000,n:20,k:'c',f:e=>un(K1(e)&&ok(e))},
 {id:'k12',t:'Gana 3 carreras seguidas en Difícil',x:2000,n:3,k:'r',f:e=>(e.k==='rc'||e.k==='rq')&&e.d===2?(K1(e)?1:-1):0},
 {id:'kart',t:'Rey del Kart',pr:['kart'],k:'p',n:2,ps:[{t:'Queda en 1.er lugar en 60 carreras',n:60,k:'c',f:e=>un(K1(e))},{t:'Que 20 de ellas sean en Difícil',n:20,k:'c',f:e=>un(K1(e)&&e.d===2)}]}]],
['obby','Papu Obby',[
 {id:'o1',t:'Termina 10 partidas',x:350,n:10,k:'c',f:e=>un(e.k==='o2'||e.k==='o1'&&!e.q)},
 {id:'o2',t:'Llega a la final 5 veces',x:350,n:5,k:'c',f:e=>un(e.k==='o1'&&e.q)},
 {id:'o3',t:'Llega a la final 10 veces',x:700,n:10,k:'c',f:e=>un(e.k==='o1'&&e.q)},
 {id:'o4',t:'Llega a 1.er lugar en la ronda 1 una vez',x:400,n:1,k:'c',f:e=>un(e.k==='o1'&&e.p===1)},
 {id:'o5',t:'Gana 2 finales',x:600,n:2,k:'c',f:e=>un(e.k==='o2'&&e.w)},
 {id:'o6',t:'Gana 3 finales',x:800,n:3,k:'c',f:e=>un(e.k==='o2'&&e.w)},
 {id:'o7',t:'Gana en Odisea Galáctica',x:400,n:1,k:'c',f:e=>un(e.k==='o2'&&e.w&&e.m===2)},
 {id:'o8',t:'Gana en Fiesta en las Nubes y en Odisea Galáctica',x:700,n:2,k:'s',pt:['Fiesta en las Nubes','Odisea Galáctica'],f:e=>e.k==='o2'&&e.w?e.m-1:-1},
 {id:'o9',t:'Queda en 1.er lugar 20 veces en total',x:4500,n:20,k:'c',f:e=>un(e.k==='o2'&&e.w)},
 {id:'o10',t:'Queda en 1.er lugar 3 veces seguidas',x:2500,n:3,k:'r',f:e=>obS(e)},
 {id:'mq',t:'Copa Papu',pr:['mq'],k:'p',n:2,ps:[{t:'Juega 95 minutos de Papu Obby',n:95,u:60,un:'min',k:'c',f:e=>e.k==='ot'?e.n:0},{t:'Queda en 1.er lugar en 5 partidas seguidas',n:5,k:'r',f:e=>obS(e)}]}]],
['tazos','Papu-Tazos',[
 {id:'t1',t:'Gana 8 peleas (jugador real o bot Difícil)',x:350,n:8,k:'c',f:e=>un(tzG(e))},
 {id:'t2',t:'Gana 25 peleas (jugador real o bot Difícil)',x:1200,n:25,k:'c',f:e=>un(tzG(e))},
 {id:'t3',t:'Haz 4 Fatalities (jugador real o bot Difícil)',x:350,n:4,k:'c',f:e=>e.k==='tf'&&ok(e)?1:0},
 {id:'t4',t:'Haz 6 Fatalities (jugador real o bot Difícil)',x:450,n:6,k:'c',f:e=>e.k==='tf'&&ok(e)?1:0},
 {id:'t5',t:'Haz 10 Fatalities (jugador real o bot Difícil)',x:800,n:10,k:'c',f:e=>e.k==='tf'&&ok(e)?1:0},
 {id:'t6',t:'Gana una pelea en el Ring sobre lava (jugador real o bot Difícil)',x:150,n:1,k:'c',f:e=>un(tzG(e)&&e.z===3)},
 {id:'t7',t:'Gana una pelea en la Arena espacial (jugador real o bot Difícil)',x:150,n:1,k:'c',f:e=>un(tzG(e)&&e.z===4)},
 {id:'t8',t:'Gana una pelea en cada uno de los 5 escenarios (jugador real o bot Difícil)',x:400,n:5,k:'s',pt:['Patio Papu','Malecón de la ciudad','Casino de luces','Ring sobre lava','Arena espacial'],f:e=>tzG(e)?e.z:-1},
 {id:'t9',t:'Gana 1 torneo en Medio o Difícil',x:500,n:1,k:'c',f:e=>un(e.k==='tt'&&e.w&&(e.d>=1||e.r))},
 {id:'t10',t:'Gana 1 torneo (en Difícil o con un jugador real)',x:700,n:1,k:'c',f:e=>un(e.k==='tt'&&e.w&&ok(e))},
 {id:'t11',t:'Gana 3 torneos (en Difícil o con un jugador real)',x:1500,n:3,k:'c',f:e=>un(e.k==='tt'&&e.w&&ok(e))},
 {id:'t12',t:'Gana 5 peleas sin recibir daño (jugador real o bot Difícil)',x:2000,n:5,k:'c',f:e=>un(tzG(e)&&e.nd)},
 {id:'inc',t:'Súper Papu',pr:['inc'],k:'p',n:2,ps:[{t:'Gana 10 torneos en Difícil',n:10,k:'c',f:e=>un(e.k==='tt'&&e.w&&e.d===2)},{t:'Haz 50 Fatalities a jugadores reales o bots Difícil',n:50,k:'c',f:e=>e.k==='tf'&&ok(e)?1:0}]}]],
['suika','Papu-Suika',[
 {id:'s1',t:'Junta 8,000 puntos en total',x:250,n:8000,k:'c',f:e=>e.k==='sk'?e.p:0},
 {id:'s2',t:'Junta 25,000 puntos sumando todas tus partidas',x:700,n:25000,k:'c',f:e=>e.k==='sk'?e.p:0},
 {id:'s3',t:'Haz 2,500 puntos en una partida',x:500,n:2500,k:'m',f:e=>e.k==='sk'?e.p:0},
 {id:'s4',t:'Gana 3 partidas 1 contra 1 (jugador real o bot Difícil)',x:300,n:3,k:'c',f:e=>un(e.k==='sk'&&e.v&&e.w&&ok(e))},
 {id:'s5',t:'Gana 10 partidas 1 contra 1 (jugador real o bot Difícil)',x:1000,n:10,k:'c',f:e=>un(e.k==='sk'&&e.v&&e.w&&ok(e))},
 {id:'s6',t:'Forma la bola más grande',x:1600,n:1,k:'c',f:e=>un(e.k==='sk'&&e.g)},
 {id:'s7',t:'Torre Papu',d:'Haz 4,500 puntos en una sola partida, jugando solo',n:1,k:'c',soon:1,f:()=>0}]],
['funky','Papu Night Funky',[
 {id:'f1',t:'Termina 6 canciones',x:200,n:6,k:'c',f:e=>un(e.k==='fn'&&e.f)},
 {id:'f2',t:'Termina PAPUKOW en Medio',x:150,n:1,k:'c',f:e=>un(e.k==='fn'&&e.f&&e.s===1&&e.d>=1)},
 {id:'f3',t:'Termina Papu Beat y PAPUKOW en Medio',x:250,n:2,k:'s',pt:['Papu Beat','PAPUKOW'],f:e=>e.k==='fn'&&e.f&&e.d>=1?e.s:-1},
 {id:'f4',t:'Haz un combo de 60',x:350,n:60,k:'m',f:e=>e.k==='fn'?e.c:0},
 {id:'f5',t:'Gana 4 batallas (jugador real o bot Difícil)',x:300,n:4,k:'c',f:e=>un(e.k==='fn'&&e.w&&ok(e))},
 {id:'f6',t:'Gana 10 batallas (jugador real o bot Difícil)',x:700,n:10,k:'c',f:e=>un(e.k==='fn'&&e.w&&ok(e))},
 {id:'f7',t:'Gana una batalla en Difícil',x:650,n:1,k:'c',f:e=>un(e.k==='fn'&&e.w&&e.d===2)},
 {id:'f8',t:'Termina una canción en Difícil con 95 % de precisión',x:2000,n:1,k:'c',f:e=>un(e.k==='fn'&&e.f&&e.d===2&&e.a>=95)},
 {id:'f9',t:'Rey del Ritmo',d:'Gana 10 batallas en Difícil y termina una sin fallar ninguna nota',n:2,k:'c',soon:1,f:()=>0}]],
['isla','La isla',[
 {id:'l1',t:'Quédate sentado 10 segundos en un lugar del casino',x:100,n:10,un:'s',k:'m',f:e=>e.k==='st'?e.s:0},
 {id:'l2',t:'Maneja 15 km',x:150,n:15,u:1000,un:'km',k:'c',f:e=>e.k==='km'?e.n:0},
 {id:'l3',t:'Da 3 vueltas completas al anillo',x:150,n:3,k:'c',f:e=>un(e.k==='lp')},
 {id:'l4',t:'Maneja 100 km en total',x:600,n:100,u:1000,un:'km',k:'c',f:e=>e.k==='km'?e.n:0},
 {id:'l5',t:'Coloca 15 Papus en tu base',x:250,n:15,k:'c',f:e=>un(e.k==='pl'&&e.nu)},
 {id:'l6',t:'Llena un piso completo de tu base (10 Papus)',x:400,n:1,k:'c',f:e=>un(e.k==='pl'&&e.fu)},
 {id:'l7',t:'Compra un arma en la tienda',x:250,n:1,k:'c',f:e=>un(e.k==='sh'&&e.a)},
 {id:'l8',t:'Consigue un Papu Dorado',x:300,n:1,k:'c',f:e=>un(e.k==='pl'&&e.nu&&(e.ra===3||e.ra>=5))},
 {id:'l9',t:'Consigue un Papu Diamante o Rainbow',x:800,n:1,k:'c',f:e=>un(e.k==='pl'&&e.nu&&e.ra>=5)},
 {id:'l10',t:'Haz 1 Rebirth o junta el doble del dinero que tenías al empezar la misión',x:500,n:1,k:'c',f:e=>un(e.k==='rb'||e.k==='x2')},
 {id:'l11',t:'Haz 1 Rebirth',x:2000,n:1,k:'c',f:e=>un(e.k==='rb')},
 {id:'l12',t:'Sobrevive a 3 Papu Purgas sin perder ningún Papu',x:1200,n:3,k:'c',f:e=>un(e.k==='pu')},
 {id:'l13',t:'Congela o empuja a 5 rivales',x:600,n:5,k:'c',ol:1,f:e=>e.k==='hz'?e.n:0},
 {id:'l14',t:'Roba 4 Papus',x:800,n:4,k:'c',ol:1,f:e=>un(e.k==='ro')},
 {id:'l15',t:'Roba 15 Papus de otras bases',x:2500,n:15,k:'c',ol:1,f:e=>un(e.k==='ro')},
 {id:'heli',t:'Catálogo completo',d:'Consigue los 71 Papus del juego',pr:['heli','token'],k:'cat',n:71,f:()=>0}]],
['ami','Con amigos',[
 {id:'m1',t:'Juega 3 partidas con un amigo',x:500,n:3,k:'c',ol:1,f:real},
 {id:'m2',t:'Juega 15 partidas con al menos otro jugador real',x:2000,n:15,k:'c',ol:1,f:real},
 {id:'m3',t:'Gana 2 apuestas',x:1000,n:2,k:'c',ol:1,f:e=>un(e.k==='ap')},
 {id:'m4',t:'Gana 5 apuestas',x:2500,n:5,k:'c',ol:1,f:e=>un(e.k==='ap')}]],
['sec','Secretas',[
 {id:'z1',t:'Hazle una Fatality a alguien con la skin de Papu Freddy',x:2000,n:1,k:'c',ol:1,sec:1,f:e=>un(e.k==='tf'&&e.fr)},
 {id:'z2',t:'Compra 2 Papus Rainbow o de mayor categoría seguidos',x:2500,n:2,k:'r',sec:1,f:e=>e.k==='by'?(e.ra>=6?1:-1):0}]]];
function tzG(e){return e.k==='tz'&&e.w&&ok(e)}
function obS(e){return e.k==='o2'?(e.w?1:-1):e.k==='oq'||e.k==='o1'&&!e.q?-1:0}
const MIS=[],POR={};G.forEach(([g,,L])=>L.forEach(q=>{q.g=g;MIS.push(q);POR[q.id]=q}));
/* ---------- diarias: 3 al azar cada dia, las mismas para todos (asi se puede invitar a alguien a hacerlas) ---------- */
const DXP=200,DIA=[
 {t:'Termina 3 carreras de Papu Kart',n:3,k:'c',f:e=>un(e.k==='rc')},
 {t:'Llega a la final de Papu Obby',n:1,k:'c',f:e=>un(e.k==='o1'&&e.q)},
 {t:'Gana 2 peleas de Papu-Tazos (jugador real o bot Difícil)',n:2,k:'c',f:e=>un(tzG(e))},
 {t:'Haz 1 Fatality (jugador real o bot Difícil)',n:1,k:'c',f:e=>un(e.k==='tf'&&ok(e))},
 {t:'Junta 3,000 puntos en Papu-Suika',n:3000,k:'c',f:e=>e.k==='sk'?e.p:0},
 {t:'Termina 2 canciones en Papu Night Funky',n:2,k:'c',f:e=>un(e.k==='fn'&&e.f)},
 {t:'Queda en el podio de cualquier minijuego (en Difícil o con un jugador real)',n:1,k:'c',f:e=>un(e.k==='rc'&&e.p<=3&&ok(e)||e.k==='o2'&&e.p<=3||gana(e)>=0)},
 {t:'Roba 2 Papus',n:2,k:'c',ol:1,f:e=>un(e.k==='ro')},
 {t:'Coloca 5 Papus en tu base',n:5,k:'c',f:e=>un(e.k==='pl'&&e.nu)},
 {t:'Maneja 5 km',n:5,u:1000,un:'km',k:'c',f:e=>e.k==='km'?e.n:0},
 {t:'Da una vuelta completa al anillo',n:1,k:'c',f:e=>un(e.k==='lp')},
 {t:'Juega 2 partidas con otro jugador real',n:2,k:'c',ol:1,f:real}];
DIA.forEach((q,i)=>{q.id='d'+i;q.x=DXP;q.g='dia'});
const dia=now=>Math.floor((now-TZ)/864e5),manana=now=>(dia(now)+1)*864e5+TZ;
function diarias(d){let s=(d*48271+1201)%2147483647;const r=()=>{s=s*48271%2147483647;return s/2147483647},L=DIA.map((_,i)=>i),o=[];r();r();while(o.length<3)o.push(L.splice((r()*L.length)|0,1)[0]);return o.sort((a,b)=>a-b)}
/* ---------- avance ---------- */
const pop=v=>{let n=0;for(v|=0;v;v&=v-1)n++;return n};
const meta=q=>q.n*(q.u||1);
/* cuanto lleva (en la unidad que se guarda) */
const lleva=(q,v)=>v==null?0:q.k==='s'?pop(v):q.k==='l'?v.length:typeof v==='number'?v:0;
function paso(q,v,e){   /* nuevo valor de una cuenta, o undefined si no cambio */
  const d=q.f(e),o=v;
  if(q.k==='s'){if(d<0||d===undefined)return;const b=(o|0)|1<<d;return b===(o|0)?undefined:b}
  if(q.k==='l'){if(d<0||d===undefined)return;const a=o||[];return a.includes(d)?undefined:a.concat([d])}
  if(!d)return;
  if(q.k==='m')return d>lleva(q,o)?Math.min(d,meta(q)):undefined;
  if(q.k==='r')return d<0?(o?0:undefined):(o||0)+1;
  return Math.min(meta(q),(o||0)+d)}
const lista=q=>q.k==='p'?q.ps:[q];
/* [lleva, meta] de una mision entera, como se ve en pantalla (0/2, 3/15...) */
function cuenta(q,v,hecha){
  if(hecha)return[q.n,q.n];if(q.k==='p')return[q.ps.reduce((a,p,i)=>a+(lleva(p,v&&v[i])>=meta(p)?1:0),0),q.n];
  const a=lleva(q,v);return[q.u?Math.floor(a/q.u*10+1e-6)/10:Math.min(a,q.n),q.n]}
/* 0 a 1, para la barra */
function avance(q,v,hecha){if(hecha)return 1;if(q.k==='p')return q.ps.reduce((a,p,i)=>a+Math.min(1,lleva(p,v&&v[i])/meta(p)),0)/q.ps.length;return Math.min(1,lleva(q,v)/meta(q))}
/* ---------- estado de la cuenta: x XP, p pase pagado, d misiones hechas, m avance, g/gp hasta que nivel ya se abrieron premios, pe premios por reclamar (cuando vencen, 0 = nunca), xv los que vencieron sin reclamar; dy dia, dm avance de las diarias, dn hechas, dx XP de partidas de hoy, fm minijuegos ya jugados hoy, is segundos en la isla, m0 dinero al empezar ---------- */
const nuevo=m0=>({s:S,v:1,x:0,p:0,g:0,gp:0,pe:{},xv:[],d:[],m:{},dy:0,dm:{},dn:[],dx:0,fm:0,is:0,m0:Math.max(0,Math.floor(m0||0))});
/* ---------- premios por reclamar: al llegar al nivel se abren y cada quien los reclama. Las bolsas y los potenciadores duran 24 horas; autos, bailes y token no vencen ---------- */
const CAD=864e5,cad=q=>!!BOL[q]||q==='x',clave=(r,n,q)=>r+n+'.'+q;
/* n falta nivel · p falta el pase · r por reclamar · v vencio · ok ya es tuyo */
function estado(ps,r,n,q){if(n>nivel(ps.x))return'n';if(r==='p'&&!ps.p)return'p';if(n>(r==='g'?ps.g:ps.gp))return'n';const k=clave(r,n,q);return ps.pe&&k in ps.pe?'r':ps.xv&&ps.xv.includes(k)?'v':'ok'}
function vence(ps,now){let c=0;for(const k in ps.pe||{})if(ps.pe[k]&&ps.pe[k]<=now){delete ps.pe[k];(ps.xv||(ps.xv=[])).push(k);c++}return c}
/* reclama uno: regresa el premio, o '' si no esta por reclamar */
function reclama(ps,k,now){vence(ps,now);if(!ps.pe||!Object.prototype.hasOwnProperty.call(ps.pe,k))return'';delete ps.pe[k];return k.split('.')[1]}
const impulso=ps=>{let k=0;for(const l in PG)if(PG[l].includes('x')&&estado(ps,'p',+l,'x')==='ok')k++;return k/10};
function xp(ps,n){const a=Math.round(n*(1+impulso(ps))),o=ps.x;ps.x=Math.min(MAX,ps.x+a);return ps.x-o}
function hoy(ps,now){const d=dia(now);if(ps.dy===d)return 0;ps.dy=d;ps.dm={};ps.dn=[];ps.dx=0;ps.fm=0;return 1}
/* XP por jugar: [XP, minijuego que cuenta como primera partida del dia] */
const KD=[.5,1,1.5],TOPE=4000;
function juega(e){
  let a=0;const g=GM[e.k];
  if(e.k==='rc')a=(50+([70,45,25][e.p-1]||0))*KD[e.d];else if(e.k==='o1')a=e.mv?40+(e.q?30:0):0;else if(e.k==='o2')a=e.w?80:0;
  else if(e.k==='tz')a=e.w?70:e.mv?25:0;else if(e.k==='tf')a=10;else if(e.k==='tt')a=e.w?150:0;
  else if(e.k==='sk')a=e.v?(e.w?75:e.p>0?30:0):Math.min(90,Math.floor(e.p/30));else if(e.k==='fn')a=(e.f?30:0)+(e.w?25:0)+(e.f&&e.a>=95?15:0);
  return[a*(e.r?1.25:1),a>0&&g!==undefined?g:-1]}
/* aplica un aviso. Regresa 1 si algo cambio. 'lis' junta lo que se cumplio */
function aplica(ps,e,now,lis){
  let ch=hoy(ps,now);const hecha=q=>{ps.d.push(q.id);delete ps.m[q.id];if(q.x)xp(ps,q.x);lis&&lis.push(q.id);ch=1};
  const [a,g]=juega(e);
  if(a>0){const b=Math.min(a,Math.max(0,TOPE-ps.dx));if(b>0){ps.dx+=b;xp(ps,b);ch=1}if(g>=0&&!(ps.fm&1<<g)){ps.fm|=1<<g;xp(ps,100);ch=1}}
  if(e.k==='is'){ps.is=(ps.is||0)+e.n;while(ps.is>=600){ps.is-=600;xp(ps,60);ch=1}}
  for(const q of MIS){if(q.soon||q.k==='cat'||ps.d.includes(q.id))continue;
    if(q.k==='p'){let w=0;const o=ps.m[q.id]||q.ps.map(()=>0),v=o.slice();q.ps.forEach((p,i)=>{if(lleva(p,v[i])>=meta(p))return;const z=paso(p,v[i],e);if(z!==undefined){v[i]=z;w=1}});   /* una parte terminada ya no se mueve */
      if(w){ps.m[q.id]=v;ch=1;if(q.ps.every((p,i)=>lleva(p,v[i])>=meta(p)))hecha(q)}}
    else{const z=paso(q,ps.m[q.id],e);if(z!==undefined){ps.m[q.id]=z;ch=1;if(lleva(q,z)>=meta(q))hecha(q)}}}
  for(const i of diarias(ps.dy)){if(ps.dn.includes(i))continue;const q=DIA[i],z=paso(q,ps.dm[i],e);if(z===undefined)continue;ps.dm[i]=z;ch=1;if(lleva(q,z)>=meta(q)){ps.dn.push(i);delete ps.dm[i];xp(ps,DXP);lis&&lis.push(q.id)}}
  return ch}
/* abre los premios de los niveles que se acaban de alcanzar (no los entrega). Regresa cuantos */
function premios(ps,now){const n=nivel(ps.x),P=ps.pe||(ps.pe={});let c=0;const ab=(r,l,L)=>(L||[]).forEach(q=>{P[clave(r,l,q)]=cad(q)?now+CAD:0;c++});while(ps.g<n){ps.g++;ab('g',ps.g,GR[ps.g])}if(ps.p)while(ps.gp<n){ps.gp++;ab('p',ps.gp,PG[ps.gp])}return c}
/* limpia un aviso que viene del juego: solo campos conocidos y dentro de lo posible */
const num=(v,a,b)=>{v=Math.floor(+v);return v>=a?Math.min(v,b):a},LIM={
 rc:e=>({p:num(e.p,1,8),d:num(e.d,0,2),m:num(e.m,0,2)}),rq:e=>({d:num(e.d,0,2)}),ru:e=>({n:num(e.n,1,40)}),rh:e=>({n:num(e.n,1,40)}),
 o1:e=>({p:num(e.p,1,8),q:un(e.q),mv:un(e.mv)}),o2:e=>({w:un(e.w),p:num(e.p,1,4),m:num(e.m,1,2)}),oq:()=>({}),ot:e=>({n:num(e.n,1,900)}),
 tz:e=>({w:un(e.w),z:num(e.z,0,4),nd:un(e.nd),mv:un(e.mv)}),tf:e=>({fr:un(e.fr&&e.r)}),tt:e=>({w:un(e.w),d:num(e.d,0,2)}),
 sk:e=>({p:num(e.p,0,60000),v:num(e.v,0,2),w:un(e.w),g:un(e.g)}),fn:e=>({s:num(e.s,0,1),d:num(e.d,0,2),f:un(e.f),w:un(e.w),c:num(e.c,0,2000),a:num(e.a,0,100)}),
 st:e=>({i:num(e.i,0,200),b:un(e.b),s:num(e.s,0,10)}),ci:()=>({}),rg:()=>({}),km:e=>({n:num(e.n,1,40000)}),lp:()=>({}),sp:()=>({}),ct:()=>({}),hz:e=>({n:num(e.n,1,20)}),pu:()=>({}),is:e=>({n:num(e.n,1,900)})};
const limpia=e=>{if(!e||!LIM[e.k])return null;const o=LIM[e.k](e);o.k=e.k;if(e.ok)o.ok=1;if(e.r)o.r=1;if(o.k==='rc'&&o.d===2)o.ok=1;return o};
/* ¿ya no se puede cumplir? (por ejemplo, ya tienes los 20 Rebirth): sale un boton para cobrarla. c = lo que ya tienes */
function imposible(q,v,c){switch(q.id){case'l10':case'l11':return!!c.rbMax;case'i6':return c.faltan<q.n-(v||0);case'i7':return!!c.todo;case'l7':return!!c.armas}return false}
return{S,NV,PRECIO,PER,ACU,MAX,nivel,BOL,GR,PG,CARS,DAN,RUL,CPR,CEX,tipo,G,MIS,POR,DXP,DIA,dia,manana,diarias,meta,lleva,lista,cuenta,avance,nuevo,impulso,xp,hoy,aplica,premios,CAD,cad,clave,estado,vence,reclama,limpia,imposible,TOPE}})();
module.exports=PSR;
