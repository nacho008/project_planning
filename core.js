// En pantalla: etapa = sectors, tarea = tasks, subtarea = stages (los nombres internos no cambian para no migrar datos).
// Motor de planificación, sin interfaz. Días = enteros UTC; posiciones = índice de día hábil.
const D = {
  p: s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; },
  iso: n => new Date(n * 864e5).toISOString().slice(0, 10),
  wd: n => (n + 4) % 7, // 0 = domingo
  today: () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; }
};
const norm = s => s.trim().toLowerCase();
function calendar(obra) {
  const off = new Set((obra.feriados || []).map(D.p)), W = [];
  const work = n => D.wd(n) !== 0 && (D.wd(n) !== 6 || !!obra.sat) && !off.has(n);
  for (let n = D.p(obra.start); W.length < 4000; n++) if (work(n)) W.push(n);
  const wi = n => { let a = 0, b = W.length - 1; while (a < b) { const m = (a + b) >> 1; W[m] < n ? a = m + 1 : b = m; } return a; };
  const li = n => { const i = wi(n); return W[i] > n ? i - 1 : i; }; // último día hábil hasta n
  return { W, wi, li, work, at: i => W[Math.max(0, Math.min(i, W.length - 1))] };
}
// Subtareas en paralelo: par = no espera a la anterior. Una secuencial y las paralelas que la siguen forman un grupo;
// la próxima secuencial espera a todo el grupo, y la tarea termina cuando termina el último grupo
const lead = (t, i) => { while (i > 0 && t.stages[i].par) i--; return i; };
const lastGroup = t => t.stages.slice(lead(t, t.stages.length - 1));
const firstGroup = t => t.stages.filter((e, i) => lead(t, i) === 0);
// Subtareas a las que apunta una dependencia: subtarea (e…), tarea (t…) o etapa completa (s…)
function targets(S, id, ownTask) {
  if (id[0] === 's') return S.tasks.filter(t => t.sector === id && t !== ownTask).flatMap(lastGroup);
  if (id[0] === 't') { const t = S.tasks.find(t => t.id === id); return t ? lastGroup(t) : []; }
  for (const t of S.tasks) for (const e of t.stages) if (e.id === id) return [e];
  return [];
}
// Devuelve null si hay un ciclo
function plan(S) {
  const cal = calendar(S.obra), N = new Map();
  for (const t of S.tasks) t.stages.forEach((e, i) => N.set(e.id, { id: e.id, e, t, i, preds: [], succ: [] }));
  for (const n of N.values()) {
    const j = lead(n.t, n.i), own = n.e.deps || [];
    if (j) n.preds.push({ on: n.t.stages.slice(lead(n.t, j - 1), j).map(e => e.id), type: 'FS', lag: 0, seq: true });
    // una paralela a la primera también espera lo que esperaba la tarea
    const inh = !j && n.i ? (n.t.stages[0].deps || []).filter(d => !n.t.stages.some(e => e.id === d.on)).map(d => ({ ...d, inh: true })) : [];
    for (const d of [...own, ...inh]) {
      let on = targets(S, d.on, n.t).map(e => e.id);
      // "cuando empiece" una tarea o etapa mira las primeras subtareas
      if (d.type === 'SS' && d.on[0] !== 'e') on = [...new Set(on.flatMap(id => firstGroup(N.get(id).t).map(e => e.id)))];
      if (on.length) n.preds.push({ on, type: d.type, lag: +d.lag || 0, inh: d.inh });
    }
    n.preds.forEach(p => p.on.forEach(id => N.get(id).succ.push(n.id)));
  }
  // orden topológico + cola más larga (prioridad)
  const deg = new Map(), topo = [];
  for (const n of N.values()) deg.set(n.id, n.preds.reduce((a, p) => a + p.on.length, 0));
  const q = [...N.values()].filter(n => !deg.get(n.id));
  while (q.length) { const n = q.shift(); topo.push(n); for (const s of n.succ) { deg.set(s, deg.get(s) - 1); if (!deg.get(s)) q.push(N.get(s)); } }
  if (topo.length < N.size) return null;
  for (const n of [...topo].reverse()) n.tail = n.e.dur + Math.max(0, ...n.succ.map(s => N.get(s).tail));

  const cap = new Map(S.contractors.map(c => [c.id, Math.max(1, +c.cap || 1)])), use = new Map();
  const put = (n, st) => { n.st = st; n.en = st + n.e.dur; if (n.e.con) { if (!use.has(n.e.con)) use.set(n.e.con, []); use.get(n.e.con).push(n); } };
  const early = n => {
    let v = 0, why = { k: 'inicio' };
    const up = (x, w) => { if (x > v || (x === v && why.k === 'inicio')) { v = x; why = w; } };
    for (const p of n.preds) {
      const ns = p.on.map(id => N.get(id));
      if (p.type === 'SS') { const m = ns.reduce((a, b) => b.st < a.st ? b : a); up(m.st + p.lag, { k: 'dep', id: m.id }); }
      else { const m = ns.reduce((a, b) => b.en > a.en ? b : a); up(m.en + p.lag - (p.type === 'FF' ? n.e.dur : 0), { k: 'dep', id: m.id }); }
    }
    if (n.e.min) { const m = cal.wi(D.p(n.e.min)); if (m > v) { v = m; why = { k: 'min' }; } }
    return [v, why];
  };
  for (const n of topo) if (n.e.fix) { put(n, cal.wi(D.p(n.e.fix))); n.why = { k: 'real' }; }
  let left = topo.filter(n => !n.e.fix);
  while (left.length) {
    let best = null;
    for (const n of left) {
      if (!n.preds.every(p => p.on.every(id => N.get(id).st !== undefined))) continue;
      const [v, why] = early(n);
      if (!best || v < best.v || (v === best.v && n.tail > best.n.tail)) best = { n, v, why };
    }
    let { n, v, why } = best;
    if (S.obra.nivelar && n.e.con) {
      const u = use.get(n.e.con) || [], c = cap.get(n.e.con) || 1;
      for (let d = v; d < v + n.e.dur;) {
        const busy = u.filter(x => x.st <= d && x.en > d);
        if (busy.length >= c) { const m = busy.reduce((a, b) => b.en < a.en ? b : a); v = d = m.en; why = { k: 'con', id: m.id }; } else d++;
      }
    }
    put(n, v); n.why = why; left = left.filter(x => x !== n);
  }
  let last = null;
  for (const n of N.values()) {
    n.a = cal.at(n.st); n.z = cal.at(n.en - 1);
    if (n.e.fix && n.e.state !== 'fin') n.viol = early(n)[0] > n.st;
    if (!last || n.en > last.en) last = n;
  }
  for (const [c, u] of use) for (const n of u) for (let d = n.st; d < n.en; d++) if (u.filter(x => x.st <= d && x.en > d).length > (cap.get(c) || 1)) { n.conf = true; break; }
  for (let n = last; n && !n.crit;) { n.crit = true; n = n.why.id ? N.get(n.why.id) : null; }
  return { N, cal, use, last, end: last ? last.z : D.p(S.obra.start) };
}
function reach(P, id, dir) { // subtareas anteriores ('up') o siguientes ('down')
  const out = new Set(), go = i => { const n = P.N.get(i); for (const x of dir === 'up' ? n.preds.flatMap(p => p.on) : n.succ) if (!out.has(x)) { out.add(x); go(x); } };
  go(id); return out;
}
// Ritmo: la misma tarea y subtarea (por nombre) repetida en dos o más etapas forma una línea
function pace(S, P) {
  const key = n => norm(n.t.name) + '|' + norm(n.e.name), L = new Map();
  for (const n of P.N.values()) {
    const k = key(n); if (!L.has(k)) L.set(k, { k, n, by: new Map() });
    const by = L.get(k).by; if (!by.has(n.t.sector)) by.set(n.t.sector, []); by.get(n.t.sector).push(n);
  }
  const lines = [...L.values()].filter(l => l.by.size > 1).sort((a, b) => a.n.st - b.n.st), on = new Set(lines.map(l => l.k));
  const crews = S.contractors.map(c => {
    const ns = (P.use.get(c.id) || []).filter(n => on.has(key(n))), secs = new Set(ns.map(n => n.t.sector));
    return { c, secs: secs.size, days: secs.size ? ns.reduce((a, n) => a + n.e.dur, 0) / secs.size / Math.max(1, +c.cap || 1) : 0 };
  }).filter(x => x.secs > 1).sort((a, b) => b.days - a.days);
  // espera: días hábiles entre que una subtarea queda habilitada por la anterior y que empieza, dentro de la etapa
  const W = new Map();
  for (const n of P.N.values()) for (const p of n.preds) if (p.type === 'FS') for (const id of p.on) {
    const m = P.N.get(id); if (m.t.sector !== n.t.sector || !on.has(key(n)) || !on.has(key(m))) continue;
    // solo cuenta la última condición que habilita a la subtarea
    const ready = Math.max(...n.preds.filter(x => x.type === 'FS').flatMap(x => x.on.map(i => P.N.get(i).en + x.lag))); if (m.en + p.lag < ready) continue;
    const k = key(n); if (!W.has(k)) W.set(k, { n, by: new Map() }); W.get(k).by.set(n.t.sector, Math.max(0, n.st - ready));
  }
  const waits = [...W.values()].map(w => ({ ...w, sum: [...w.by.values()].reduce((a, b) => a + b, 0) })).filter(w => w.sum).sort((a, b) => b.sum - a.sum);
  return { lines, crews, waits };
}
// Plan original: cada subtarea guarda [inicio, fin, duración]; la obra guarda fecha, fin y cantidad de subtareas
function setBase(S, P, day) {
  for (const n of P.N.values()) n.e.base = [D.iso(n.a), D.iso(n.z), n.e.dur];
  S.obra.base = { d: day, end: D.iso(P.end), n: P.N.size };
}
// Desvío en días hábiles. own = lo que la subtarea duró de más; el resto viene de haber empezado corrida
function drift(S, P) {
  if (!S.obra.base) return null;
  const c = P.cal, gap = (now, was) => c.li(now) - c.li(D.p(was)), rows = [], added = [];
  for (const n of P.N.values()) n.e.base ? rows.push({ n, ds: gap(n.a, n.e.base[0]), dz: gap(n.z, n.e.base[1]), own: n.e.dur - n.e.base[2] }) : added.push(n);
  const secs = S.sectors.map(s => { const r = rows.filter(x => x.n.t.sector === s.id), all = [...P.N.values()].filter(n => n.t.sector === s.id); if (!r.length) return null;
    const z0 = r.map(x => x.n.e.base[1]).sort().at(-1), a = Math.min(...all.map(n => n.a)), z = Math.max(...all.map(n => n.z));
    return { s, a0: D.p(r.map(x => x.n.e.base[0]).sort()[0]), z0: D.p(z0), a, z, dz: gap(z, z0) }; }).filter(Boolean);
  return { rows, added, secs, gone: Math.max(0, S.obra.base.n - rows.length), dz: gap(P.end, S.obra.base.end) };
}
function prune(S) {
  const ok = new Set([...S.sectors, ...S.tasks, ...S.tasks.flatMap(t => t.stages)].map(x => x.id)), cs = new Set(S.contractors.map(c => c.id));
  for (const t of S.tasks) delete t.stages[0].par;
  for (const t of S.tasks) for (const e of t.stages) { e.deps = (e.deps || []).filter(d => ok.has(d.on)); if (e.con && !cs.has(e.con)) e.con = ''; }
}
function dupSector(S, sid, uid) {
  const s = S.sectors.find(x => x.id === sid), ns = { ...s, id: uid('s'), name: s.name + ' (copia)', o: s.o + .5 }, map = { [sid]: ns.id };
  const src = S.tasks.filter(t => t.sector === sid);
  for (const t of src) { map[t.id] = uid('t'); t.stages.forEach(e => map[e.id] = uid('e')); }
  S.sectors.push(ns); S.sectors.sort((a, b) => a.o - b.o).forEach((x, i) => x.o = i);
  for (const t of src) S.tasks.push({ ...t, id: map[t.id], sector: ns.id, stages: t.stages.map(e => ({ id: map[e.id], name: e.name, dur: e.dur, con: e.con, state: 'pend', ...(e.par && { par: true }), deps: e.deps.map(d => ({ ...d, on: map[d.on] || d.on })) })) });
  return ns;
}
const holidays = y => [y, y + 1].flatMap(k => ['01-01', '03-24', '04-02', '05-01', '05-25', '06-20', '07-09', '12-08', '12-25'].map(f => k + '-' + f));
// Obra nueva: tareas "nombre, días" una por línea, repetidas en cada etapa y, si se pide, encadenadas en orden
// "Contrapiso, 3, Albañilería": separa con coma, punto y coma o tabulación (pegado de Excel); también "Contrapiso 3 días"
function parseTask(l) {
  const p = l.split(/\s*[\t;,]\s*/).map(x => x.trim()), d = x => /^\d+\s*(d|d[ií]as?)?\.?$/i.test(x || ''), lim = x => Math.max(1, Math.min(500, parseInt(x)));
  if (p.length > 1) { const i = p.findIndex((x, j) => j && d(x)); return { name: p[0], dur: i > 0 ? lim(p[i]) : 5, con: p.slice(1).find(x => x && !d(x)) || '' }; }
  const m = l.trim().match(/^(.*?\S)\s+(\d+)\s*(?:d|d[ií]as?)\.?$/i); return m ? { name: m[1], dur: lim(m[2]), con: '' } : { name: p[0] || l.trim(), dur: 5, con: '' };
}
// Agrega tareas escritas una por línea; crea los contratistas que falten. Devuelve cuántas agregó
function addLines(S, sid, text, chain, uid, min) {
  let o = 1 + Math.max(-1, ...S.tasks.map(t => t.o)), prev = chain ? S.tasks.filter(t => t.sector === sid).at(-1)?.id : null, n = 0;
  for (const l of text.split('\n').filter(x => x.trim())) { const r = parseTask(l); if (!r.name) continue; let con = '';
    if (r.con) { let c = S.contractors.find(c => norm(c.name) === norm(r.con)); if (!c) S.contractors.push(c = { id: uid('c'), name: r.con, cap: 1, prev: 3, tel: '', k: S.contractors.length, o: 1 + Math.max(-1, ...S.contractors.map(c => c.o)) }); con = c.id; }
    const t = { id: uid('t'), sector: sid, name: r.name, o: o++, stages: [{ id: uid('e'), name: 'Subtarea 1', dur: r.dur, con, state: 'pend', deps: chain && prev ? [{ on: prev, type: 'FS', lag: 0 }] : [], ...(min && !(chain && prev) ? { min } : {}) }] };
    S.tasks.push(t); prev = t.id; n++; }
  return n;
}
// Copia tareas a otras etapas. Lo que dependía de la etapa de origen pasa a depender de la tarea del mismo nombre en el destino
function copyTasks(S, ids, to, skip, uid) {
  const src = S.tasks.filter(t => ids.includes(t.id)), r = { n: 0, skipped: 0, cut: 0 }; let o = 1 + Math.max(-1, ...S.tasks.map(t => t.o));
  const own = id => S.tasks.find(t => t.id === id || t.stages.some(e => e.id === id));
  for (const sid of to) {
    const here = S.tasks.filter(t => t.sector === sid), twin = n => here.find(t => norm(t.name) === norm(n)), map = {}, add = [];
    for (const t of src) { if (skip && twin(t.name)) { r.skipped++; continue; } map[t.id] = uid('t'); t.stages.forEach(e => map[e.id] = uid('e')); add.push(t); }
    const to2 = (on, t) => { if (map[on]) return map[on]; if (on[0] === 's') return on; const w = own(on); if (!w || w.sector !== t.sector) return on;
      const tw = twin(w.name); if (!tw) return null; if (on === w.id) return tw.id; const e = w.stages.find(e => e.id === on); return tw.stages.find(x => norm(x.name) === norm(e.name))?.id || tw.id; };
    for (const t of add) { S.tasks.push({ id: map[t.id], sector: sid, name: t.name, o: o++, stages: t.stages.map(e => ({ id: map[e.id], name: e.name, dur: e.dur, con: e.con, state: 'pend', ...(e.par && { par: true }), deps: e.deps.map(d => { const on = to2(d.on, t); if (!on) r.cut++; return on && { ...d, on }; }).filter(d => d && d.on !== sid) })) }); r.n++; }
  }
  return r;
}
function newObra({ name, start, sectors, tasks, chain, contractors }, uid) {
  const S = { obra: { id: 'obra', name: name.trim() || 'Mi obra', start, sat: false, nivelar: true, feriados: holidays(+start.slice(0, 4)) }, sectors: [], contractors, tasks: [] };
  const lines = s => s.split('\n').map(x => x.trim()).filter(Boolean), sn = lines(sectors);
  (sn.length ? sn : ['Etapa 1']).forEach((n, i) => S.sectors.push({ id: uid('s'), name: n, o: i }));
  for (const s of S.sectors) addLines(S, s.id, tasks, chain, uid);
  return S;
}
function sample() {
  let st = D.today() - 49; while (D.wd(st) !== 1) st--;
  const S = { obra: { id: 'obra', name: 'Obra de ejemplo', start: D.iso(st), sat: false, nivelar: true, feriados: holidays(+D.iso(st).slice(0, 4)) }, tasks: [],
    sectors: ['General', 'Planta baja', 'Piso 1', 'Piso 2'].map((name, i) => ({ id: 's' + i, name, o: i })),
    contractors: [['Excavaciones', 1], ['Hormigón', 1], ['Albañilería', 2], ['Durlock', 1], ['Sanitarios', 1], ['Electricidad', 1], ['Pintura', 1], ['Limpieza', 1]].map(([name, cap], i) => ({ id: 'c' + i, name, cap, tel: '', prev: 3, k: i, o: i })) };
  let o = 0;
  const T = (id, sector, name, st) => S.tasks.push({ id: 't' + id, sector, name, o: o++, stages: st.map(([n, dur, c, ...deps], i) => ({ id: 'e' + id + '_' + i, name: n, dur, con: 'c' + c, state: 'pend', deps: deps.map(([on, lag = 0, type = 'FS']) => ({ on, lag, type })) })) });
  T('mov', 's0', 'Movimiento de suelos', [['Excavación', 5, 0]]);
  T('cim', 's0', 'Cimientos', [['Armado', 4, 1, ['tmov']], ['Hormigonado', 2, 1]]);
  for (const k of [1, 2, 3]) {
    const s = 's' + k, i = n => n + k;
    T(i('con'), s, 'Contrapiso', [['Contrapiso', 3, 2, ['tcim', 2]]]);
    T(i('dur'), s, 'Durlock', [['Estructura', 4, 3, ['t' + i('con')]], ['Emplacado', 4, 3, ['t' + i('can')], ['e' + i('ele') + '_0']], ['Masillado', 3, 3]]);
    T(i('can'), s, 'Cañerías', [['Tendido', 3, 4, ['e' + i('dur') + '_0']], ['Prueba', 1, 4]]);
    T(i('ele'), s, 'Electricidad', [['Cañeros', 3, 5, ['e' + i('dur') + '_0', 2, 'SS']], ['Cableado', 3, 5, ['e' + i('dur') + '_1']]]);
    T(i('cer'), s, 'Cerámicos', [['Colocación', 4, 2, ['t' + i('con'), 5], ['e' + i('dur') + '_1']], ['Pastina', 1, 2]]);
    T(i('pin'), s, 'Pintura', [['Fondo', 2, 6, ['e' + i('dur') + '_2']], ['Terminación', 3, 6, ['t' + i('cer')], ['t' + i('ele')]]]);
  }
  T('ent', 's0', 'Entrega', [['Limpieza final', 2, 7, ['s1'], ['s2'], ['s3']]]);
  setBase(S, plan(S), S.obra.start);
  // demoras ya ocurridas en el ejemplo
  for (const [id, x, why] of [['ecim_1', 2, 'Lluvia el día del hormigonado'], ['ecan1_0', 2, 'Faltó material']]) for (const t of S.tasks) for (const e of t.stages) if (e.id === id) { e.dur += x; e.mot = why; }
  const now = D.today(); let P = plan(S);
  for (const n of P.N.values()) { n.e.com = [D.iso(n.a), D.iso(n.z)]; if (n.a <= now) { n.e.fix = D.iso(n.a); n.e.state = n.z < now ? 'fin' : 'curso'; } }
  // demora de ejemplo: la próxima subtarea de durlock lleva 3 días más
  const f = [...P.N.values()].filter(n => n.e.state === 'pend' && n.e.con === 'c3').sort((a, b) => a.st - b.st)[0]; if (f) { f.e.dur += 3; f.e.mot = 'Cuadrilla reducida'; }
  return S;
}
if (typeof module !== 'undefined') module.exports = { parseTask, addLines, copyTasks, newObra, D, plan, sample, reach, setBase, drift, pace, prune, dupSector, calendar };
