{
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), clone = o => JSON.parse(JSON.stringify(o));
const PAL = ['#e6d9bf', '#d6dbe0', '#ffd2b3', '#c0dcf7', '#b8e6e0', '#f9e7a4', '#f6cde0', '#cfebc2', '#ddd1fb', '#f9c8c3'];
const fmt = n => new Date(n * 864e5).toLocaleDateString('es-AR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const fw = n => new Date(n * 864e5).toLocaleDateString('es-AR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'numeric' }).replace(/-/g, '/');
const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const hot = window.claude?.hot, keep = hot?.data || {};
const U = { zoom: 20, chain: false, sec: '', con: '', q: '', arrows: true, base: true, gsec: null, node: null, link: false, shut: {}, open: null, ...(keep.U || {}) };
let db = null, canSave = false, busy = false, again = false, moving = false, pid = '', gen = 0, subs = [], raw = {}, timer = 0; const idx = {};
// La versión web (store.js) define planStore: base propia con usuarios y roles. Sin ella, usa la base de claude.ai
const web = !!window.planStore, queued = new Set(); let welcome = false, team = null;
const role = () => db?.role ? db.role(pid) : 'dueño', ro = () => welcome || role() === 'lector';
let S, P, undo = [], redo = [], first = true, loaded = false, edited = false;
hot?.snapshot(() => ({ U }));
const con = id => S.contractors.find(c => c.id === id), sec = id => S.sectors.find(s => s.id === id);
const colC = id => id ? PAL[(con(id)?.k || 0) % PAL.length] : '#e9eaeb', colS = id => PAL[(S.sectors.findIndex(s => s.id === id) + 3) % PAL.length];
const full = n => n.t.stages.length > 1 ? n.t.name + ': ' + n.e.name : n.t.name;
const sorted = () => { S.sectors.sort((a, b) => a.o - b.o); S.contractors.sort((a, b) => a.o - b.o); S.tasks.sort((a, b) => a.o - b.o); };
const VIEWS = ['obra', 'planilla', 'ritmo', 'contratistas', 'grafo', 'desvios', 'avisos'], view = () => VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'obra';

let tt; function toast(msg, act) {
  const t = $('t'); t.textContent = ''; t.append(Object.assign(document.createElement('span'), { textContent: msg }));
  if (act) t.append(Object.assign(document.createElement('button'), { textContent: act[0], onclick: () => { t.hidden = true; act[1](); } }));
  t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 9000);
}
const whyTxt = n => { const w = n.why, o = w.id && P.N.get(w.id);
  return { real: 'Inicio real registrado', inicio: 'Empieza con la obra', min: 'Tiene fecha mínima fijada', dep: o && `Espera a ${full(o)} (${sec(o.t.sector).name})`, con: o && `${con(n.e.con)?.name} está ocupado con ${full(o)} (${sec(o.t.sector).name})` }[w.k]; };

function change(fn, after) {
  if (!loaded) return;
  if (ro()) { render(); return toast(welcome ? 'Primero creá una obra.' : 'En esta obra tenés permiso solo para ver.'); }
  const before = JSON.stringify(S), old = P; fn(); prune(S); sorted();
  const np = plan(S);
  if (!np) { S = JSON.parse(before); P = plan(S); render(); return toast('No se puede: esas tareas quedarían esperándose una a la otra.'); }
  if (JSON.stringify(S) === before) return render();
  P = np; undo.push(before); if (undo.length > 60) undo.shift(); redo = []; edited = true;
  let mv = 0; for (const n of np.N.values()) { const x = old.N.get(n.id); if (x && (x.a !== n.a || x.z !== n.z)) mv++; }
  render(); save();
  const extra = after?.(), df = np.end - old.end;
  if (mv || extra) toast([extra, mv && (mv === 1 ? 'Se movió 1 subtarea.' : `Se movieron ${mv} subtareas.`), mv && (df ? `Fin de obra: ${fmt(np.end)} (${df > 0 ? '+' : '−'}${pl(Math.abs(df), 'día', 'días')}).` : 'El fin de obra no cambia.')].filter(Boolean).join(' '), ['Deshacer', () => step(undo, redo)]);
}
function step(a, b) { if (!a.length || ro()) return; b.push(JSON.stringify(S)); S = JSON.parse(a.pop()); P = plan(S); render(); save(); }

/* ---------- vistas ---------- */
// Tras editar un campo se espera a que el foco o el clic lleguen a destino antes de redibujar
let down = false, defer = false, pend = false;
const flush = () => setTimeout(() => { if (pend && !down) render(); });
addEventListener('pointerdown', () => down = true, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { down = false; flush(); }, true);
function render() {
  if (defer) { pend = true; return; } pend = false;
  const v = view(); document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('ti').textContent = S.obra.name; $('fin').textContent = S.tasks.length ? fmt(P.end) + ' ' + D.iso(P.end).slice(0, 4) : 'sin tareas';
  $('un').disabled = !undo.length; $('re').disabled = !redo.length;
  const na = notices().length; document.querySelector('nav a[href="#avisos"]').textContent = na ? `Avisos (${na})` : 'Avisos';
  const now = D.today();
  $('now').innerHTML = S.sectors.map(s => { const ns = [...P.N.values()].filter(n => n.t.sector === s.id); if (!ns.length) return '';
    const cur = ns.filter(n => n.e.state !== 'fin' && n.a <= now && n.z >= now), nx = ns.filter(n => n.a > now && n.e.state !== 'fin').sort((a, b) => a.a - b.a)[0];
    return `<div><b>${esc(s.name)}</b><span>${cur.length ? 'Hoy: ' + esc(cur.map(full).join(', ')) : nx ? `Sigue ${esc(full(nx))}, ${fmt(nx.a)}` : ns.every(n => n.e.state === 'fin') ? 'Terminado' : 'Con subtareas vencidas'}</span></div>`; }).join('');
  document.body.classList.toggle('po', !!U.open); document.body.classList.toggle('tk', !!P.N.get(U.open)); bar(v); ({ obra: gantt, planilla: sheet, ritmo: rhythm, contratistas: crews, grafo: graph, desvios: drifts, avisos: notes })[v](); panel();
}
const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
const late = () => [...P.N.values()].filter(n => (n.e.state === 'pend' && n.a < D.today()) || (n.e.state === 'curso' && n.z < D.today()));
function bar(v) {
  const zc = U.wk ? 'sem' : '' + U.zoom, zoom = `<select id="zoom" aria-label="Escala">${opt('sem', 'Ver una semana', zc)}${opt('34', 'Días amplios', zc)}${opt('20', 'Días compactos', zc)}${opt('6', 'Meses', zc)}</select>` + (U.wk ? '<button data-a="wkp" aria-label="Semana anterior">‹</button><button data-a="hoy">Esta semana</button><button data-a="wkn" aria-label="Semana siguiente">›</button>' : '<button data-a="wk">Ampliar esta semana</button><button data-a="hoy">Ir a hoy</button>');
  const secs = (id, all) => `<select id="${id}" aria-label="Etapa">${all ? opt('', 'Todas las etapas', U.sec) : ''}${S.sectors.map(s => opt(s.id, s.name, id === 'gsec' ? U.gsec : U.sec)).join('')}${all ? '' : opt('', 'Toda la obra', U.gsec)}</select>`;
  const niv = `<label class="c"><input type="checkbox" id="niv"${S.obra.nivelar ? ' checked' : ''}>Evitar superposición de contratistas</label>`, l = late().length;
  const h = { obra: secs('sec', 1) + `<select id="con" aria-label="Contratista">${opt('', 'Todos los contratistas', U.con)}${S.contractors.map(c => opt(c.id, c.name, U.con)).join('')}</select><input type="search" id="q" placeholder="Buscar tarea" aria-label="Buscar tarea" value="${esc(U.q)}">` + zoom + `<label class="c"><input type="checkbox" id="arrows"${U.arrows ? ' checked' : ''}>Flechas</label>` + (S.obra.base ? `<label class="c"><input type="checkbox" id="base"${U.base ? ' checked' : ''}>Plan original</label>` : '') + niv + (l ? `<button data-a="late">Reprogramar ${pl(l, 'atrasada', 'atrasadas')}</button>` : ''),
    ritmo: `<select id="rk" aria-label="Línea destacada">${opt('', 'Todas las líneas', U.rk || '')}${pace(S, P).lines.map(l => opt(l.k, full(l.n), U.rk)).join('')}</select>` + zoom + niv,
    contratistas: zoom + niv + '<button data-a="newc">Agregar contratista</button>', grafo: secs('gsec'), planilla: secs('sec', 1) + `<input type="search" id="q" placeholder="Buscar tarea" aria-label="Buscar tarea" value="${esc(U.q)}"><label class="c"><input type="checkbox" id="chain"${U.chain ? ' checked' : ''}>Cada tarea nueva espera a la anterior</label><button data-cs="">Copiar tareas entre etapas</button><button data-a="news">Agregar etapa</button>`, desvios: S.obra.base ? '<button data-a="cpd">Copiar resumen</button><button data-a="base">Reemplazar plan original</button>' : '', avisos: '' }[v];
  const f = document.activeElement?.id; if ($('bar')._h !== h && f !== 'q') { $('bar').innerHTML = h; $('bar')._h = h; if (f && f !== 'v') $(f)?.focus(); }
  $('bar').hidden = !h; $('bar').style.display = h ? '' : 'none';
  $('hint').textContent = { obra: 'Arrastrá una barra para moverla o su borde derecho para cambiar la duración. Línea roja inferior: subtarea que define el fin de obra. Borde punteado: contratista superpuesto.' + (S.obra.base && U.base ? ' Línea gris: plan original.' : ''), desvios: 'Diferencias en días hábiles. Tocá una subtarea para anotar el motivo.', ritmo: 'Cada línea es una subtarea que baja de etapa en etapa. Más inclinada hacia la derecha: más lenta. Tocá una línea para destacarla.', contratistas: 'Tocá el nombre para editar el contratista. El color de cada barra indica la etapa.', grafo: 'Cada fila es una tarea y cada bloque una subtarea. Borde rojo: cadena que define el fin de obra.', planilla: 'Editá directo en la fila. Enter baja a la siguiente. Para cargar muchas, pegá una lista o columnas de Excel (nombre, días, contratista) en “Agregar tarea”.', avisos: '' }[v];
}
const colW = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--L'));
const monday = n => n - (D.wd(n) + 6) % 7;
function frame(rowsHtml, title, H, svg = '') {
  const z0 = U.zoom; if (U.wk) U.zoom = Math.max(60, Math.floor(($('v').clientWidth - colW()) / 7)); // la semana ocupa todo el ancho
  const z = U.zoom, a0 = D.p(S.obra.start) - 5, a1 = Math.max(P.end + 21, D.today() + 14, a0 + 90, a0 + Math.ceil($('v').clientWidth / U.zoom)), X = n => (n - a0) * z; let hd = '', off = '';
  for (let n = a0; n <= a1; n++) { const dt = new Date(n * 864e5), d = dt.getUTCDate();
    if ((d === 1 || n === a0) && !(n === a0 && d > 22)) hd += `<i class="m" style="left:${X(n)}px">${dt.toLocaleDateString('es-AR', { timeZone: 'UTC', month: z < 10 ? 'short' : 'long' })}${n === a0 || dt.getUTCMonth() === 0 ? ' ' + dt.getUTCFullYear() : ''}</i>`;
    if (z > 10) { const w = D.wd(n), td = n === D.today(); hd += `<i class="n${P.cal.work(n) ? '' : ' we'}${td ? ' td' : ''}" style="left:${X(n)}px;width:${z}px"${td ? ' title="Hoy"' : ''}><b>${(z > 85 ? ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] : z > 30 ? ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'] : 'DLMMJVS')[w]}</b>${d}</i>`; }
    if (!P.cal.work(n) && n > a0) off += `<div class="off" style="left:calc(var(--L) + ${X(n)}px);width:${z}px"></div>`; }
  const t = D.today(); if (z < 10) hd += `<i class="t" style="left:${X(t) + z / 2}px">Hoy</i>`;
  const v = $('v'), sl = v.scrollLeft, stp = v.scrollTop;
  v.innerHTML = `<div class="g" style="width:calc(var(--L) + ${X(a1)}px)"><div class="hd"><div class="cor">${title}</div><div class="d">${hd}</div></div>${off}<div class="gl" style="background:${z > 10 ? `repeating-linear-gradient(to right,var(--line) 0 1px,transparent 1px ${z}px),` : ''}repeating-linear-gradient(to right,var(--gw) 0 1px,transparent 1px ${7 * z}px) ${X(a0 + (8 - D.wd(a0)) % 7)}px 0"></div><div class="hoy" style="left:calc(var(--L) + ${X(t) + z / 2}px)"></div>${rowsHtml(X)}${svg ? svg(X, X(a1)) : ''}</div>`;
  v.scrollTop = stp; v.scrollLeft = first ? (U.wk ? X(monday(t)) : X(t) - 160) : U.wk && z !== z0 ? X(monday(Math.round(sl / z0) + a0 + 3)) : sl * z / z0; first = false;
}
const barH = (n, X, lab, color, top) => `<button class="b${n.crit ? ' cr' : ''}${n.e.state === 'fin' ? ' dn' : ''}${n.conf || n.viol ? ' cf' : ''}${U.open === n.id ? ' sel' : ''}" data-e="${esc(n.id)}" style="left:${X(n.a)}px;width:${(n.z - n.a + 1) * U.zoom - 2}px;background:${color}${top !== undefined ? `;top:${top}px` : ''}" title="${esc(`${full(n)} · ${sec(n.t.sector).name} · ${con(n.e.con)?.name || 'sin contratista'}\n${fw(n.a)} al ${fw(n.z)} (${pl(n.e.dur, 'día hábil', 'días hábiles')})\n${whyTxt(n)}`)}"><span class="bl">${n.e.state === 'fin' ? '✓ ' : ''}${esc(lab)}</span><u></u></button>`;
function gantt() {
  if (!S.tasks.length) { $('v').innerHTML = '<div class="em"><h2>Todavía no hay tareas</h2><p>Agregá la primera y dividila en subtareas si otro gremio trabaja en el medio.</p><button class="pri" data-a="plan">Cargar en la planilla</button> <button data-a="new">Agregar una tarea</button></div>'; return; }
  const pos = new Map(), q = U.q.trim().toLowerCase(); let y = 0;
  const rows = X => S.sectors.filter(s => !U.sec || s.id === U.sec).map(s => {
    const ts = S.tasks.filter(t => t.sector === s.id && (!U.con || t.stages.some(e => e.con === U.con)) && (!q || (t.name + ' ' + t.stages.map(e => e.name).join(' ')).toLowerCase().includes(q)));
    if (!ts.length && (q || U.con)) return '';
    const ns = ts.flatMap(t => t.stages.map(e => P.N.get(e.id))); y += 44;
    const a = Math.min(...ns.map(n => n.a)), b = Math.max(...ns.map(n => n.z));
    return `<div class="row s" style="height:44px"><div class="nmw"><button class="nm" data-s="${esc(s.id)}" aria-expanded="${!U.shut[s.id]}">${U.shut[s.id] ? '▸' : '▾'} ${esc(s.name)}</button><button class="pls" data-nt="${esc(s.id)}" title="Agregar tarea" aria-label="Agregar tarea en ${esc(s.name)}">+</button></div><div class="tl">${ns.length ? `<div class="sum" style="left:${X(a)}px;width:${(b - a + 1) * U.zoom}px"></div>` : ''}</div></div>` +
      (U.shut[s.id] ? '' : ts.map(t => { const ln = [], at = new Map(); // las que coinciden en fechas van en renglones distintos
        for (const n of t.stages.map(e => P.N.get(e.id)).sort((a, b) => a.st - b.st || a.i - b.i)) { let l = ln.findIndex(e => e <= n.st); if (l < 0) l = ln.length; ln[l] = n.en; at.set(n.id, l * 36); pos.set(n.id, y + 22 + l * 36); }
        const rh = 44 + (ln.length - 1) * 36; y += rh;
        return `<div class="row" style="height:${rh}px"><button class="nm" data-e="${esc(t.stages[0].id)}">${esc(t.name)}</button><div class="tl">${t.stages.map(e => barH(P.N.get(e.id), X, (t.stages.length > 1 ? e.name : t.name) + (U.zoom > 85 && e.con ? ' · ' + con(e.con).name : ''), colC(e.con), 8 + at.get(e.id)) + (U.base && S.obra.base && e.base ? `<div class="bs" style="top:${38 + at.get(e.id)}px;left:${X(D.p(e.base[0]))}px;width:${(D.p(e.base[1]) - D.p(e.base[0]) + 1) * U.zoom - 2}px"></div>` : '')).join('')}</div></div>`; }).join('')); }).join('');
  const svg = (X, w) => { if (!U.arrows) return ''; let d = '';
    const own = new Set(U.open && P.N.get(U.open) ? P.N.get(U.open).t.stages.map(e => e.id) : []);
    for (const n of P.N.values()) for (const p of n.preds) if (!p.seq && !p.inh) for (const id of p.on) { const m = P.N.get(id), y1 = pos.get(id), y2 = pos.get(n.id); if (y1 === undefined || y2 === undefined) continue;
      const x1 = p.type === 'SS' ? X(m.a) + 2 : X(m.z + 1) - 2, x2 = p.type === 'FF' ? X(n.z + 1) - 4 : X(n.a) + 4, s = y2 > y1 ? 1 : -1, yb = y2 - s * 14, xm = Math.min(x1 + 5, x2);
      d += `<path marker-end="url(#fl)" class="${own.has(id) || own.has(n.id) ? 'h' : ''}" d="M${x1} ${y1}H${xm}V${yb - s * 4}H${x2}V${yb}"/>`; }
    return `<svg class="ar" style="left:var(--L);top:var(--H)" width="${w}" height="${y}"><defs><marker id="fl" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L6 3L0 6z" style="fill:var(--ink);stroke:none"/></marker></defs>${d}</svg>`; };
  frame(rows, 'Tarea', 0, svg);
}
function rhythm() {
  const { lines, crews: cr, waits } = pace(S, P);
  if (!lines.length) { $('v').innerHTML = '<div class="em"><h2>Todavía no hay ritmo para comparar</h2><p>Hace falta que una misma tarea, con el mismo nombre, esté en dos etapas o más. La forma rápida es duplicar una etapa desde Ajustes.</p><button data-a="cfgo">Ir a Ajustes</button></div>'; return; }
  const ss = S.sectors.filter(s => lines.some(l => l.by.has(s.id))), RH = 132, hl = lines.some(l => l.k === U.rk) ? U.rk : '', was = first;
  const rows = () => ss.map(s => `<div class="row" style="height:${RH}px"><button class="nm rs" data-rs="${esc(s.id)}">${esc(s.name)}</button><div class="tl"></div></div>`).join('');
  const svg = (X, w) => { const ln = []; let out = '', tx = '';
    for (const l of lines) { const col = colC(l.n.e.con), no = hl && hl !== l.k ? ' class="no"' : '', nm = full(l.n); let d = '', con = '', prev = null, tip = '', lab = null;
      ss.forEach((s, i) => { const ns = l.by.get(s.id); if (!ns) return; const a = Math.min(...ns.map(n => n.a)), z = Math.max(...ns.map(n => n.z)), y1 = i * RH + 10, y2 = (i + 1) * RH - 10, x1 = X(a), x2 = X(z + 1);
        d += `M${x1} ${y1}L${x2} ${y2}`; if (prev) con += `M${prev[0]} ${prev[1]}L${x1} ${y1}`; prev = [x2, y2]; tip += `\n${s.name}: ${fmt(a)} al ${fmt(z)}`; lab = lab || [x1, y1, x2, y2]; });
      const wd = nm.length * 7.2 + 12; let j = 0, x; for (; j < 6; j++) { x = lab[0] + (lab[2] - lab[0]) * ((j * 18 + 9) / (RH - 20)) + 8; if (!(ln[j] > x)) break; } j = Math.min(j, 5); ln[j] = x + wd;
      out += `<g role="button" tabindex="0" data-r="${esc(l.k)}"${no} style="--c:${col}"><title>${esc(nm + tip)}</title><path class="hit" d="${d}"/><path class="cn" d="${con}"/><path d="${d}" stroke-width="${hl === l.k ? 9 : 6}"/></g>`;
      tx += `<text${no} x="${x}" y="${lab[1] + j * 18 + 14}">${esc(nm)}</text>`; }
    return `<svg class="rt" style="left:var(--L);top:var(--H)" width="${w}" height="${ss.length * RH}">${out}${tx}</svg>`; };
  frame(rows, 'Etapa', 0, svg);
  if (was) $('v').scrollLeft = (Math.min(...lines.flatMap(l => [...l.by.values()].flat().map(n => n.a))) - D.p(S.obra.start) + 4) * U.zoom;
  const nf = x => x.toLocaleString('es-AR', { maximumFractionDigits: 1 }), mx = cr[0]?.days || 1, tie = cr.filter(c => c.days === mx);
  $('v').insertAdjacentHTML('beforeend', `<div class="ra">${cr.length ? `<section><h2>${esc(tie.map(c => c.c.name).join(' y '))} ${tie.length > 1 ? 'marcan' : 'marca'} el ritmo</h2><p>Días hábiles de trabajo que necesita cada contratista por etapa, repartidos entre sus frentes. El más lento limita cada cuánto se puede terminar una etapa.</p>${cr.map(c => `<button class="rb" data-c="${esc(c.c.id)}"><span>${esc(c.c.name)}</span><i style="width:${c.days / mx * 100}%;background:${colC(c.c.id)}"></i><b>${nf(c.days)}</b></button>`).join('')}</section>` : ''}<section><h2>${waits.length ? 'Dónde queda esperando la etapa' : 'Ninguna etapa queda esperando'}</h2><p>Días hábiles entre que una subtarea ya podía empezar y que empieza.</p>${waits.length ? `<table><thead><tr><th>Subtarea</th>${ss.map(s => `<th>${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${waits.slice(0, 8).map(w => `<tr><td>${esc(full(w.n))}</td>${ss.map(s => { const v = w.by.get(s.id); return `<td${v && v === Math.max(...w.by.values()) && v > Math.min(...w.by.values()) ? ' class="mxw"' : ''}>${v ?? ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table>` : ''}</section></div>`);
}
function crews() {
  frame(X => S.contractors.map(c => {
    const ns = (P.use.get(c.id) || []).slice().sort((a, b) => a.st - b.st), ln = [];
    const bars = ns.map(n => { let l = ln.findIndex(e => e <= n.st); if (l < 0) l = ln.length; ln[l] = n.en; return barH(n, X, `${sec(n.t.sector).name} · ${full(n)}`, colS(n.t.sector), 10 + l * 34); }).join('');
    let idle = 0, e = ns[0]?.en; for (const n of ns) { if (n.st > e) idle += n.st - e; e = Math.max(e, n.en); }
    const cf = ns.filter(n => n.conf).length;
    return `<div class="row" style="height:${Math.max(64, ln.length * 34 + 14)}px"><button class="nm" data-c="${esc(c.id)}"><span>${esc(c.name)}<small>${pl(+c.cap || 1, 'frente', 'frentes')}${cf ? `, <span class="ur">${cf} en conflicto</span>` : idle ? `, ${pl(idle, 'día', 'días')} sin trabajo` : ''}</small></span></button><div class="tl">${bars}</div></div>`; }).join('') || '<p class="em">Agregá tu primer contratista.</p>', 'Contratista');
}
function graph() {
  if (U.gsec === null || (U.gsec && !sec(U.gsec))) { U.gsec = (S.sectors[1] || S.sectors[0])?.id || ''; $('bar')._h = 0; bar('grafo'); }
  const vis = new Set(S.tasks.filter(t => !U.gsec || t.sector === U.gsec).flatMap(t => t.stages.map(e => e.id)));
  for (const id of [...vis]) for (const p of P.N.get(id).preds) for (const o of p.on) P.N.get(o).t.stages.forEach(e => vis.add(e.id));
  if (!vis.size) { $('v').innerHTML = '<p class="em">Esta etapa todavía no tiene tareas.</p>'; return; }
  if (!vis.has(U.node)) U.node = null;
  const dep = new Map(), dp = id => { if (dep.has(id)) return dep.get(id); const r = Math.max(-1, ...P.N.get(id).preds.flatMap(p => p.on).filter(x => vis.has(x)).map(dp)) + 1; dep.set(id, r); return r; };
  vis.forEach(dp);
  const W = 178, BW = 142, H = 66, xy = new Map(); let y = 14, lab = '', mx = 0;
  for (const s of S.sectors) { const ts = S.tasks.filter(t => t.sector === s.id && t.stages.some(e => vis.has(e.id))).sort((a, b) => dep.get(a.stages[0].id) - dep.get(b.stages[0].id)); if (!ts.length) continue;
    lab += `<text class="sc" x="16" y="${y + 20}">${esc(s.name)}</text>`; y += 34;
    for (const t of ts) { const at = {}; t.stages.forEach(e => { const d = dep.get(e.id), x = 16 + d * W, l = at[d] = (at[d] ?? -1) + 1; mx = Math.max(mx, x); xy.set(e.id, [x, y + l * H]); }); y += H * (1 + Math.max(...Object.values(at))); } y += 12; }
  const sel = U.node, up = sel && reach(P, sel, 'up'), dn = sel && reach(P, sel, 'down'), on = id => !sel || id === sel || up.has(id) || dn.has(id);
  let ed = '';
  for (const id of vis) for (const p of P.N.get(id).preds) for (const o of p.on) if (xy.has(o)) { const [a, b] = xy.get(o), [c, d] = xy.get(id), x1 = a + BW, y1 = b + 23, y2 = d + 23, k = Math.max(24, (c - x1) / 2), cr = P.N.get(id).crit && P.N.get(o).crit && P.N.get(id).why.id === o;
    ed += `<path class="${p.seq ? 'seq' : ''}${cr ? ' cr' : ''}${on(o) && on(id) ? '' : ' no'}"${p.seq ? '' : ' marker-end="url(#gf)"'} d="M${x1} ${y1}C${x1 + k} ${y1} ${c - k} ${y2} ${c - 2} ${y2}"/>`; }
  const cut = s => s.length > 18 ? s.slice(0, 17) + '…' : s;
  const nd = [...vis].map(id => { const n = P.N.get(id), [x, yy] = xy.get(id), one = n.t.stages.length < 2;
    return `<g role="button" tabindex="0" data-n="${esc(id)}" class="${n.crit ? 'cr' : ''}${id === sel ? ' sel' : ''}${on(id) ? '' : ' no'}" transform="translate(${x} ${yy})"><title>${esc(full(n))}</title><rect width="${BW}" height="46" rx="6" fill="${colC(n.e.con)}"/><text x="9" y="19">${esc(cut(n.t.name))}</text><text class="sub" x="9" y="37">${esc(cut(one ? fmt(n.a) + ' al ' + fmt(n.z) : n.e.name))}</text></g>`; }).join('');
  const n = sel && P.N.get(sel), v = $('v'), sl = v.scrollLeft, st = v.scrollTop;
  v.innerHTML = `<div id="gi">${U.link ? `<p><b>¿Qué subtarea tiene que esperar a ${esc(full(n))}?</b> Tocala en el grafo.</p><button data-a="nolink">Cancelar</button>` : n ? `<p><b>${esc(full(n))}</b>, ${fmt(n.a)} al ${fmt(n.z)}. ${esc(whyTxt(n))}. Dependen de ella ${pl(dn.size, 'subtarea', 'subtareas')} en toda la obra.</p><button data-a="editn">Editar</button><button data-a="link">Conectar con otra</button>` : '<p>Tocá una subtarea para ver qué espera y qué frena.</p>'}</div><svg class="gr" width="${mx + W + 16}" height="${y + 20}"><defs><marker id="gf" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" style="fill:var(--mut);stroke:none"/></marker></defs>${lab}${ed}${nd}</svg>`;
  v.scrollLeft = sl; v.scrollTop = st;
}
/* Desvíos: plan original contra fechas reales y previstas */
const sg = d => d > 0 ? '+' + d : d < 0 ? '−' + -d : '0', dh = d => pl(Math.abs(d), 'día hábil', 'días hábiles');
const verdict = dz => dz > 0 ? `La obra termina ${dh(dz)} más tarde` : dz < 0 ? `La obra termina ${dh(dz)} antes` : 'La obra termina en la fecha original';
const cause = ({ n, ds, own }) => [own && `Duración: ${sg(own)}${n.e.mot ? ` (${n.e.mot})` : ''}`, ds && (n.e.fix ? `Empezó ${dh(ds)} ${ds > 0 ? 'después' : 'antes'}` : whyTxt(n)), !own && n.e.mot].filter(Boolean).join('. ');
function drifts() {
  const R = drift(S, P);
  if (!R) { $('v').innerHTML = `<div class="em"><h2>Guardá el plan original</h2><p>Se toma una foto de las fechas actuales. A partir de ahí vas a ver cuánto se corre cada subtarea y por qué.</p><button class="pri" data-a="base"${S.tasks.length ? '' : ' disabled'}>Guardar plan original</button></div>`; return; }
  const lo = Math.min(...R.secs.flatMap(s => [s.a, s.a0])), hi = Math.max(...R.secs.flatMap(s => [s.z, s.z0])) + 1, W = (a, z) => `margin-left:${(a - lo) / (hi - lo) * 100}%;width:${(z - a + 1) / (hi - lo) * 100}%`;
  const mv = R.rows.filter(r => r.dz || r.ds || r.own).sort((a, b) => a.n.st - b.n.st), own = mv.filter(r => r.own > 0).sort((a, b) => b.own - a.own), mx = own[0]?.own || 1;
  const cls = d => d > 0 ? ' class="mxw"' : '';
  $('v').innerHTML = `<div class="dv"><section class="w"><h2>${verdict(R.dz)}</h2><p>Original: ${fmt(D.p(S.obra.base.end))}. Ahora: ${fmt(P.end)}. Plan original guardado con fecha ${fmt(D.p(S.obra.base.d))}.${R.added.length ? ` Se ${R.added.length === 1 ? 'agregó 1 subtarea' : `agregaron ${R.added.length} subtareas`} después.` : ''}${R.gone ? ` Se ${R.gone === 1 ? 'eliminó 1 subtarea' : `eliminaron ${R.gone} subtareas`} del plan.` : ''}</p>
    ${R.secs.map(s => `<div class="sx"><b>${esc(s.s.name)}</b><div><i class="o" style="${W(s.a0, s.z0)}"></i><i style="${W(s.a, s.z)}"></i></div><span>${fmt(s.z0)} → ${fmt(s.z)}</span><b${cls(s.dz)}>${sg(s.dz)}</b></div>`).join('')}<p class="k"><i class="o"></i>Original <i></i>Actual</p></section>
    <section><h2>${own.length ? 'Dónde se originaron los atrasos' : 'Ninguna subtarea duró más de lo previsto'}</h2>${own.length ? `<p>Subtareas que duran más días que en el plan original. No todas corren el fin de obra.</p>${own.map(r => `<button class="ow" data-e="${esc(r.n.id)}"><span><b>${esc(full(r.n))}</b>, ${esc(sec(r.n.t.sector).name)}<small>${esc([con(r.n.e.con)?.name, r.n.e.mot || 'Sin motivo anotado'].filter(Boolean).join('. '))}</small></span><i style="width:${r.own / mx * 100}%"></i><b class="mxw">${sg(r.own)}</b></button>`).join('')}` : ''}</section>
    <section><h2>${mv.length ? pl(mv.length, 'subtarea cambió', 'subtareas cambiaron') : 'Todo sigue como en el plan original'}</h2>${mv.length ? `<p>Fecha de fin de cada una. ✓ indica fecha real; el resto es lo previsto hoy.</p><table><thead><tr><th>Subtarea</th><th>Original</th><th>Actual</th><th>Días</th></tr></thead><tbody>${mv.map(r => `<tr><td><button class="tx" data-e="${esc(r.n.id)}">${esc(full(r.n))}, ${esc(sec(r.n.t.sector).name)}</button><small>${esc(cause(r))}</small></td><td>${fmt(D.p(r.n.e.base[1]))}</td><td>${r.n.e.state === 'fin' ? '✓ ' : ''}${fmt(r.n.z)}</td><td${cls(r.dz)}>${sg(r.dz)}</td></tr>`).join('')}</tbody></table>` : ''}</section></div>`;
}
function driftText() {
  const R = drift(S, P), own = R.rows.filter(r => r.own > 0).sort((a, b) => b.own - a.own);
  return `${S.obra.name}: ${verdict(R.dz).toLowerCase()} (original ${fmt(D.p(S.obra.base.end))}, ahora ${fmt(P.end)}).\n\nPor etapa:\n` + R.secs.map(s => `- ${s.s.name}: ${fmt(s.z0)} → ${fmt(s.z)} (${sg(s.dz)})`).join('\n') + (own.length ? '\n\nSubtareas que duran más de lo previsto:\n' + own.map(r => `- ${full(r.n)}, ${sec(r.n.t.sector).name}: ${sg(r.own)}${r.n.e.mot ? `, ${r.n.e.mot}` : ''}`).join('\n') : '');
}
/* ---------- planilla: carga rápida ---------- */
const newCon = () => { const id = uid('c'); S.contractors.push({ id, name: 'Contratista nuevo', cap: 1, prev: 3, tel: '', k: S.contractors.length, o: 1 + Math.max(0, ...S.contractors.map(c => c.o)) }); return id; };
const conOpts = cur => opt('', 'Sin asignar', cur) + S.contractors.map(c => opt(c.id, c.name, cur)).join('') + opt('+', 'Nuevo contratista…');
const stOpts = cur => opt('pend', 'Pendiente', cur) + opt('curso', 'En curso', cur) + opt('fin', 'Terminada', cur);
const refocus = id => { const e = id && $(id); if (!e) return; e.focus({ preventScroll: true }); if (/^(text|number|)$/.test(e.getAttribute('type') || '')) e.select?.(); };
function sheet() {
  const v = $('v'), a = document.activeElement, fid = v.contains(a) && a.id, draft = {}, q = U.q.trim().toLowerCase(), sl = v.scrollLeft, st = v.scrollTop;
  v.querySelectorAll('.qa input').forEach(i => draft[i.id] = i.value);
  const lo = Math.min(D.p(S.obra.start), ...[...P.N.values()].map(n => n.a)), span = P.end - lo + 1, small = P.N.size > 150;
  const bar1 = (a, z, c) => `<small>${fmt(a)} al ${fmt(z)}</small><div class="cr1"><i style="left:${(a - lo) / span * 100}%;width:${(z - a + 1) / span * 100}%;background:${c}"></i></div>`;
  const cells = (n, t) => { const e = n.e, k = x => `g_${x}-${esc(e.id)}`;
    return `<td>${inp(k('ed'), e.dur, 'type="number" min="1" max="500" data-k="d" aria-label="Días hábiles"')}</td><td><select class="cs" id="${k('ec')}" aria-label="Contratista" style="background:${colC(e.con)}">${conOpts(e.con)}</select></td><td><div class="dl">${n.i ? `<label class="c sq" title="Destildá para hacerla en paralelo"><input type="checkbox" id="${k('pr')}"${e.par ? '' : ' checked'}>Tras la anterior</label>` : ''}${e.deps.map((d, i) => { const m = P.N.get(d.on) || P.N.get(S.tasks.find(x => x.id === d.on)?.stages[0].id), nm = d.on[0] === 's' ? sec(d.on).name : (d.on[0] === 't' ? m.t.name : full(m)) + (m.t.sector !== t.sector ? ` (${sec(m.t.sector).name})` : ''); return `<span class="chip" title="${esc(tname(d.on))}">${d.type === 'SS' ? 'Con ' : d.type === 'FF' ? 'Fin con ' : ''}${esc(nm)}${d.lag ? ` ${d.lag > 0 ? '+' : '−'}${Math.abs(d.lag)} d` : ''}<button data-dx="${i}-${esc(e.id)}" aria-label="Quitar ${esc(nm)}">×</button></span>`; }).join('')}${small ? `<button data-e="${esc(e.id)}">Agregar</button>` : `<select id="${k('da')}" aria-label="Agregar dependencia">${depOpts(t, e)}</select>`}</div></td><td>${bar1(n.a, n.z, colC(e.con))}</td><td><select id="${k('es')}" aria-label="Estado">${stOpts(e.state)}</select></td>`; };
  v.innerHTML = `<div class="pl"><table><colgroup><col style="width:24%"><col style="width:76px"><col style="width:15%"><col><col style="width:150px"><col style="width:122px"><col style="width:210px"></colgroup><thead><tr><th>Tarea</th><th>Días</th><th>Contratista</th><th>Espera a</th><th>Fechas</th><th>Estado</th><th></th></tr></thead><tbody>${S.sectors.filter(s => !U.sec || s.id === U.sec).map(s => {
    const all = S.tasks.filter(t => t.sector === s.id), ts = all.filter(t => !q || (t.name + ' ' + t.stages.map(e => e.name).join(' ')).toLowerCase().includes(q)), id = esc(s.id);
    return `<tr class="eh"><td colspan="3">${inp('g_sn-' + id, s.name, 'aria-label="Nombre de la etapa"')}</td><td colspan="4"><div class="bt">${all.length ? `<button data-cs="${id}">Copiar tareas a otra etapa</button>` : ''}<button data-ds="${id}">Duplicar etapa</button><button data-xs="${id}" aria-label="Eliminar etapa ${esc(s.name)}">×</button></div></td></tr>` +
      ts.map(t => { const ns = t.stages.map(e => P.N.get(e.id)), one = ns.length < 2, ti = esc(t.id), act = `<td><button data-as="${ti}" title="Agregar subtarea">+ Subtarea</button> <button data-e="${esc(t.stages[0].id)}">Abrir</button> <button data-xt="${ti}" aria-label="Eliminar ${esc(t.name)}">×</button></td>`, nm = `<td>${inp('g_tn-' + ti, t.name, 'data-k="n" aria-label="Tarea"')}</td>`;
        return one ? `<tr class="tk">${nm}${cells(ns[0], t)}${act}</tr>` : `<tr class="tk">${nm}<td colspan="3"><small>${ns.length} subtareas, ${ns.reduce((a, n) => a + n.e.dur, 0)} días de trabajo</small></td><td>${bar1(Math.min(...ns.map(n => n.a)), Math.max(...ns.map(n => n.z)), 'var(--k9)')}</td><td></td>${act}</tr>` + ns.map(n => `<tr class="su"><td>${inp('g_en-' + esc(n.id), n.e.name, 'data-k="n" aria-label="Subtarea"')}</td>${cells(n, t)}<td><button data-e="${esc(n.id)}">Abrir</button> <button data-ex="${esc(n.id)}" aria-label="Eliminar ${esc(n.e.name)}">×</button></td></tr>`).join(''); }).join('') +
      `<tr class="qa"><td colspan="7"><input id="qa-${id}" data-qa="${id}" placeholder="Agregar tarea: nombre, días, contratista" aria-label="Agregar tarea en ${esc(s.name)}" autocomplete="off"></td></tr>`; }).join('')}</tbody></table></div>`;
  for (const k in draft) if ($(k)) $(k).value = draft[k];
  v.scrollLeft = sl; v.scrollTop = st; if (fid) { refocus(fid); if (draft[fid]) $(fid).setSelectionRange(draft[fid].length, draft[fid].length); }
}
function quickAdd(inputEl, text) {
  const sid = inputEl.dataset.qa, lines = text.split(/\r?\n/).filter(x => x.trim()); if (!lines.length) return; inputEl.value = '';
  const today = D.today(), min = D.p(S.obra.start) < today ? D.iso(today) : ''; let n = 0;
  change(() => { n = addLines(S, sid, lines.join('\n'), U.chain, uid, min); }, () => n > 1 ? `Se agregaron ${n} tareas.` : ''); $('qa-' + sid)?.scrollIntoView({ block: 'nearest' });
}
const focusAdd = () => { const i = document.querySelector('.qa input'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } else ACT.news(); };
function addSub(tid) { const id = uid('e'); U.fold = false;
  change(() => { const t = S.tasks.find(t => t.id === tid), l = t.stages.at(-1); if (/^(Etapa|Subtarea) 1$/.test(t.stages[0].name)) t.stages[0].name = 'Subtarea 1'; t.stages.push({ id, name: 'Subtarea ' + (t.stages.length + 1), dur: 3, con: l.con, state: 'pend', deps: [] }); if (U.open && U.open !== 'cfg' && P.N.get(U.open)?.t.id === tid) U.open = id; });
  refocus((view() === 'planilla' && !U.open ? 'g_en-' : 'en-') + id); }
/* copiar tareas entre etapas */
function copyFrom(sid, tid) { const t = S.tasks.find(t => t.id === tid), src = t ? t.sector : sid || U.sec || S.sectors.find(s => S.tasks.some(t => t.sector === s.id))?.id || ''; U.cp = { src, ids: t ? [tid] : S.tasks.filter(t => t.sector === src).map(t => t.id), to: [], skip: true }; open('copiar'); }
function docopy() { const q = U.cp, ids = q.ids, to = q.to.filter(sec); if (!ids.length || !to.length) return toast(ids.length ? 'Elegí a qué etapa copiarlas.' : 'Elegí al menos una tarea.'); let r;
  change(() => { r = copyTasks(S, ids, to, q.skip, uid); U.open = null; });
  if (r) toast([r.n ? (r.n === 1 ? 'Se copió 1 tarea.' : `Se copiaron ${r.n} tareas.`) : 'No se copió ninguna tarea.', r.skipped && `${pl(r.skipped, 'ya existía', 'ya existían')} en el destino.`, r.cut && `${r.cut === 1 ? 'Se quitó 1 dependencia' : `Se quitaron ${r.cut} dependencias`} de tareas que no están en el destino.`].filter(Boolean).join(' '), r.n ? ['Deshacer', () => step(undo, redo)] : null); }
document.addEventListener('keydown', e => { const x = e.target; if (e.key !== 'Enter' || !x.closest?.('.pl') || x.tagName !== 'INPUT') return; e.preventDefault();
  if (x.dataset.qa) return quickAdd(x, x.value); const l = [...document.querySelectorAll(`.pl input[data-k="${x.dataset.k}"]`)], n = l[l.indexOf(x) + (e.shiftKey ? -1 : 1)]; if (x.dataset.k && n) n.focus(); else x.blur(); });
document.addEventListener('paste', e => { const x = e.target, t = e.clipboardData?.getData('text') || ''; if (x.dataset?.qa && /[\n\t]/.test(t.trim())) { e.preventDefault(); quickAdd(x, t); } });
/* Avisos: compara las fechas actuales con las últimas comunicadas a cada contratista */
function notices() {
  const out = [];
  for (const c of S.contractors) { const it = (P.use.get(c.id) || []).filter(n => n.e.state !== 'fin' && (!n.e.com || n.e.com[0] !== D.iso(n.a) || n.e.com[1] !== D.iso(n.z))).sort((a, b) => a.a - b.a); if (it.length) out.push({ c, it }); }
  return out;
}
const msg = ({ c, it }) => `Hola, ${c.name}. Actualización de fechas en ${S.obra.name}:\n` + it.map(n => `- ${sec(n.t.sector).name}, ${full(n)}: del ${fw(n.a)} al ${fw(n.z)}` + (n.e.com ? ` (antes: ${fw(D.p(n.e.com[0]))} al ${fw(D.p(n.e.com[1]))})` : ' (nueva)')).join('\n') + '\n¿Me confirmás?';
function notes() {
  const L = notices();
  $('v').innerHTML = `<div class="av">${L.length ? L.map(({ c, it }) => `<section><h2>${esc(c.name)}</h2><p>${pl(it.length, 'cambio sin avisar', 'cambios sin avisar')}. Pide ${pl(+c.prev || 0, 'día', 'días')} de preaviso.</p><ul>${it.map(n => { const g = Math.min(n.a, n.e.com ? D.p(n.e.com[0]) : 1e9) - D.today(); return `<li><span><b>${esc(full(n))}</b>, ${esc(sec(n.t.sector).name)}</span><span>${n.e.com ? `<s>${fw(D.p(n.e.com[0]))} al ${fw(D.p(n.e.com[1]))}</s> ` : 'Nueva: '}<b>${fw(n.a)} al ${fw(n.z)}</b>${g <= (+c.prev || 0) ? ' <span class="ur">Avisar ya</span>' : ''}</span></li>`; }).join('')}</ul><div class="bt"><a class="btn pri" target="_blank" rel="noopener" href="https://wa.me/${String(c.tel || '').replace(/\D/g, '')}?text=${encodeURIComponent(msg({ c, it }))}">Abrir en WhatsApp</a><button data-cp="${esc(c.id)}">Copiar mensaje</button><button data-ok="${esc(c.id)}">Marcar como avisado</button></div></section>`).join('') : '<div class="em"><h2>Todos están avisados</h2><p>Cuando una fecha se mueva, acá aparece a quién avisarle y el mensaje listo.</p></div>'}</div>`;
}
/* ---------- panel de edición ---------- */
const F = (l, h) => `<label class="f">${l}${h}</label>`, inp = (id, v, x = '') => `<input id="${id}" value="${esc(v)}" ${x}>`;
function depOpts(own, me) {
  return '<option value="">Agregar…</option>' + (me && own.stages.length > 1 ? `<optgroup label="Esta tarea">${own.stages.filter(e => e !== me).map(e => opt(e.id, e.name)).join('')}</optgroup>` : '') + [...S.sectors].sort((a, b) => (b.id === own.sector) - (a.id === own.sector)).map(s => `<optgroup label="${esc(s.name)}">${s.id !== own.sector ? opt(s.id, s.name + ' (etapa completa)') : ''}${S.tasks.filter(t => t.sector === s.id && t !== own).map(t => opt(t.id, t.name + (t.stages.length > 1 ? ' (completa)' : '')) + (t.stages.length > 1 ? t.stages.map(e => opt(e.id, t.name + ': ' + e.name)).join('') : '')).join('')}</optgroup>`).join('');
}
const tname = id => { if (id[0] === 's') return sec(id).name + ' (etapa completa)'; const t = S.tasks.find(t => t.id === id); if (t) return `${t.name} (${sec(t.sector).name})`; const n = P.N.get(id); return `${full(n)} (${sec(n.t.sector).name})`; };
function panel() {
  const p = $('p'), o = U.open, f = document.activeElement, fid = p.contains(f) && f.id, st = p.scrollTop; let h = '';
  const head = t => `<div class="h"><h2>${t}</h2><button data-a="close">Cerrar</button></div>`;
  if (o === 'cfg') h = head('Ajustes de la obra') + F('Nombre', inp('oname', S.obra.name)) + F('Inicio de obra', inp('ostart', S.obra.start, 'type="date" required')) + `<label class="c"><input type="checkbox" id="osat"${S.obra.sat ? ' checked' : ''}>Se trabaja los sábados</label>` +
    F('Días sin trabajo: feriados, lluvia, paros', '<span style="display:flex;gap:6px">' + inp('ferd', '', 'type="date"') + '<button data-a="fer">Agregar</button></span>') + `<div class="bt">${S.obra.feriados.filter(x => D.p(x) >= D.today() - 7).sort().slice(0, 14).map(x => `<button data-fx="${esc(x)}" aria-label="Quitar ${fmt(D.p(x))}">${fmt(D.p(x))} ×</button>`).join('')}</div>` +
    `<h3>Etapas</h3>${S.sectors.map(s => `<div class="li">${inp('sn-' + s.id, s.name, 'aria-label="Nombre de la etapa"')}<button data-ds="${esc(s.id)}">Duplicar</button><button data-xs="${esc(s.id)}" aria-label="Eliminar ${esc(s.name)}">×</button></div>`).join('')}<button data-a="news">Agregar etapa</button><button data-cs="" style="margin-left:8px">Copiar tareas entre etapas</button><h3>Esta obra</h3><div class="bt"><button data-a="obras">Mis obras</button>${db?.team && !welcome ? '<button data-a="equipo">Equipo y permisos</button>' : ''}${!canSave || role() !== 'dueño' || welcome ? '' : U.del ? `<p style="margin:0;flex-basis:100%">Se borra «${esc(S.obra.name)}» para siempre, con sus tareas y contratistas.</p><button data-a="delsi">Sí, eliminar la obra</button><button data-a="delno">Cancelar</button>` : '<button data-a="delo">Eliminar esta obra</button>'}</div>`;
  else if (o === 'obras') { const l = list(), here = l.some(x => x.pid === pid); h = head('Mis obras') + (here ? '' : `<p>Abierta: <b>${esc(S.obra.name)}</b></p>`) + l.map(x => `<button class="ob" data-o="${esc(x.pid || 'obra')}"${x.pid === pid ? ' aria-current="true"' : ''}><span>${esc(x.name)}<small>Inicio: ${fmt(D.p(x.start))} ${esc(x.start.slice(0, 4))}</small></span>${x.pid === pid ? 'Abierta' : 'Abrir'}</button>`).join('') + '<div class="bt" style="margin-top:16px"><button class="pri" data-a="nueva">Nueva obra</button><button data-a="sample">Agregar ejemplo</button></div>' + (web ? `<h3>Copias</h3><div class="bt">${welcome ? '' : '<button data-a="exp">Descargar copia de la obra abierta</button>'}<label class="btn">Importar una copia<input id="imp" type="file" accept=".json" hidden></label></div><h3>Tu cuenta</h3><p>${esc(db?.me || '')}</p>${F('Contraseña nueva', inp('eq-pass', '', 'type="password" autocomplete="new-password" minlength="8"'))}<div class="bt"><button data-a="pass">Cambiar contraseña</button><button data-a="salir">Cerrar sesión</button></div>` : ''); }
  else if (o === 'equipo' && db?.team) { const own = role() === 'dueño'; h = head('Equipo de esta obra') + (team ? team.map(m => `<div class="li"><span style="align-self:center;overflow-wrap:anywhere">${esc(m.email)}</span><span style="align-self:center">${{ 'dueño': 'Dueño', editor: 'Edita', lector: 'Solo ve' }[m.rol]}</span>${m.rol !== 'dueño' && own ? `<button data-qm="${esc(m.user_id)}" aria-label="Quitar a ${esc(m.email)}">×</button>` : '<span></span>'}</div>`).join('') : '<p>Cargando…</p>') + (own ? `<h3>Sumar a alguien</h3>${F('Correo con el que entra', inp('eq-mail', '', 'type="email" autocomplete="off"'))}${F('Permiso', '<select id="eq-rol"><option value="editor">Puede editar</option><option value="lector">Solo puede ver</option></select>')}<button class="pri" data-a="invitar">Sumar</button><p>La persona ya tiene que tener usuario. Para cambiarle el permiso, sumala de nuevo con el que corresponda.</p>` : ''); }
  else if (o === 'nueva') { const nf = U.nf || {}, v = (k, d) => nf[k] ?? d; h = head('Nueva obra') + F('Nombre', inp('nf-name', v('name', ''), 'placeholder="Mi obra"')) + F('Inicio de obra', inp('nf-start', v('start', D.iso(D.today())), 'type="date"')) + F('Etapas, una por línea', `<textarea id="nf-sec" rows="3">${esc(v('sec', 'Etapa 1'))}</textarea>`) + F('Tareas de cada etapa (opcional), una por línea: nombre, días, contratista', `<textarea id="nf-tasks" rows="7" placeholder="Contrapiso, 3, Albañilería&#10;Durlock, 11, Durlock SA&#10;Pintura, 5">${esc(v('tasks', ''))}</textarea>`) +
    `<label class="c"><input type="checkbox" id="nf-chain"${v('chain', true) ? ' checked' : ''}>Cada tarea espera a la anterior</label>${S.contractors.length ? `<label class="c"><input type="checkbox" id="nf-con"${v('con', false) ? ' checked' : ''}>Copiar los contratistas de ${esc(S.obra.name)}</label>` : ''}<p>${canSave ? `«${esc(S.obra.name)}» queda guardada y podés volver a abrirla desde Mis obras.` : ''}</p><button class="pri" data-a="crear">Crear obra</button>`; }
  else if (o?.[0] === 'c' && con(o)) { const c = con(o); h = head('Contratista') + F('Nombre', inp('cname', c.name)) + `<div class="two">${F('Frentes a la vez', inp('ccap', c.cap, 'type="number" min="1" max="20"'))}${F('Días de preaviso', inp('cprev', c.prev, 'type="number" min="0" max="60"'))}</div>` + F('WhatsApp, con código de país', inp('ctel', c.tel, 'type="tel" placeholder="54 9 11 5555 5555"')) + `<button data-a="delc">Eliminar contratista</button>`; }
  else if (o === 'tarea' && U.nt) { const q = U.nt; h = head('Tarea nueva') + F('Nombre', inp('nt-name', q.name, 'placeholder="Contrapiso" autocomplete="off"')) + F('Etapa', `<select id="nt-sec">${S.sectors.map(s => opt(s.id, s.name, q.sec)).join('')}</select>`) + `<div class="two">${F('Días hábiles', inp('nt-dur', q.dur, 'type="number" min="1" max="500"'))}${F('Contratista', `<select id="nt-con">${opt('', 'Sin asignar', q.con)}${S.contractors.map(c => opt(c.id, c.name, q.con)).join('')}</select>`)}</div><div class="bt"><button class="pri" data-a="mk">Crear tarea</button><button data-a="close">Cancelar</button></div>`; }
  else if (o === 'copiar' && U.cp) { const q = U.cp, ts = S.tasks.filter(t => t.sector === q.src); h = head('Copiar tareas') + F('Desde la etapa', `<select id="cp-src">${S.sectors.map(s => opt(s.id, s.name, q.src)).join('')}</select>`) +
    `<h3>Qué tareas</h3><div class="ck">${ts.map(t => `<label class="c"><input type="checkbox" id="cp-t-${esc(t.id)}"${q.ids.includes(t.id) ? ' checked' : ''}><span>${esc(t.name)}${t.stages.length > 1 ? ` <small>${t.stages.length} subtareas</small>` : ''}</span></label>`).join('') || '<p>Esta etapa no tiene tareas.</p>'}</div><h3>A qué etapas</h3><div class="ck">${S.sectors.filter(s => s.id !== q.src).map(s => `<label class="c"><input type="checkbox" id="cp-d-${esc(s.id)}"${q.to.includes(s.id) ? ' checked' : ''}><span>${esc(s.name)}</span></label>`).join('') || '<p>No hay otra etapa. Agregá una primero.</p>'}</div>
    <label class="c"><input type="checkbox" id="cp-skip"${q.skip ? ' checked' : ''}>No copiar las que ya existen con el mismo nombre</label><p>Se copian subtareas, días, contratistas y dependencias. Empiezan como pendientes.</p><button class="pri" data-a="docopy">Copiar</button>`; }
  else if (P.N.get(o)) { const t = P.N.get(o).t, ns = t.stages.map(e => P.N.get(e.id)), lo = Math.min(...ns.map(n => n.a)), sp = Math.max(...ns.map(n => n.z)) - lo + 1, one = ns.length < 2;
    h = head('Tarea') + `<div class="tt">${F('Nombre', inp('tname', t.name))}${F('Etapa', `<select id="tsec">${S.sectors.map(s => opt(s.id, s.name, t.sector)).join('')}</select>`)}</div>` +
      `<div class="sh"><span>Subtarea</span><span>Días</span><span>Contratista</span><span>Estado</span><span>Fechas</span></div>` +
      ns.map(n => { const e = n.e, k = x => x + '-' + esc(e.id), on = e.id === o && !U.fold, base = e.base && S.obra.base;
        // una fila por subtarea; solo la elegida muestra dependencias, fechas y acciones
        return `<div class="et${on ? ' on' : ''}" style="--c:${colC(e.con)}"><div class="sr">${inp(k('en'), e.name, 'aria-label="Subtarea"')}${inp(k('ed'), e.dur, 'type="number" min="1" max="500" aria-label="Días hábiles"')}<select id="${k('ec')}" aria-label="Contratista">${conOpts(e.con)}</select><select id="${k('es')}" aria-label="Estado">${stOpts(e.state)}</select>
          <div class="sf" title="${esc(whyTxt(n))}"><small>${fmt(n.a)} al ${fmt(n.z)}${n.i && e.par ? ', en paralelo' : ''}${!on && e.deps.length ? `, espera a ${e.deps.length}` : ''}</small><div class="cr1"><i style="left:${(n.a - lo) / sp * 100}%;width:${(n.z - n.a + 1) / sp * 100}%;background:${colC(e.con)}"></i></div></div><button data-tg="${esc(e.id)}" aria-expanded="${on}" aria-label="Detalle de ${esc(e.name)}">${on ? '▴' : '▾'}</button></div>` +
          (on ? `<p>${esc(whyTxt(n))}.${n.viol ? ' <span class="ur">Empezó antes que lo que debía esperar.</span>' : ''}${base ? ` Plan original: ${fw(D.p(e.base[0]))} al ${fw(D.p(e.base[1]))}.` : ''}</p><div class="sd"><div><h4>Espera a</h4>${n.i ? `<label class="c"><input type="checkbox" id="${k('pr')}"${e.par ? '' : ' checked'}>La subtarea anterior${e.par ? ' (ahora van en paralelo)' : ''}</label>` : ''}${e.deps.map((d, i) => `<div class="dep"><b>${esc(tname(d.on))}</b><select id="dt-${i}-${e.id}" aria-label="Tipo de dependencia">${opt('FS', 'Al terminar', d.type)}${opt('SS', 'Al empezar', d.type)}${opt('FF', 'Fin con fin', d.type)}</select><input id="dl-${i}-${e.id}" type="number" value="${+d.lag || 0}" aria-label="Días hábiles de espera" title="Días hábiles de espera"><button data-dx="${i}-${esc(e.id)}" aria-label="Quitar dependencia">×</button></div>`).join('')}<select id="${k('da')}" aria-label="Agregar dependencia">${depOpts(t, e)}</select></div>
          <div><div class="two">${e.state === 'pend' ? F('No antes del', inp(k('em'), e.min || '', 'type="date"')) : F('Inicio real', inp(k('ef'), e.fix || '', 'type="date" required'))}${e.state === 'fin' ? F('Fin real', inp(k('er'), D.iso(n.z), 'type="date" required')) : ''}</div>${base ? F('Motivo del cambio de plan', inp(k('mo'), e.mot || '', 'placeholder="Lluvia, falta de material…"')) : ''}
          <div class="bt"><button data-sp="${esc(e.id)}"${e.dur < 2 ? ' disabled' : ''}>Dividir en dos</button>${one ? '' : `<button data-ex="${esc(e.id)}">Eliminar subtarea</button>`}</div></div></div>` : '') + '</div>'; }).join('') +
      `<div class="bt"><button class="pri" data-as="${esc(t.id)}">Agregar subtarea</button><button data-ct="${esc(t.id)}">Copiar a otra etapa</button><button data-a="delt">Eliminar tarea</button></div>`; }
  else U.open = null;
  p.hidden = !U.open; document.body.classList.toggle('po', !!U.open); document.body.classList.toggle('tk', !!P.N.get(U.open)); p.innerHTML = h; p.scrollTop = st; refocus(fid);
}
const open = id => { U.open = id; U.fold = false; render(); $('p').scrollTop = 0; $('p').querySelector('.et.on')?.scrollIntoView({ block: 'nearest' }); };
// La tarea se crea recién al confirmarla con nombre; cerrar el panel antes no deja nada
const newTask = sid => { U.nt = { name: '', dur: 5, con: '', sec: (typeof sid === 'string' && sid) || U.sec || (view() === 'grafo' && U.gsec) || S.sectors[0]?.id || '' }; open('tarea'); $('nt-name').focus(); };
function makeTask() { const q = U.nt, name = q.name.trim(); if (!name) { toast('Poné un nombre para crear la tarea.'); return $('nt-name').focus(); }
  change(() => { if (!S.sectors.length) S.sectors.push({ id: uid('s'), name: 'Etapa 1', o: 0 }); const id = uid('e'); S.tasks.push({ id: uid('t'), name, sector: sec(q.sec) ? q.sec : S.sectors[0].id, o: 1 + Math.max(0, ...S.tasks.map(t => t.o)), stages: [{ id, name: 'Subtarea 1', dur: Math.max(1, Math.min(500, Math.round(+q.dur) || 1)), con: q.con, state: 'pend', deps: [], min: D.iso(D.today()) }] }); U.open = id; U.fold = false; U.nt = null; U.q = ''; }); }

const week = d => { const v = $('v'), o = D.p(S.obra.start) - 5, m = monday(Math.round(v.scrollLeft / U.zoom) + o + 3); v.scrollTo({ left: (m + 7 * d - o) * U.zoom }); };
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S && U.wk && ['obra', 'ritmo', 'contratistas'].includes(view())) render(); }, 150); });
const ACT = {
  base: () => { const had = !!S.obra.base; change(() => { setBase(S, P, D.iso(D.today())); for (const n of P.N.values()) delete n.e.mot; }); toast(had ? 'Plan original reemplazado por las fechas actuales.' : 'Plan original guardado.', ['Deshacer', () => step(undo, redo)]); },
  cpd: () => navigator.clipboard.writeText(driftText()).then(() => toast('Resumen copiado.'), () => toast('El navegador no permitió copiar.')),
  cfgo: () => open('cfg'), mk: makeTask, new: () => newTask(), plan: () => location.hash = 'planilla', docopy, close: () => { U.open = null; render(); }, hoy: () => { const o = D.p(S.obra.start) - 5; $('v').scrollTo({ left: U.wk ? (monday(D.today()) - o) * U.zoom : (D.today() - o) * U.zoom - 160 }); },
  wk: () => { U.wk = true; first = false; render(); ACT.hoy(); }, wkp: () => week(-1), wkn: () => week(1),
  late: () => change(() => { const t = D.today(); for (const n of late()) n.e.state === 'pend' ? n.e.min = D.iso(t) : n.e.dur = Math.max(1, P.cal.wi(t) - n.st + 1); }, () => 'Lo pendiente pasa a hoy y lo que está en curso se extiende hasta hoy.'),
  newc: () => { change(() => { U.open = newCon(); }); $('cname')?.select(); },
  delc: () => change(() => { S.contractors = S.contractors.filter(c => c.id !== U.open); }, () => 'Contratista eliminado.'),
  news: () => change(() => S.sectors.push({ id: uid('s'), name: 'Etapa nueva', o: 1 + Math.max(0, ...S.sectors.map(s => s.o)) })),
  fer: () => { const d = $('ferd').value; if (d) change(() => { if (!S.obra.feriados.includes(d)) S.obra.feriados.push(d); }); },
  obras: () => open('obras'), nueva: () => open('nueva'), sample: () => createObra(sample(), 'Ejemplo cargado como otra obra.'),
  crear: () => { const g = k => $('nf-' + k), st = g('start').value; if (!st) return toast('Elegí la fecha de inicio.');
    createObra(newObra({ name: g('name').value, start: st, sectors: g('sec').value, tasks: g('tasks').value, chain: g('chain').checked, contractors: g('con')?.checked ? clone(S.contractors) : [] }, uid), 'Obra nueva creada.').then(() => location.hash = 'planilla'); },
  equipo: () => { team = null; open('equipo'); loadTeam(); },
  invitar: async () => { const m = $('eq-mail').value.trim(); if (!m) return toast('Escribí el correo.'); try { await db.team.add(pid, m, $('eq-rol').value); $('eq-mail').value = ''; toast('Listo, ya puede abrir esta obra.'); } catch (e) { return toast(e.message || 'No se pudo sumar.'); } loadTeam(); },
  exp: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([obraJson()], { type: 'application/json' })); a.download = S.obra.name.replace(/[^\p{L}\p{N}]+/gu, '-') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  pass: async () => { const v = $('eq-pass').value; if (v.length < 8) return toast('Usá 8 caracteres o más.'); try { await db.setPassword(v); $('eq-pass').value = ''; toast('Contraseña cambiada.'); } catch (e) { toast(e.message || 'No se pudo cambiar.'); } },
  salir: async () => { if (canSave && !welcome && !await settle()) return toast('Hay cambios sin guardar. Probá de nuevo en un momento.'); db.signOut(); },
  delo: () => { U.del = true; panel(); }, delno: () => { U.del = false; panel(); }, delsi: () => { U.del = false; removeObra(); },
  delt: () => change(() => { const t = P.N.get(U.open).t; S.tasks = S.tasks.filter(x => x !== t); U.open = null; }, () => 'Tarea eliminada.'),
  editn: () => open(U.node), link: () => { U.link = true; graph(); }, nolink: () => { U.link = false; graph(); }
};
const node = id => { if (U.link) { U.link = false; const from = U.node; return change(() => P.N.get(id).e.deps.push({ on: from, type: 'FS', lag: 0 }), () => `${full(P.N.get(id))} ahora espera a ${full(P.N.get(from))}.`); } U.node = U.node === id ? null : id; graph(); };
const line = k => { U.rk = U.rk === k ? '' : k; render(); };
let skip = false;
document.addEventListener('click', ev => {
  const b = ev.target.closest('button,g[data-n],g[data-r]'); if (!b || !S) return; if (skip) { skip = false; return; } const d = b.dataset;
  if (d.a) ACT[d.a](); else if (d.qm) db.team.remove(pid, d.qm).then(loadTeam, e => toast(e.message)); else if (d.tg) { U.fold = U.open === d.tg && !U.fold; U.open = d.tg; render(); } else if (d.nt) newTask(d.nt); else if ('cs' in d) copyFrom(d.cs); else if (d.ct) copyFrom('', d.ct); else if (d.as) addSub(d.as); else if (d.xt) change(() => { S.tasks = S.tasks.filter(t => t.id !== d.xt); if (U.open && !S.tasks.some(t => t.stages.some(e => e.id === U.open))) U.open = null; }, () => 'Tarea eliminada.'); else if (d.o) openObra(d.o === 'obra' ? '' : d.o); else if (d.n) node(d.n); else if (d.r) line(d.r); else if (d.rs) { U.sec = d.rs; location.hash = 'obra'; } else if (d.e) open(d.e); else if (d.c) open(d.c); else if (d.s) { U.shut[d.s] = !U.shut[d.s]; render(); }
  else if (d.fx) change(() => S.obra.feriados = S.obra.feriados.filter(x => x !== d.fx));
  else if (d.ds) change(() => dupSector(S, d.ds, uid), () => 'Etapa duplicada con sus tareas y dependencias.');
  else if (d.xs) change(() => { S.sectors = S.sectors.filter(s => s.id !== d.xs); S.tasks = S.tasks.filter(t => t.sector !== d.xs); if (U.sec === d.xs) U.sec = ''; }, () => 'Etapa eliminada con sus tareas.');
  else if (d.dx) { const i = d.dx.indexOf('-'); change(() => P.N.get(d.dx.slice(i + 1)).e.deps.splice(+d.dx.slice(0, i), 1)); }
  else if (d.ex) change(() => { const { t, e, i } = P.N.get(d.ex); if (!e.par && t.stages[i + 1]) delete t.stages[i + 1].par; t.stages = t.stages.filter(e => e.id !== d.ex); if (U.open) U.open = t.stages[0].id; }, () => 'Subtarea eliminada.');
  else if (d.sp) change(() => { const { t, e, i } = P.N.get(d.sp), a = Math.ceil(e.dur / 2), id = uid('e');
    // lo que esperaba el final de la subtarea pasa a esperar la segunda parte
    for (const x of S.tasks) for (const y of x.stages) for (const k of y.deps) if (k.on === e.id && k.type !== 'SS') k.on = id;
    const grp = (i && e.par) || t.stages[i + 1]?.par;
    t.stages.splice(i + 1, 0, { id, name: e.name + ' (2ª parte)', dur: e.dur - a, con: e.con, state: 'pend', deps: grp ? [{ on: e.id, type: 'FS', lag: 0 }] : [], ...(grp && { par: true }), ...(e.base && a < e.base[2] ? { base: [D.iso(P.cal.at(P.cal.wi(D.p(e.base[0])) + a)), e.base[1], e.base[2] - a] } : {}) });
    if (e.base && a < e.base[2]) { e.base = [e.base[0], D.iso(P.cal.at(P.cal.wi(D.p(e.base[0])) + a - 1)), a]; if (S.obra.base) S.obra.base.n++; } e.dur = a; }, () => 'Subtarea dividida. Agregale a la segunda parte lo que tiene que esperar.');
  else if (d.ok) change(() => { for (const n of P.use.get(d.ok) || []) n.e.com = [D.iso(n.a), D.iso(n.z)]; }, () => 'Marcado como avisado.');
  else if (d.cp) navigator.clipboard.writeText(msg(notices().find(x => x.c.id === d.cp))).then(() => toast('Mensaje copiado.'), () => toast('El navegador no permitió copiar.'));
});
const root = document.documentElement, modeTxt = () => $('mode').textContent = root.dataset.m === 'dark' ? 'Modo claro' : 'Modo oscuro'; modeTxt();
$('mode').onclick = () => { root.dataset.m = root.dataset.m === 'dark' ? 'light' : 'dark'; modeTxt(); try { localStorage.planTema = root.dataset.m; } catch (e) { } };
$('new').onclick = () => view() === 'planilla' ? focusAdd() : newTask(); $('un').onclick = () => step(undo, redo); $('re').onclick = () => step(redo, undo); $('cfg').onclick = () => { U.del = false; open('cfg'); }; $('obs').onclick = () => S && open('obras');
document.addEventListener('keydown', e => {
  if (!S) return; const ed = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  if (e.key === 'Escape') { U.link = false; ACT.close(); } else if ((e.ctrlKey || e.metaKey) && !ed && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); }
  else if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.n) { e.preventDefault(); node(e.target.dataset.n); }
  else if (e.key === 'Enter' && /^nt-(name|dur)$/.test(e.target.id)) { e.preventDefault(); makeTask(); }
  else if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.r) { e.preventDefault(); line(e.target.dataset.r); }
});
document.addEventListener('input', e => { if (e.target.id.startsWith('nt-') && U.nt) U.nt[e.target.id.slice(3)] = e.target.value; if (e.target.id.startsWith('nf-')) (U.nf ||= {})[e.target.id.slice(3)] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (e.target.id === 'q') { U.q = e.target.value; view() === 'planilla' ? sheet() : gantt(); } });
document.addEventListener('change', ev => { defer = true; try { edit(ev); } finally { defer = false; flush(); } });
function edit(ev) {
  const x = ev.target, id = x.id.replace(/^g_/, ''), v = x.value; if (!S || !id || id === 'q' || id === 'ferd' || id.startsWith('nf-') || id.startsWith('nt-') || id.startsWith('eq-')) return;
  if (id === 'imp') return x.files[0] && importObra(x.files[0]);
  if (id.startsWith('cp-')) { const q = U.cp, i = id.slice(5); if (id === 'cp-src') U.cp = { ...q, src: v, ids: S.tasks.filter(t => t.sector === v).map(t => t.id) }; else if (id === 'cp-skip') q.skip = x.checked; else { const a = id[3] === 't' ? 'ids' : 'to'; q[a] = x.checked ? [...q[a], i] : q[a].filter(y => y !== i); } pend = true; return; }
  const num = (lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v) || lo));
  if (id === 'zoom' && v === 'sem') { defer = false; return ACT.wk(); }
  if (id === 'zoom') { U.wk = false; const vv = $('v'), c = (vv.scrollLeft + 160) / U.zoom; U.zoom = +v; defer = false; render(); vv.scrollLeft = c * U.zoom - 160; return; }
  if (id === 'sec' || id === 'con' || id === 'gsec' || id === 'rk') { U[id] = v; if (id === 'gsec') U.node = null; return render(); }
  if (id === 'arrows' || id === 'base' || id === 'chain') { U[id] = x.checked; return render(); }
  const t = P.N.get(U.open)?.t, c = con(U.open), nm = v.trim();
  const M = { niv: () => S.obra.nivelar = x.checked, oname: () => nm && (S.obra.name = nm), ostart: () => v && (S.obra.start = v), osat: () => S.obra.sat = x.checked, tname: () => nm && (t.name = nm), tsec: () => t.sector = v, cname: () => nm && (c.name = nm), ccap: () => c.cap = num(1, 20), cprev: () => c.prev = num(0, 60), ctel: () => c.tel = v };
  if (M[id]) return change(M[id]);
  const i = id.indexOf('-'), k = id.slice(0, i), r = id.slice(i + 1); if (i < 0) return;
  if (k === 'tn') return change(() => nm && (S.tasks.find(t => t.id === r).name = nm));
  if (k === 'ec' && v === '+') return change(() => { const c = newCon(); P.N.get(r).e.con = c; U.open = c; }, () => { setTimeout(() => $('cname')?.select(), 60); });
  if (k === 'sn') return change(() => nm && (sec(r).name = nm));
  if (k === 'dt' || k === 'dl') { const j = r.indexOf('-'), d = () => P.N.get(r.slice(j + 1)).e.deps[+r.slice(0, j)]; return change(() => k === 'dt' ? d().type = v : d().lag = num(-200, 200) * (v ? 1 : 0)); }
  const n = P.N.get(r); if (!n) return; const e = n.e;
  const E = { pr: () => x.checked ? delete e.par : e.par = true, en: () => nm && (e.name = nm), ed: () => e.dur = num(1, 500), ec: () => e.con = v, em: () => v ? e.min = v : delete e.min, ef: () => v && (e.fix = v), da: () => v && !e.deps.some(d => d.on === v) && e.deps.push({ on: v, type: 'FS', lag: 0 }),
    mo: () => nm ? e.mot = nm : delete e.mot, er: () => v && (e.dur = Math.max(1, P.cal.li(D.p(v)) - n.st + 1)),
    // lo real no puede quedar en el futuro: el inicio y el fin se topan con hoy
    es: () => { e.state = v; if (v === 'pend') return delete e.fix; const h = Math.max(0, P.cal.li(D.today())), st = Math.min(n.st, h); e.fix = e.fix || D.iso(P.cal.at(st)); if (v === 'fin') e.dur = Math.max(1, Math.min(e.dur, h - P.cal.wi(D.p(e.fix)) + 1)); } };
  if (E[k]) change(E[k]);
}
/* arrastrar barras (mouse o lápiz; en el celular se edita desde el panel) */
document.addEventListener('pointerdown', ev => {
  skip = false; const b = ev.target.closest('.b'); if (!b || ev.button || ev.pointerType === 'touch') return;
  const n = P.N.get(b.dataset.e), rs = ev.target.tagName === 'U', x0 = ev.clientX, w0 = b.offsetWidth; let dx = 0, on = false;
  const mv = e => { dx = e.clientX - x0; if (!on && Math.abs(dx) > 4) { on = true; b.classList.add('drag'); } if (on) rs ? b.style.width = Math.max(U.zoom, w0 + dx) + 'px' : b.style.transform = `translateX(${dx}px)`; };
  const end = e => { removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (!on) return;
    skip = true; setTimeout(() => skip = false, 50); const dd = e.type === 'pointerup' ? Math.round(dx / U.zoom) : 0; if (!dd) return render();
    if (rs) { let z = n.z + dd; while (z > n.a && !P.cal.work(z)) z--; return change(() => n.e.dur = Math.max(1, P.cal.wi(z) - n.st + 1)); }
    const want = P.cal.at(P.cal.wi(n.a + dd));
    change(() => { if (n.e.fix) n.e.fix = D.iso(want); else { n.e.min = D.iso(want); const q = plan(S)?.N.get(n.id); if (q && q.why.k !== 'min') delete n.e.min; } }, () => { const m = P.N.get(n.id); return m.a > want ? `No puede empezar el ${fmt(want)}. ${whyTxt(m)}.` : ''; });
    if (P.N.get(n.id).a > want) toast(`No puede empezar el ${fmt(want)}. ${whyTxt(P.N.get(n.id))}.`); };
  addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
});
addEventListener('hashchange', () => { if (S) { first = ['obra', 'ritmo', 'contratistas'].includes(view()); $('v').scrollTop = 0; $('v').scrollLeft = 0; render(); } });

/* ---------- guardado: un documento por etapa (sectors), contratista y tarea ----------
   La primera obra vive en sectors, contractors, tasks y meta/obra (pid vacío).
   Las demás, en obras/<pid> y sus colecciones obras/<pid>/sectors, etc. */
const KIND = ['sectors', 'contractors', 'tasks'];
const stable = o => Array.isArray(o) ? '[' + o.map(stable).join() + ']' : o && typeof o === 'object' ? '{' + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(o[k])).join() + '}' : JSON.stringify(o);
const synced = new Map(), sv = t => $('sv').textContent = t, sleep = ms => new Promise(r => setTimeout(r, ms));
const path = k => !pid ? k : k === 'meta/obra' ? 'obras/' + pid : `obras/${pid}/${k}`;
const docs = () => { const m = new Map(); for (const c of KIND) for (const x of S[c]) m.set(c + '/' + x.id, x); m.set('meta/obra', S.obra); return m; };
async function save() {
  if (!canSave || ro()) return; if (busy) { again = true; return; } busy = true; sv('Guardando…');
  try { do { again = false; const m = docs(), jobs = [];
    for (const [k, x] of m) { const j = stable(x); if (synced.get(k) !== j) jobs.push([k, clone(x), j]); }
    for (const k of synced.keys()) if (!m.has(k)) jobs.push([k]);
    const run = async ([k, x, j]) => { if (x) { await db.doc(path(k)).set(x); synced.set(k, j); } else { await db.doc(path(k)).delete(); synced.delete(k); } };
    const last = jobs.filter(j => j[0] === 'meta/obra'), rest = jobs.filter(j => j[0] !== 'meta/obra');
    if (db.metaFirst) for (const j of last.splice(0)) await run(j);
    for (let i = 0; i < rest.length; i += 6) await Promise.all(rest.slice(i, i + 6).map(run)); for (const j of last) await run(j);
  } while (again); sv('Guardado'); } catch (e) { sv('No se pudo guardar. Se reintenta con el próximo cambio.'); }
  busy = false; if (db.metaFirst) [...KIND, 'meta'].forEach(arrived); // cambios de otros que llegaron mientras se guardaba
}
// Espera a que la obra abierta quede guardada por completo; false si algo no se pudo guardar
async function settle() { if (ro()) return true; await save(); while (busy) await sleep(30); const m = docs(); return m.size === synced.size && [...m].every(([k, x]) => synced.get(k) === stable(x)); }
const start = s => { S = s; prune(S); sorted(); P = plan(S); loaded = true; render(); };
const remember = () => { try { localStorage.planObra = pid || 'obra'; } catch (e) { } };
const list = () => idx.meta && idx.obras ? [...idx.meta.map(o => ({ ...o, pid: '' })), ...idx.obras.map(o => ({ ...o, pid: o.id }))].sort((a, b) => (b.cr || 0) - (a.cr || 0)) : [];
const cleanU = () => { Object.assign(U, { sec: '', con: '', gsec: null, node: null, rk: '', q: '', shut: {}, link: false, open: null }); undo = []; redo = []; first = true; edited = false; };
const metaRaw = () => { const l = pid ? idx.obras : idx.meta; raw.meta = l && l.filter(o => !pid || o.id === pid); };

function take(c) { let ch = false; const seen = new Set();
  for (const d of raw[c]) { const k = c + '/' + (c === 'meta' ? 'obra' : d.id), j = stable(d); seen.add(k); if (synced.get(k) === j) continue; synced.set(k, j); ch = true;
    if (c === 'meta') S.obra = clone(d); else { const i = S[c].findIndex(x => x.id === d.id); i < 0 ? S[c].push(clone(d)) : S[c][i] = clone(d); } }
  if (c !== 'meta') for (const k of [...synced.keys()]) if (k.startsWith(c + '/') && !seen.has(k)) { synced.delete(k); S[c] = S[c].filter(x => c + '/' + x.id !== k); ch = true; }
  return ch; }
// No redibuja mientras alguien escribe o arrastra: lo que llega de otros espera a que termine
const writing = () => { const a = document.activeElement; return !!document.querySelector('.b.drag') || (a?.matches?.('input:not([type=checkbox]),textarea') && a.id !== 'q' && a.value !== a.defaultValue); };
const flushLate = () => setTimeout(() => { if (queued.size && !writing()) { const l = [...queued]; queued.clear(); l.forEach(arrived); } }, 30);
document.addEventListener('focusout', flushLate); addEventListener('pointerup', flushLate);
function arrived(c) {
  if (welcome) return; if (canSave && writing()) { queued.add(c); return; }
  if (canSave) { if (busy || !raw[c]) return; if (take(c)) { const q = plan(S); if (q) { sorted(); P = plan(S); undo = []; redo = []; render(); } } return; }
  if (!idx.meta || !idx.obras || !KIND.every(k => raw[k]) || edited) return; clearTimeout(timer); metaRaw(); synced.clear();
  for (const k of KIND) for (const d of raw[k]) synced.set(k + '/' + d.id, stable(d));
  canSave = true;
  if (raw.meta[0]) { synced.set('meta/obra', stable(raw.meta[0])); start(clone({ obra: raw.meta[0], sectors: raw.sectors, contractors: raw.contractors, tasks: raw.tasks })); remember(); sv('Guardado'); }
  else { start(sample()); sv('Obra de ejemplo. Se guarda con tu primer cambio.'); }
}
const fail = () => { clearTimeout(timer); if (web) return sv('No se pudo leer lo guardado. Revisá tu conexión y recargá la página.'); if (!loaded && !S) start(sample()); if (!canSave) sv('No se pudo leer lo guardado: los cambios de ahora no se guardan.'); };
function listen() { // escucha las colecciones de la obra abierta
  const g = ++gen; subs.forEach(u => typeof u === 'function' && u()); raw = {};
  subs = KIND.map(c => db.collection(pid ? `obras/${pid}/${c}` : c).onSnapshot(s => { if (g !== gen || s.metadata?.fromCache) return; raw[c] = s.docs.map(d => ({ ...d.data(), id: d.id })); arrived(c); }, () => g === gen && fail()));
}
async function openObra(id) {
  if (moving) return; if (id === pid && canSave) return ACT.close(); moving = true;
  if (canSave && !await settle()) { moving = false; return toast('La obra actual todavía no se pudo guardar. Probá de nuevo en un momento.'); }
  show(id); moving = false;
}
function show(id) { loaded = canSave = welcome = edited = false; queued.clear(); team = null; pid = id; cleanU(); sv('Abriendo la obra…'); clearTimeout(timer); timer = setTimeout(() => sv('La obra tarda en abrir. Revisá tu conexión y recargá la página.'), 10000); listen(); }
// Crea otra obra sin tocar la que está abierta
async function createObra(s, msg) {
  if (moving || !loaded) return;
  if (!canSave) { change(() => { S = s; cleanU(); }); edited = true; return toast(msg + ' En esta vista no se guarda.'); }
  moving = true;
  if (!await settle()) { moving = false; return toast('La obra actual todavía no se pudo guardar, así que no creé otra. Probá de nuevo en un momento.'); }
  welcome = false; team = null; gen++; pid = uid('o'); synced.clear(); cleanU(); U.nf = null; s.obra.id = pid; s.obra.cr = Date.now(); start(s);
  if (await settle()) { remember(); listen(); toast(msg); } else toast('No se pudo guardar la obra nueva. Se reintenta con el próximo cambio.');
  moving = false;
}
async function removeObra() {
  if (moving || !canSave) return; moving = true; while (busy) await sleep(30); gen++; canSave = loaded = false; sv('Eliminando…');
  try { const ks = [...synced.keys()].filter(k => k !== 'meta/obra'); for (let i = 0; i < ks.length; i += 6) await Promise.all(ks.slice(i, i + 6).map(k => db.doc(path(k)).delete())); await db.doc(path('meta/obra')).delete(); }
  catch (e) { moving = false; show(pid); return toast('No se pudo eliminar por completo.'); }
  const was = pid, o = list().find(x => x.pid !== was); if (was) idx.obras = idx.obras.filter(x => x.id !== was); else idx.meta = []; if (web && !o) greet(); else show(o ? o.pid : ''); moving = false; toast('Obra eliminada.');
}
// Versión web sin obras todavía: invita a crear la primera
function greet() { gen++; pid = uid('o'); synced.clear(); raw = {}; clearTimeout(timer); cleanU(); canSave = welcome = true; start(newObra({ name: 'Plan de obra', start: D.iso(D.today()), sectors: '', tasks: '', chain: false, contractors: [] }, uid)); sv('Todavía no tenés obras.'); open('nueva'); }
const obraJson = () => JSON.stringify({ v: 1, obra: S.obra, sectors: S.sectors, contractors: S.contractors, tasks: S.tasks });
async function importObra(file) { let s; try { const j = JSON.parse(await file.text()); s = { obra: j.obra, sectors: j.sectors, contractors: j.contractors, tasks: j.tasks }; if (!D.p(s.obra.start) || !KIND.every(k => Array.isArray(s[k]) && s[k].every(x => /^[a-z0-9_]+$/i.test(x.id))) || !s.tasks.every(t => t.stages.length && s.sectors.some(x => x.id === t.sector))) throw 0; s.obra.name = String(s.obra.name || 'Obra importada'); s.obra.feriados ||= []; prune(s); if (!plan(s)) throw 0; } catch (e) { return toast('Ese archivo no es una copia válida de una obra.'); } createObra(s, 'Obra importada.'); }
const loadTeam = async () => { const p0 = pid; try { const t = await db.team.list(pid); if (p0 === pid) { team = t; if (U.open === 'equipo') panel(); } } catch (e) { toast('No se pudo leer el equipo.'); } };
(async () => {
  const demo = t => { if (!loaded) start(sample()); sv(t); };
  if (web) { db = await planStore(); if (!db) return; $('obs').title = db.me; timer = setTimeout(() => sv('La conexión tarda. Revisá internet y recargá la página.'), 10000); }
  else if (!window.claude?.use) return demo('Datos de ejemplo. En esta vista los cambios no se guardan.');
  if (!web) { timer = setTimeout(() => demo('Sin conexión con el guardado: los cambios de ahora no se guardan.'), 10000);
    try { db = await claude.use('db'); } catch (e) { } }
  if (!db) { clearTimeout(timer); return demo('Datos de ejemplo. Los cambios no se guardan en esta vista.'); }
  let chosen = false;
  for (const c of ['meta', 'obras']) db.collection(c).onSnapshot(s => {
    if (s.metadata?.fromCache) return; idx[c] = s.docs.map(d => ({ ...d.data(), id: d.id })); if (!idx.meta || !idx.obras) return;
    if (!chosen) { chosen = true; let w; try { w = localStorage.planObra; } catch (e) { } const l = list(), o = l.find(x => (x.pid || 'obra') === w) || l[0]; if (web && !o) return greet(); pid = o ? o.pid : ''; return listen(); }
    if (welcome) { const l = list(); return l.length && !moving ? show(l[0].pid) : 0; }
    metaRaw(); if (raw.meta) arrived('meta'); if (U.open === 'obras' && loaded) panel();
  }, fail);
})();
}
