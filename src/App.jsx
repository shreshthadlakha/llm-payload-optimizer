import { useState, useMemo } from "react";

// ─── Design tokens ────────────────────────────────────────────────
const C = {
  bg:'#09090B', surf:'#111114', surf2:'#18181C', bdr:'#252529',
  acc:'#4AEF9F', accBg:'#0C271A', txt:'#E1E1EE', muted:'#525268',
  err:'#EF4444', key:'#7DB9FF', str:'#86EFAC', num:'#FB923C',
  bool:'#C084FC', nul:'#F87171',
};

// ─── Token estimator ──────────────────────────────────────────────
const estTok = (s) => Math.max(1, Math.ceil(s.length / 4));

// ─── Null pruner ──────────────────────────────────────────────────
function pruneNulls(obj) {
  if (Array.isArray(obj)) return obj.map(pruneNulls);
  if (obj !== null && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj))
      if (v !== null && v !== undefined) out[k] = pruneNulls(v);
    return out;
  }
  return obj;
}

function countNulls(obj, n = { v: 0 }) {
  if (Array.isArray(obj)) obj.forEach(i => countNulls(i, n));
  else if (obj !== null && typeof obj === 'object')
    for (const v of Object.values(obj)) v === null ? n.v++ : countNulls(v, n);
  return n.v;
}

// ─── Key utilities ────────────────────────────────────────────────
function collectKeys(obj, s = new Set()) {
  if (Array.isArray(obj)) obj.forEach(i => collectKeys(i, s));
  else if (obj !== null && typeof obj === 'object')
    for (const [k, v] of Object.entries(obj)) { s.add(k); collectKeys(v, s); }
  return s;
}

const ABBR = {
  firstName:'fn',  lastName:'ln',    email:'em',       emailAddress:'em',
  userId:'uid',    username:'un',     timestamp:'ts',   createdAt:'ca',
  updatedAt:'ua',  deletedAt:'da',   description:'dsc', status:'st',
  isActive:'act',  isEnabled:'en',   subscriptionType:'sub',
  lastLoginAt:'ll', profilePictureUrl:'pic', phoneNumber:'ph',
  preferences:'pref', orderId:'oid', customerId:'cid',
  productName:'pnm',  productId:'pid', unitPrice:'up',
  totalAmount:'tot',  discount:'dsc',  quantity:'qty',
  deliveredAt:'dlv',  metadata:'meta', category:'cat',
  attributes:'attr',  imageUrl:'img',  message:'msg',
  accessToken:'at',   refreshToken:'rt', expiresAt:'exp',
  accountId:'aid',    sessionId:'sid',   requestId:'rid',
};

function buildKeyMap(keys) {
  const map = {}, used = new Set(['id', 'ok', 'at']);
  for (const key of keys) {
    if (key.length <= 3) continue;
    if (ABBR[key] && !used.has(ABBR[key])) {
      map[key] = ABBR[key]; used.add(ABBR[key]); continue;
    }
    const parts = key.replace(/([A-Z])/g, '_$1').toLowerCase()
      .split(/[_\-\s]+/).filter(Boolean);
    let base = parts.map(p => p[0]).join(''), cand = base, n = 2;
    while (used.has(cand) || cand === key) cand = base + (n++);
    if (cand.length < key.length - 1) { map[key] = cand; used.add(cand); }
  }
  return map;
}

function applyKeyMap(obj, map) {
  if (Array.isArray(obj)) return obj.map(i => applyKeyMap(i, map));
  if (obj !== null && typeof obj === 'object')
    return Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [map[k] ?? k, applyKeyMap(v, map)])
    );
  return obj;
}

// ─── Columnar ─────────────────────────────────────────────────────
function isHomo(arr) {
  if (!Array.isArray(arr) || arr.length < 2) return false;
  if (!arr.every(i => i && typeof i === 'object' && !Array.isArray(i))) return false;
  const ref = Object.keys(arr[0]).sort().join('|');
  return arr.every(i => Object.keys(i).sort().join('|') === ref);
}

const toCol = (arr) =>
  Object.fromEntries(Object.keys(arr[0]).map(k => [k, arr.map(r => r[k])]));

function applyColumnar(obj) {
  if (isHomo(obj)) return toCol(obj);
  if (Array.isArray(obj)) return obj.map(applyColumnar);
  if (obj !== null && typeof obj === 'object')
    return Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [k, isHomo(v) ? toCol(v) : applyColumnar(v)])
    );
  return obj;
}

function countColumnar(obj, n = { v: 0 }) {
  if (isHomo(obj)) { n.v++; return n; }
  if (Array.isArray(obj)) obj.forEach(i => countColumnar(i, n));
  else if (obj !== null && typeof obj === 'object')
    for (const v of Object.values(obj)) isHomo(v) ? n.v++ : countColumnar(v, n);
  return n;
}

// ─── Output generators ────────────────────────────────────────────
function genDecoder(keyMap, hasCol) {
  const hasK = Object.keys(keyMap).length > 0;
  const rev  = Object.fromEntries(Object.entries(keyMap).map(([o, s]) => [s, o]));
  let out = '';

  if (hasK) out += `// ── Expand compressed keys ──────────────────────────────────
const KEY_MAP = ${JSON.stringify(rev, null, 2)};

function expandKeys(obj) {
  if (Array.isArray(obj)) return obj.map(expandKeys);
  if (obj !== null && typeof obj === 'object')
    return Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [KEY_MAP[k] ?? k, expandKeys(v)])
    );
  return obj;
}\n`;

  if (hasCol) out += `
// ── Columnar → array-of-objects ──────────────────────────────
function fromColumnar(data) {
  const keys = Object.keys(data);
  return Array.from({ length: data[keys[0]].length }, (_, i) =>
    Object.fromEntries(keys.map(k => [k, data[k][i]]))
  );
}\n`;

  out += '\n// ── Usage ───────────────────────────────────────────────────\n';
  if (hasK && hasCol) out += '// const rows = fromColumnar(expandKeys(payload).yourArrayField);';
  else if (hasK)      out += '// const decoded = expandKeys(payload);';
  else if (hasCol)    out += '// const rows = fromColumnar(payload.yourArrayField);';
  else                out  = '// No decoder needed — only whitespace was removed.';
  return out;
}

function genPrompt(keyMap, hasCol) {
  const hasK = Object.keys(keyMap).length > 0;
  if (!hasK && !hasCol)
    return '// No system prompt addition needed.\n// JSON structure is unchanged.';

  let out = `[COMPRESSED JSON — READ BEFORE PROCESSING]\n`;
  out += `This payload uses compact encoding to reduce token usage.\n\n`;

  if (hasK) {
    out += `KEY MAPPING (compressed → original):\n`;
    for (const [orig, short] of Object.entries(keyMap))
      out += `  ${short.padEnd(8)} = ${orig}\n`;
    out += '\n';
  }

  if (hasCol) {
    out += `COLUMNAR FORMAT:\n`;
    out += `Arrays use { key: [v1,v2,...] } instead of [{key:v1},{key:v2},...]\n`;
    out += `Each index i across all keys represents one record.\n\n`;
  }

  out += `INSTRUCTIONS:\n`;
  out += `- Use the key mapping above to interpret all field names\n`;
  if (hasCol) out += `- Reconstruct records by reading the same index across columnar keys\n`;
  out += `- Respond using the original (expanded) field names, not compressed ones\n`;
  out += `- Do not reference compressed key names in your output`;
  return out;
}

// ─── Syntax highlighter ───────────────────────────────────────────
function hlJSON(raw) {
  const esc = raw.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  return esc.replace(
    /"(?:[^"\\]|\\.)*"\s*:|"(?:[^"\\]|\\.)*"|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+\-]?\d+)?/g,
    tok => {
      if (/^".*"\s*:$/.test(tok))       return `<span style="color:${C.key}">${tok}</span>`;
      if (tok.charAt(0) === '"')         return `<span style="color:${C.str}">${tok}</span>`;
      if (tok==='true'||tok==='false')   return `<span style="color:${C.bool}">${tok}</span>`;
      if (tok==='null')                  return `<span style="color:${C.nul}">${tok}</span>`;
      return `<span style="color:${C.num}">${tok}</span>`;
    }
  );
}

// ─── Sample data ──────────────────────────────────────────────────
const SAMPLE = JSON.stringify({
  orders: [
    { orderId:'ORD-2024-001', customerId:'CUST-1001', productName:'Wireless Headphones',  quantity:2, unitPrice:79.99,  totalAmount:159.98, discount:null, status:'processing', createdAt:'2024-06-01T09:00:00Z', updatedAt:'2024-06-01T09:05:00Z', deliveredAt:null, metadata:null },
    { orderId:'ORD-2024-002', customerId:'CUST-1002', productName:'Mechanical Keyboard',  quantity:1, unitPrice:149.99, totalAmount:149.99, discount:null, status:'shipped',    createdAt:'2024-06-02T11:30:00Z', updatedAt:'2024-06-03T08:00:00Z', deliveredAt:null, metadata:null },
    { orderId:'ORD-2024-003', customerId:'CUST-1003', productName:'USB-C Hub',            quantity:3, unitPrice:39.99,  totalAmount:119.97, discount:null, status:'processing', createdAt:'2024-06-03T14:15:00Z', updatedAt:'2024-06-03T14:20:00Z', deliveredAt:null, metadata:null },
    { orderId:'ORD-2024-004', customerId:'CUST-1001', productName:'Monitor Stand',        quantity:1, unitPrice:89.99,  totalAmount:89.99,  discount:null, status:'delivered',  createdAt:'2024-05-28T10:00:00Z', updatedAt:'2024-06-01T16:45:00Z', deliveredAt:null, metadata:null },
    { orderId:'ORD-2024-005', customerId:'CUST-1004', productName:'Laptop Sleeve',        quantity:2, unitPrice:29.99,  totalAmount:59.98,  discount:null, status:'processing', createdAt:'2024-06-04T08:45:00Z', updatedAt:'2024-06-04T08:50:00Z', deliveredAt:null, metadata:null },
  ]
}, null, 2);

// ─── App ──────────────────────────────────────────────────────────
export default function App() {
  const [input,  setInput]  = useState(SAMPLE);
  const [opts,   setOpts]   = useState({ minify:true, pruneNulls:true, shortenKeys:true, columnar:true });
  const [tab,    setTab]    = useState('compressed');
  const [copied, setCopied] = useState({});

  // Parse input
  const parsed = useMemo(() => {
    try   { return { ok:true,  val:JSON.parse(input), err:null }; }
    catch (e) { return { ok:false, val:null, err:e.message }; }
  }, [input]);

  // Analysis of original (drives toggle subtitles)
  const analysis = useMemo(() => {
    if (!parsed.ok) return null;
    return {
      nulls:    countNulls(parsed.val),
      longKeys: [...collectKeys(parsed.val)].filter(k => k.length > 4).length,
      arrays:   countColumnar(parsed.val).v,
    };
  }, [parsed]);

  // Compression pipeline
  const result = useMemo(() => {
    if (!parsed.ok) return null;
    let data = parsed.val, keyMap = {}, hasCol = false;

    if (opts.pruneNulls)  data = pruneNulls(data);
    if (opts.shortenKeys) {
      keyMap = buildKeyMap(collectKeys(data));
      if (Object.keys(keyMap).length) data = applyKeyMap(data, keyMap);
    }
    if (opts.columnar && countColumnar(data).v > 0) {
      data = applyColumnar(data);
      hasCol = true;
    }

    const json = opts.minify ? JSON.stringify(data) : JSON.stringify(data, null, 2);
    return {
      json, keyMap, hasCol,
      decoder: genDecoder(keyMap, hasCol),
      prompt:  genPrompt(keyMap, hasCol),
    };
  }, [parsed, opts]);

  // Token maths
  const origTok = parsed.ok ? estTok(JSON.stringify(parsed.val)) : 0;
  const compTok = result    ? estTok(result.json) : 0;
  const pct     = origTok   ? Math.round((1 - compTok / origTok) * 100) : 0;

  const toggle = k => setOpts(p => ({ ...p, [k]: !p[k] }));

  const copy = (k, txt) => {
    navigator.clipboard.writeText(txt).then(() => {
      setCopied(p => ({ ...p, [k]: true }));
      setTimeout(() => setCopied(p => ({ ...p, [k]: false })), 2000);
    });
  };

  const activeContent = result
    ? (tab === 'compressed' ? result.json : tab === 'decoder' ? result.decoder : result.prompt)
    : '';

  const card = { background:C.surf, border:`1.5px solid ${C.bdr}`, borderRadius:10, padding:16 };

  return (
    <div style={{ minHeight:'100vh', background:C.bg, color:C.txt, fontFamily:"'Inter',system-ui,sans-serif", display:'flex', flexDirection:'column' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');
        *, *::before, *::after { box-sizing: border-box; }
        body, html { margin: 0; padding: 0; }
        textarea { resize:none; font-family:'JetBrains Mono',monospace; font-size:12.5px; line-height:1.75; }
        textarea:focus { outline: none; }
        textarea::placeholder { color: #3A3A4E; }
        ::-webkit-scrollbar { width:4px; height:4px; }
        ::-webkit-scrollbar-thumb { background:#2A2A36; border-radius:2px; }
      `}</style>

      {/* ── Header ── */}
      <div style={{ height:58, padding:'0 28px', background:C.surf, borderBottom:`1px solid ${C.bdr}`, display:'flex', alignItems:'center', justifyContent:'space-between', flexShrink:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:12 }}>
          <div style={{ width:36, height:36, borderRadius:10, background:C.acc, display:'grid', placeItems:'center', fontWeight:700, fontSize:16, color:'#09090B' }}>⚡</div>
          <div>
            <div style={{ fontWeight:700, fontSize:14, letterSpacing:'-0.3px' }}>LLM Payload Optimizer</div>
            <div style={{ fontSize:11, color:C.muted, marginTop:1 }}>compress JSON · cut tokens · lower API costs</div>
          </div>
        </div>
        <a href="https://digitalheroesco.com" target="_blank" rel="noopener noreferrer"
          style={{ padding:'7px 15px', border:`1px solid ${C.acc}`, borderRadius:8, color:C.acc, fontSize:12, fontWeight:600, textDecoration:'none' }}>
          Built for Digital Heroes
        </a>
      </div>

      {/* ── Body ── */}
      <div style={{ flex:1, padding:'20px 28px', display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>

        {/* LEFT — Input + controls */}
        <div style={{ display:'flex', flexDirection:'column', gap:12 }}>

          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
            <span style={{ fontSize:10, fontWeight:600, color:C.muted, letterSpacing:'0.12em', textTransform:'uppercase' }}>JSON Input</span>
            <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              {parsed.ok && (
                <span style={{ fontSize:11, color:C.muted, fontFamily:"'JetBrains Mono',monospace" }}>
                  ~{origTok.toLocaleString()} tokens
                </span>
              )}
              <button
                onClick={() => { setInput(SAMPLE); setTab('compressed'); }}
                style={{ fontSize:11, color:C.muted, background:'transparent', border:`1px solid ${C.bdr}`, borderRadius:5, padding:'3px 9px', cursor:'pointer', fontFamily:"'Inter',sans-serif" }}>
                Load sample
              </button>
            </div>
          </div>

          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={"Paste the JSON you're sending to an LLM API..."}
            spellCheck={false}
            style={{ ...card, flex:1, minHeight:300, color:parsed.ok ? C.txt : C.err, border:`1.5px solid ${input && !parsed.ok ? C.err+'55' : C.bdr}`, transition:'border-color 0.2s' }}
          />

          {!parsed.ok && input && (
            <div style={{ fontSize:11, color:C.err, fontFamily:"'JetBrains Mono',monospace", padding:'0 4px', marginTop:-4 }}>
              {parsed.err}
            </div>
          )}

          {/* Optimizations panel */}
          <div style={{ ...card, padding:'14px 16px', border:`1px solid ${C.bdr}` }}>
            <div style={{ fontSize:10, fontWeight:600, color:C.muted, letterSpacing:'0.12em', textTransform:'uppercase', marginBottom:12 }}>
              Optimizations
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
              {[
                { k:'minify',      label:'Minify',          sub:'Strip whitespace' },
                { k:'pruneNulls',  label:'Prune nulls',     sub:`${analysis?.nulls ?? 0} null values found` },
                { k:'shortenKeys', label:'Shorten keys',    sub:`${analysis?.longKeys ?? 0} verbose keys` },
                { k:'columnar',    label:'Columnar arrays', sub:`${analysis?.arrays ?? 0} eligible arrays` },
              ].map(({ k, label, sub }) => (
                <div key={k} onClick={() => toggle(k)}
                  style={{ display:'flex', alignItems:'flex-start', gap:10, padding:'10px 12px', background:opts[k] ? C.accBg : C.surf2, border:`1px solid ${opts[k] ? '#2A5E40' : C.bdr}`, borderRadius:8, cursor:'pointer', transition:'all 0.15s', userSelect:'none' }}>
                  <div style={{ width:15, height:15, borderRadius:4, background:opts[k] ? C.acc : 'transparent', border:`1.5px solid ${opts[k] ? C.acc : C.muted}`, display:'grid', placeItems:'center', flexShrink:0, marginTop:2 }}>
                    {opts[k] && <span style={{ color:'#09090B', fontSize:9, fontWeight:900, lineHeight:1 }}>✓</span>}
                  </div>
                  <div>
                    <div style={{ fontSize:12, fontWeight:600, color:opts[k] ? C.txt : C.muted, lineHeight:1.3 }}>{label}</div>
                    <div style={{ fontSize:10, color:C.muted, marginTop:3 }}>{sub}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT — Stats + Output */}
        <div style={{ display:'flex', flexDirection:'column', gap:12 }}>

          {/* Token comparison */}
          <div style={{ ...card, padding:'14px 20px', display:'flex', alignItems:'center', gap:16, border:`1px solid ${C.bdr}` }}>
            <div style={{ textAlign:'center', flex:1 }}>
              <div style={{ fontSize:28, fontWeight:700, fontFamily:"'JetBrains Mono',monospace", color:C.muted, letterSpacing:'-1.5px', lineHeight:1 }}>
                {parsed.ok ? origTok.toLocaleString() : '—'}
              </div>
              <div style={{ fontSize:9, color:C.muted, marginTop:5, textTransform:'uppercase', letterSpacing:'0.1em' }}>tokens before</div>
            </div>

            <div style={{ color:C.muted, fontSize:16, flexShrink:0 }}>→</div>

            <div style={{ textAlign:'center', flex:1 }}>
              <div style={{ fontSize:28, fontWeight:700, fontFamily:"'JetBrains Mono',monospace", color:result ? C.acc : C.muted, letterSpacing:'-1.5px', lineHeight:1 }}>
                {result ? compTok.toLocaleString() : '—'}
              </div>
              <div style={{ fontSize:9, color:C.muted, marginTop:5, textTransform:'uppercase', letterSpacing:'0.1em' }}>tokens after</div>
            </div>

            <div style={{ width:1, height:40, background:C.bdr, flexShrink:0 }} />

            <div style={{ textAlign:'center', minWidth:76, flexShrink:0 }}>
              <div style={{ fontSize:32, fontWeight:800, color:pct > 0 ? C.acc : C.muted, letterSpacing:'-2px', lineHeight:1 }}>
                {result && pct > 0 ? `−${pct}%` : '—'}
              </div>
              <div style={{ fontSize:9, color:C.muted, marginTop:5, textTransform:'uppercase', letterSpacing:'0.1em' }}>saved</div>
            </div>
          </div>

          {/* Tab switcher */}
          <div style={{ display:'flex', gap:3, background:C.surf2, padding:3, borderRadius:9, border:`1px solid ${C.bdr}`, flexShrink:0 }}>
            {[
              { k:'compressed', label:'Compressed JSON' },
              { k:'decoder',    label:'Decoder JS' },
              { k:'prompt',     label:'LLM Prompt' },
            ].map(({ k, label }) => (
              <button key={k} onClick={() => setTab(k)}
                style={{ flex:1, padding:'7px 4px', borderRadius:7, fontSize:11.5, fontWeight:600, border:'none', cursor:'pointer', fontFamily:"'Inter',sans-serif", transition:'all 0.15s', background:tab===k ? C.surf : 'transparent', color:tab===k ? C.txt : C.muted, boxShadow:tab===k ? '0 1px 3px rgba(0,0,0,0.4)' : 'none' }}>
                {label}
              </button>
            ))}
          </div>

          {/* Output panel */}
          <div style={{ ...card, flex:1, overflow:'auto', minHeight:260 }}>
            {result ? (
              tab === 'compressed' ? (
                <div
                  style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, lineHeight:1.75, whiteSpace:'pre', color:C.txt }}
                  dangerouslySetInnerHTML={{ __html: hlJSON(result.json) }}
                />
              ) : (
                <pre style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, lineHeight:1.75, color:tab==='decoder' ? C.str : C.muted, margin:0, whiteSpace:'pre-wrap' }}>
                  {activeContent}
                </pre>
              )
            ) : (
              <span style={{ color:C.muted, fontSize:12, fontFamily:"'Inter',sans-serif" }}>
                {parsed.ok ? 'Toggle optimizations to see output.' : 'Paste valid JSON to begin.'}
              </span>
            )}
          </div>

          {/* Copy button */}
          <button
            onClick={() => result && copy(tab, activeContent)}
            disabled={!result}
            style={{ padding:'10px 18px', background:copied[tab] ? C.accBg : C.surf2, color:copied[tab] ? C.acc : C.txt, border:`1px solid ${copied[tab] ? C.acc : C.bdr}`, borderRadius:8, fontSize:13, fontWeight:600, cursor:result ? 'pointer' : 'not-allowed', opacity:result ? 1 : 0.35, fontFamily:"'Inter',sans-serif", transition:'all 0.15s', flexShrink:0 }}>
            {copied[tab] ? '✓ Copied!'
              : tab === 'compressed' ? 'Copy Compressed JSON'
              : tab === 'decoder'    ? 'Copy Decoder Function'
              :                        'Copy LLM Prompt'}
          </button>
        </div>
      </div>

      {/* ── Footer ── */}
      <div style={{ padding:'13px 28px', borderTop:`1px solid ${C.bdr}`, background:C.surf, display:'flex', alignItems:'center', justifyContent:'space-between', flexShrink:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:14 }}>
          <span style={{ fontWeight:600, fontSize:13 }}>Shreshth</span>   {/* ← your full name */}
          <div style={{ width:1, height:14, background:C.bdr }} />
          <span style={{ color:C.muted, fontSize:13 }}>shreshthadlakha@gmail.com</span>  {/* ← your email */}
        </div>
        <span style={{ color:C.muted, fontSize:11, fontFamily:"'JetBrains Mono',monospace" }}>
          100% client-side · v1.0
        </span>
      </div>
    </div>
  );
}
