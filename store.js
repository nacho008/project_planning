// Base propia en Supabase con la misma interfaz que usa app.js: collection(ruta).onSnapshot y doc(ruta).set/delete
window.planStore = async () => {
  const cfg = window.PLAN || {}, el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };
  const screen = form => { document.getElementById('login')?.remove(); const d = el('div', { id: 'login' }); d.append(form); document.body.append(d); return d; };
  if (!cfg.url || !cfg.key) { screen(el('form', {}, el('h1', { textContent: 'Plan de obra' }), el('span', { textContent: 'Falta configurar la base: completá la dirección y la clave pública en config.js.' }))); return null; }
  const sb = supabase.createClient(cfg.url, cfg.key, { auth: { flowType: 'pkce' } }), ok = r => { if (r.error) throw r.error; return r.data; };

  // Al volver de Google, un rechazo llega en la dirección
  const back = new URLSearchParams(location.search), bad = back.get('error_code') || back.get('error');
  if (bad) history.replaceState(null, '', location.pathname);
  const why = !bad ? '' : /signup/.test(bad + back.get('error_description')) ? 'Ese correo no tiene acceso. Pedile a quien administra la app que te dé de alta.' : 'No se pudo entrar con Google. Probá de nuevo.';
  let user = (await sb.auth.getSession()).data.session?.user;
  if (!user) user = await new Promise(done => {
    const mail = el('input', { id: 'lg-mail', type: 'email', autocomplete: 'username', required: true }), pass = el('input', { id: 'lg-pass', type: 'password', autocomplete: 'current-password', required: true });
    const err = el('p', { role: 'alert', textContent: why }), btn = el('button', { className: 'pri', textContent: 'Entrar' });
    const f = el('form', {}, el('h1', { textContent: 'Plan de obra' }), el('label', { textContent: 'Correo' }, mail), el('label', { textContent: 'Contraseña' }, pass), err, btn);
    f.onsubmit = async e => { e.preventDefault(); btn.disabled = true; err.textContent = '';
      const r = await sb.auth.signInWithPassword({ email: mail.value.trim(), password: pass.value }).catch(error => ({ error })); btn.disabled = false;
      if (r.error) { err.textContent = r.error.status === 400 ? 'El correo o la contraseña no coinciden.' : 'No se pudo entrar. Revisá tu conexión y probá de nuevo.'; return; }
      d.remove(); done(r.data.user); };
    const d = screen(f); mail.focus();
    // El botón aparece solo si Google está activado en Supabase
    fetch(cfg.url + '/auth/v1/settings', { headers: { apikey: cfg.key } }).then(r => r.json()).then(s => { if (!s.external?.google) return;
      const g = el('button', { type: 'button', id: 'lg-google', textContent: 'Entrar con Google' });
      g.onclick = async () => { err.textContent = ''; const r = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/' } }); if (r.error) err.textContent = 'No se pudo abrir Google. Probá de nuevo.'; };
      btn.after(g); }).catch(() => { });
  });
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.reload(); });

  const roles = new Map(), cols = new Map();
  const emit = c => { if (c.rows) for (const f of [...c.subs]) f({ metadata: { fromCache: false }, docs: [...c.rows].map(([id, r]) => ({ id, data: () => r.data })) }); };
  async function pages(q) { const out = []; for (let i = 0; ; i += 1000) { const d = ok(await q().range(i, i + 999)); out.push(...d); if (d.length < 1000) return out; } }
  // Lee la colección completa; si mientras tanto hubo una escritura, vuelve a leer para no pisar lo nuevo
  async function load(c) {
    for (;;) { const v = c.ver; let rows;
      if (c.path === 'obras') { const [o, m] = await Promise.all([pages(() => sb.from('obras').select('id,data,owner,rev').order('id')), pages(() => sb.from('miembros').select('obra_id,rol').eq('user_id', user.id).order('obra_id'))]);
        if (v !== c.ver) continue; roles.clear(); m.forEach(x => roles.set(x.obra_id, x.rol)); o.forEach(x => { if (x.owner === user.id) roles.set(x.id, 'dueño'); }); rows = o; }
      else rows = await pages(() => sb.from('items').select('id,data,rev').eq('obra_id', c.obra).eq('kind', c.kind).order('id'));
      if (v !== c.ver) continue; c.rows = new Map(rows.map(r => [r.id, r])); return emit(c); }
  }
  const reload = c => load(c).catch(e => { if (!c.rows) c.errs.forEach(f => f(e)); });
  // Tiempo real: un canal por obra abierta y otro para la lista de obras
  const chans = new Map();
  function follow(obra) {
    if (chans.has(obra)) return; const mine = () => [...cols.values()].filter(c => obra ? c.obra === obra : c.path === 'obras');
    const ch = sb.channel(obra ? 'obra-' + obra : 'lista');
    if (!obra) for (const table of ['obras', 'miembros']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => mine().forEach(reload));
    else {
      const put = p => { const r = p.new, c = mine().find(c => c.kind === r.kind); if (!c?.rows || (c.rows.get(r.id)?.rev ?? 0) >= r.rev) return; c.ver++; c.rows.set(r.id, r); emit(c); };
      for (const event of ['INSERT', 'UPDATE']) ch.on('postgres_changes', { event, schema: 'public', table: 'items', filter: 'obra_id=eq.' + obra }, put);
      ch.on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'items' }, p => { const r = p.old, c = r.obra_id === obra && mine().find(c => c.kind === r.kind); if (c && c.rows?.has(r.id)) reload(c); });
    }
    const st = { ch, live: false }; chans.set(obra, st);
    ch.subscribe(s => { const was = st.live; st.live = s === 'SUBSCRIBED'; if (st.live && !was) mine().forEach(reload); });
  }
  const refresh = all => { if (document.visibilityState === 'visible') for (const c of cols.values()) if (all || !chans.get(c.obra)?.live) reload(c); };
  document.addEventListener('visibilitychange', () => refresh(true)); setInterval(() => refresh(false), 20000); // respaldo si el tiempo real no conecta

  const part = p => { const s = p.split('/'); return s[0] !== 'obras' || s.length === 3 ? null : s.length === 2 ? { path: 'obras', obra: '', id: s[1] } : { path: s.slice(0, 3).join('/'), obra: s[1], kind: s[2], id: s[3] }; };
  return {
    me: user.email, metaFirst: true, role: p => roles.get(p) || (cols.get('obras')?.rows?.has(p) ? 'lector' : 'dueño'),
    signOut: () => sb.auth.signOut(), setPassword: async password => ok(await sb.auth.updateUser({ password })),
    team: {
      list: async p => ok(await sb.rpc('equipo', { p_obra: p })), add: async (p, email, rol) => ok(await sb.rpc('agregar_miembro', { p_obra: p, p_email: email, p_rol: rol })), remove: async (p, u) => ok(await sb.rpc('quitar_miembro', { p_obra: p, p_usuario: u }))
    },
    collection: path => ({ onSnapshot(f, err = () => { }) {
      if (path !== 'obras' && !path.startsWith('obras/')) { queueMicrotask(() => f({ metadata: {}, docs: [] })); return () => { }; }
      let c = cols.get(path); if (!c) { const [, obra = '', kind] = path.split('/'); cols.set(path, c = { path, obra, kind, subs: new Set(), errs: new Set(), rows: null, ver: 0 }); reload(c); follow(obra); }
      else if (c.rows) queueMicrotask(() => c.subs.has(f) && emit({ rows: c.rows, subs: [f] }));
      c.subs.add(f); c.errs.add(err);
      return () => { c.subs.delete(f); c.errs.delete(err); if (c.subs.size || cols.get(path) !== c) return; cols.delete(path);
        if (![...cols.values()].some(x => x.obra === c.obra)) { const s = chans.get(c.obra); chans.delete(c.obra); if (s) sb.removeChannel(s.ch); } };
    } }),
    doc: path => { const k = part(path), key = k.kind && { obra_id: k.obra, kind: k.kind, id: k.id }, c = () => cols.get(k.path);
      const done = (id, r) => { const x = c(); if (!x) return; x.ver++; if (!x.rows) return; r ? x.rows.set(id, r) : x.rows.delete(id); emit(x); };
      return {
        async set(data) {
          if (key) { const r = ok(await sb.from('items').upsert({ ...key, data }).select('id,data,rev').single()); return done(k.id, r); }
          const u = ok(await sb.from('obras').update({ data }).eq('id', k.id).select('id,data,rev')); if (u.length) return done(k.id, u[0]);
          ok(await sb.from('obras').insert({ id: k.id, data })); roles.set(k.id, 'dueño'); done(k.id, { id: k.id, data, rev: 1 });
        },
        async delete() { ok(await (key ? sb.from('items').delete().match(key) : sb.from('obras').delete().eq('id', k.id))); done(k.id); }
      }; }
  };
};
