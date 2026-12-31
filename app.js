import { parseLead, parseProp, findDuplicates } from './leadparse.js';
import { parseCsv, csvKind, buildLaVozCandidates } from './lavoz.js';
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm';

const SUPABASE_URL = 'https://mgoffihhtcnksdhsqpyp.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1nb2ZmaWhodGNua3NkaHNxcHlwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI1NDA1MDcsImV4cCI6MjEwODExNjUwN30.3nejA0n3tkkbdwTpFSGwRKf5aKXG0Eb2ze22v3rHCS4';
const WEB = 'https://braierpropiedades.com';
const VERSION = '1.79.0';

// Cada pedido a la base lleva quién usa este dispositivo (Uriel o Bernardo). Así Cambios sabe quién hizo cada cambio y los avisos le llegan al otro.
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, storageKey: 'braier-crm-auth' },
  global: { fetch: (url, opts = {}) => { const h = new Headers(opts.headers); const v = S.viewer; if (v) h.set('x-crm-viewer', v); return fetch(url, { ...opts, headers: h }); } },
});

const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

const S = { wr: new Map(), wrOk: false, wrF: { q: null, p: null, op: 'Todas' }, pOrd: (() => { try { return localStorage.getItem('crm-pord') === 'nuevas' ? 'nuevas' : 'leads'; } catch { return 'leads'; } })(), owners: [], ownOk: false, ownF: 'todos', user: null, props: new Map(), details: [], offers: [], byKey: new Map(), people: [], links: [], changes: [],
  op: 'Todas', q: '', pf: 'Todos', pq: '', personOffer: null, ready: false,
  matches: [], externals: [], mf: 'nuevo', eop: 'Todas', eq: '',
  notes: [], notesBy: new Map(), fResp: 'todos', fTag: null, fInt: 'Todas', fTipo: null, fOrig: null, fProp: null, fInmo: '', fWa: '', fWhen: '', viewer: null, info: [], infoBy: new Map(), preg: [], pregBy: new Map(), infoDraft: {}, infoSent: '', fOpen: {},
  pubs: new Map(), imgs: new Map(), pubOk: false, pubF: { miss: false, old: false, op: 'Todas', zona: 'Todas', vista: 'tabla', cta: '' },
  drive: new Map(), driveOk: false, falF: { miss: false, col: null, op: 'Todas' }, pqF: { tab: 'pend', modo: 'prop', sec: {} }, pqOpen: new Set(), pqNum: null, pqMul: null };
S.viewer = (() => { const v = store.get('crm-viewer'); return v === 'uriel' || v === 'papa' ? v : null; })();

const OPS = ['Todas', 'Venta', 'Alquiler', 'Temporal'];
const ESTADOS = ['nuevo', 'contactado', 'visita', 'cerrado', 'descartado'];
const ORIGENES = ['WhatsApp', 'WhatsApp Business', 'ZonaProp', 'Marketplace', 'Instagram', 'Facebook', 'Web', 'La Voz', 'Cartel', 'Recomendación', 'Otro'];
const TIPOS_P = ['Interesado', 'Propietario', 'Inquilino', 'Colega', 'Otro'];
// 'Colega' es la marca de inmobiliaria: se ve en rojo y no se le contesta.
const isInmo = (p) => p.tipo === 'Colega';
// Filtro "Cuándo entró" de Personas.
const WHEN_L = { hoy: 'Hoy', ayer: 'Ayer', anteayer: 'Anteayer', '7': 'Últimos 7 días', '30': 'Últimos 30 días' };
function ofWhen(p, k) {
  if (!k) return true;
  const t = new Date(p.created_at), t0 = today0();
  if (k === 'hoy') return t >= t0;
  if (k === 'ayer') return t >= new Date(t0.getTime() - 864e5) && t < t0;
  if (k === 'anteayer') return t >= new Date(t0.getTime() - 2 * 864e5) && t < new Date(t0.getTime() - 864e5);
  return t >= new Date(Date.now() - Number(k) * 864e5);
}
// Lead problemático: no seguir la conversación (etiqueta interna 'problema', no se muestra como etiqueta común).
const isProb = (p) => (p.etiquetas || []).includes('problema');
const TIPO_P_LBL = { Colega: 'Inmobiliaria (no contestar)' };
const INTERES = ['', 'Alquiler', 'Compra', 'Temporal', 'Vender', 'Poner en alquiler', 'Tasación', 'Otro'];
const COMODIDADES = ['Balcón', 'Patio', 'Jardín', 'Terraza', 'Pileta', 'Quincho', 'Asador', 'Cochera', 'Baulera', 'Ascensor', 'Seguridad 24 h', 'Amoblado', 'Apto crédito', 'Gas natural', 'Aire acondicionado'];
// Atajos de búsqueda: tildan varios barrios a la vez. Nunca se guarda la zona, siempre el barrio.
const ZONA_GRUPOS = {
  Noroeste: ['Valle Escondido', 'Cerro de las Rosas', 'Urca', 'Villa Belgrano', 'Las Palmas'],
  Centro: ['Centro', 'General Paz', 'Güemes', 'Nueva Córdoba', 'Cofico', 'Alta Córdoba'],
  Sur: ['Manantiales', 'Docta', 'Zona Sur / Quintas de los Nores', "O'Higgins"],
};
const ZONAS = ['Valle Escondido', 'Cerro de las Rosas', 'Urca', 'Villa Belgrano', 'Centro', 'Nueva Córdoba', 'Cofico', 'Alta Córdoba', 'Güemes', 'Alberdi', 'Alto Alberdi', 'General Paz', 'Alto Paz', 'Maipú', 'Las Palmas', 'Manantiales', 'Docta', "O'Higgins", 'Chacra de la Merced', 'Zona Sur / Quintas de los Nores', 'Río Ceballos', 'Unquillo', 'Potrero de Garay', 'Parque Industrial / Monte Cristo', 'Otra'];
const SEARCH_INTS = ['Compra', 'Alquiler', 'Temporal'];
const CONTACTOS = ['Inmobiliaria', 'Colega', 'Propietario', 'Otro'];
const DORM_MIN = [['', 'Cualquiera'], ['1', '1 o más'], ['2', '2 o más'], ['3', '3 o más'], ['4', '4 o más'], ['5', '5 o más']];
const BANOS_MIN = [['', 'Cualquiera'], ['1', '1 o más'], ['2', '2 o más'], ['3', '3 o más'], ['4', '4 o más']];
const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
const stCls = (s) => 'st-' + String(s || '').split(' ')[0];
const ICON = {
  pYt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M9.6 8.2v7.6l6.6-3.8z"/></svg>',
  gear: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15z"/></svg>',
  pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  gdrive: '<svg viewBox="0 0 87.3 78" aria-hidden="true"><path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/><path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0-1.2 4.5h27.5z" fill="#00ac47"/><path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/><path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/><path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/><path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/></svg>',
  pen: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
  stop: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg>',
  key: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4"/><path d="M10.5 12.5 20 3m-4 4 3 3m-5-1 2 2"/></svg>',
  wa: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6a9.4 9.4 0 0 0-8.1 14.1L2.6 21.4l4.8-1.3A9.4 9.4 0 1 0 12 2.6z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path transform="translate(6.3 6.3) scale(.48)" fill="currentColor" d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.6.1.3 0 .7-.2 1z"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  plus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  share: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  pen: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16z"/></svg>',
  pIg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg>',
  pWab: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4a9.6 9.6 0 0 0-8.3 14.4L2.4 21.6l4.9-1.3A9.6 9.6 0 1 0 12 2.4z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><text x="12" y="16.3" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="900" font-size="11.5" fill="#fff">B</text></svg>',
  pMkt: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3.5 9.5 5 4h14l1.5 5.5"/><path d="M3.5 9.5c0 1.5 1.2 2.5 2.7 2.5S9 11 9 9.5c0 1.5 1.3 2.5 3 2.5s3-1 3-2.5c0 1.5 1.2 2.5 2.8 2.5s2.7-1 2.7-2.5z"/><path d="M5 12v8h14v-8"/><path d="M10 20v-4.5h4V20"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="2.6"/><path d="M17.5 14.2c2.5.2 4 2.2 4 5.3"/></svg>',
  waLogo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>',
  inmo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V4.5L14 3v18M14 9h6v12M2.5 21h19"/><path d="M7.5 8h3M7.5 12h3M7.5 16h3" stroke-linecap="round"/></svg>',
  cal: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>',
  doc: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM9 12h6M9 16h6"/></svg>',
  lista: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6h8M12 12h8M12 18h8"/></svg>',
  mas: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
  copy: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/></svg>',
  users: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M17 14c2.2.2 3.7 1.6 4.2 4"/></svg>',
  drive: '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.3 3h7.4l6.3 11H14.6z" fill="#FFBA00"/><path d="M8.3 3L2 14l3.7 6.4L12 9.4z" fill="#1FA463"/><path d="M5.7 20.4h12.6L22 14H9.4z" fill="#4285F4"/></svg>',
  cam: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M9 6l1.5-2h3L15 6"/></svg>',
};

/* ---------- utilidades ---------- */
let toastT;
function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('bad', bad); t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), bad ? 4200 : 2600);
}
function errMsg(e) {
  const m = String(e?.message || e || '');
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sin conexión. Probá de nuevo.';
  if (/Acceso denegado|permission|42501|row-level/i.test(m)) return 'Tu usuario no tiene permiso para esto.';
  if (/inválidos|22023/i.test(m)) return 'Algún dato no es válido. Revisalo.';
  if (/"Ambos"/.test(m)) return m;
  return 'No se pudo guardar. Probá de nuevo.';
}
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const endToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
function fmtWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso), t0 = today0(), diff = Math.floor((d - t0) / 86400000);
  const hh = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (diff === 0) return 'Hoy ' + hh;
  if (diff === 1) return 'Mañana ' + hh;
  if (diff === -1) return 'Ayer ' + hh;
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' + hh;
}
function fmtDay(iso) {
  const d = new Date(iso), t0 = today0(), diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - t0) / 86400000);
  const s = d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
  return diff === 0 ? 'Hoy, ' + s : diff === -1 ? 'Ayer, ' + s : cap(s);
}
const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
// Teléfono para leer en la lista: 351 123-4567 (Córdoba), 11 1234-5678 (Buenos Aires); si no se reconoce, como está cargado.
function telLegible(tel) {
  const w = waNumber(tel), raw = String(tel || '').trim();
  if (!/^549\d{10}$/.test(w)) return raw;
  const d = w.slice(3);
  if (d.startsWith('351')) return `351 ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.startsWith('11')) return `11 ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}
function waNumber(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('549') && d.length >= 12) d = d.slice(3); else if (d.startsWith('54') && d.length >= 12) d = d.slice(2); // ya trae el 54: normalizar el resto
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 12) d = d.replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2'); // código de área + 15 + número
  if ((d.length === 9 || d.length === 10) && d.startsWith('15')) d = d.slice(2); // 15 + número local de Córdoba
  if (d.length === 7 || d.length === 8) return '549351' + d;
  return d.length === 10 ? '549' + d : d;
}
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const fmtMoney = (n, cur) => (cur === 'USD' ? 'USD ' : '$') + Number(n).toLocaleString('es-AR');
const numOf = (v) => { const n = parseInt(String(v ?? '').replace(/\D/g, ''), 10); return Number.isFinite(n) && n > 0 ? n : null; };
// Avisos por los que consultó: salen de las líneas de notas "[fecha] Fuente · título (ref N / aviso N)".
function consultasDe(p) {
  const out = [];
  for (const line of (p.notas || '').split('\n')) {
    const m = /^\[[^\]]*\]\s*([^·\n]+?)\s*·\s*(.+?)\s*\((?:ref|aviso)\s*[^)]*\)/.exec(line);
    const t = m && m[2].trim();
    if (t && !out.some((x) => x.titulo === t)) out.push({ fuente: m[1].trim(), titulo: t });
  }
  return out.reverse();
}
// Texto corto de "Consultó por": primero las propiedades vinculadas del CRM, si no el título del aviso.
function consultoPor(p) {
  const ofs = offersOf(p);
  const names = ofs.length ? ofs.map((o) => o.name + (o.op ? ' · ' + o.op : '')) : consultasDe(p).map((c) => c.titulo);
  if (!names.length) return '';
  return names[0] + (names.length > 1 ? ` (+${names.length - 1} más)` : '');
}
// Último "Mensaje:" que escribió el cliente en la consulta (Zona Prop / La Voz).
function mensajeDe(p) {
  const m = [...(p.notas || '').matchAll(/Mensaje:\s*([^\n]+)/g)].pop();
  return m ? m[1].trim() : '';
}
function searchSummary(p) {
  const b = [];
  if (p.busca_tipos?.length) b.push(p.busca_tipos.join(', '));
  if (p.busca_zonas?.length) b.push(p.busca_zonas.join(', '));
  if (p.busca_dorm_min) b.push(p.busca_dorm_min + '+ dorm.');
  if (p.busca_banos_min) b.push(p.busca_banos_min + '+ baños');
  if (p.presupuesto_max) b.push('hasta ' + fmtMoney(p.presupuesto_max, p.presupuesto_moneda));
  if (p.busca_cochera) b.push('cochera');
  if (p.busca_mascotas) b.push('mascotas');
  return b.join(' · ');
}
const INT_F = [['Todas', 'Todas'], ['Compra', 'Compra'], ['Alquiler', 'Alquiler'], ['Temporal', 'Temporal'], ['Sin definir', 'Sin definir'], ['Otros', 'Vende / otros']];
const ofInt = (p, k) => k === 'Todas' || (k === 'Sin definir' ? !p.interes : k === 'Otros' ? !!p.interes && !SEARCH_INTS.includes(p.interes) : p.interes === k);
const ofTipo = (p, t) => !t || (p.busca_tipos || []).includes(t);
const hasSearch = (p) => SEARCH_INTS.includes(p.interes) && !!searchSummary(p);
function waLink(tel, text) {
  const n = waNumber(tel);
  return 'https://wa.me/' + (n.length >= 10 ? n : '') + '?text=' + encodeURIComponent(text);
}
function openWa(url) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }

/* ---------- datos: se baja solo lo que cambió ----------
   Cada tabla se baja entera una vez y queda guardada en memoria. Después, si alguien la cambia (acá o en otro celular),
   se piden solo los renglones nuevos o tocados desde la última vez (`at` es la fecha que lo dice) y se mezclan con lo guardado.
   Sin `at` (tablas chicas) se vuelve a bajar entera. `viva`: la base avisa sola cuando cambia. `ttl`: cada cuánto se vuelve a mirar si no avisa. */
const FUENTES = {
  props: { t: 'braier_properties', viva: true, pk: ['id'], at: 'updated_at', q: () => sb.from('braier_properties').select('id,card_title,title,location,price_label,operation,property_type,commercial_status,commercial_offers,published,catalog_archived,description,contract,created_at,updated_at') },
  details: { t: 'crm_offer_details', viva: true, pk: ['property_id', 'operation'], at: 'updated_at', q: () => sb.from('crm_offer_details').select('*') },
  people: { t: 'crm_people', viva: true, pk: ['id'], at: 'updated_at', ord: 'created_at', solo: (r) => r.activo, q: (d) => { const q = sb.from('crm_people').select('*'); return (d ? q : q.eq('activo', true)).order('created_at', { ascending: false }); } },
  links: { t: 'crm_person_offers', viva: true, borra: true, pk: ['person_id', 'property_id', 'operation'], at: 'created_at', q: () => sb.from('crm_person_offers').select('*') },
  changes: { t: 'crm_changes', viva: true, pk: ['id'], at: 'fecha_registro', ord: 'fecha_registro', max: 400, q: () => sb.from('crm_changes').select('*').order('fecha_registro', { ascending: false }).limit(400) },
  precio: { t: 'crm_changes', viva: true, pk: ['id'], at: 'fecha_registro', ord: 'fecha_registro', max: 2000, q: () => sb.from('crm_changes').select('id,property_id,operation,fecha_registro').or('categoria.eq.Precio,concepto.ilike.*precio*').order('fecha_registro', { ascending: false }).limit(2000) },
  notes: { t: 'crm_person_notes', viva: true, pk: ['id'], at: 'created_at', ord: 'created_at', max: 5000, q: () => sb.from('crm_person_notes').select('*').order('created_at', { ascending: false }).limit(5000) },
  matches: { t: 'crm_matches', viva: true, q: () => sb.from('crm_matches').select('*').order('created_at', { ascending: false }) },
  externals: { t: 'crm_external_listings', viva: true, q: () => sb.from('crm_external_listings').select('*').order('created_at', { ascending: false }) },
  preg: { t: 'crm_preguntas', ttl: 15e3, pk: ['id'], at: 'created_at', ord: 'created_at', max: 1000, desde: (q, x) => q.or(`created_at.gte."${x}",respondida_at.gte."${x}",aplicada_at.gte."${x}",estado.neq.aplicada`), q: () => sb.from('crm_preguntas').select('*').order('created_at', { ascending: false }).limit(1000) },
  info: { t: 'crm_info_nueva', ttl: 15e3, q: () => sb.from('crm_info_nueva').select('*').order('created_at', { ascending: false }).limit(600) },
  owners: { t: 'crm_owners', ttl: 15e3, q: () => sb.from('crm_owners').select('*').order('nombre') },
  visitas: { t: 'crm_visitas', ttl: 15e3, q: () => sb.from('crm_visitas').select('*').order('fecha_hora') },
  wr: { t: 'crm_respuestas_rapidas', ttl: 15e3, q: () => sb.from('crm_respuestas_rapidas').select('*') },
  wa: { t: 'crm_wa_chats', ttl: 15e3, pk: ['tel_key'], at: 'updated_at', q: () => sb.from('crm_wa_chats').select('tel_key,person_id,estado,resumen,resumen_at,avance,avance_motivo,avance_at,ultimo_in,ultimo_out,updated_at') },
  pubs: { t: 'crm_publications', ttl: 15e3, q: () => sb.from('crm_publications').select('*') },
  imgs: { t: 'braier_property_images', ttl: 6e5, q: () => sb.from('braier_property_images').select('property_id,url,sort_order') },
  drive: { t: 'crm_drive_fotos', ttl: 6e5, q: () => sb.from('crm_drive_fotos').select('*') },
};
// Lo que la base cambia sola (con sus triggers) cuando la app escribe en una tabla.
const ARRASTRA = { crm_people: ['crm_person_offers', 'crm_matches'], crm_person_notes: ['crm_people'], crm_visitas: ['crm_people'], crm_person_offers: ['crm_matches'], crm_external_listings: ['crm_matches'],
  crm_offer_details: ['braier_properties', 'crm_changes', 'crm_matches'], braier_properties: ['crm_changes', 'crm_matches'] };
const guardado = {}; // por fuente: { rows, last, t: cuándo se bajó, sucia, entera }
const tocadas = []; let enVivo = false, bajadaEntera = 0;
// Avisa que una tabla cambió. entera: no alcanza con pedir lo nuevo (se borró o se cambió algo que no deja fecha).
function ensuciar(tabla, entera) { for (const k in FUENTES) if (FUENTES[k].t === tabla && guardado[k]) { guardado[k].sucia = true; if (entera) guardado[k].entera = true; } }
function tocar(tabla, borra) { tocadas.push([tabla, borra]); ensuciar(tabla, borra || tabla === 'crm_person_offers'); for (const t of ARRASTRA[tabla] || []) ensuciar(t); }
// Toda escritura de la app pasa por acá y deja anotada la tabla que tocó.
{ const from = sb.from.bind(sb); sb.from = (t) => { const b = from(t); for (const m of ['insert', 'update', 'upsert', 'delete']) { const f = b[m].bind(b); b[m] = (...a) => { tocar(t, m === 'delete'); return f(...a); } } return b; }; }
const copia = (x) => typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x));
async function traer(k, mirar) {
  const F = FUENTES[k], g = guardado[k], vieja = g && F.ttl && Date.now() - g.t > F.ttl;
  if (g && !g.sucia && !vieja && !(mirar && F.viva)) return { data: copia(g.rows), error: null };
  if (g && mirar && F.borra) g.entera = true; // tabla donde se borra: lo borrado no se ve pidiendo solo lo nuevo
  const parcial = g && !g.entera && F.at && g.last;
  if (g) { g.sucia = false; g.entera = false; } // si cambia de nuevo mientras baja, vuelve a quedar marcada
  let q = F.q(parcial);
  // Dos minutos de margen: un cambio que tardó en guardarse no se pierde (se mezcla por clave, no se repite).
  if (parcial) { const x = new Date(new Date(g.last) - 12e4).toISOString(); q = F.desde ? F.desde(q, x) : q.gte(F.at, x); }
  let r; try { r = await q; } catch (error) { r = { data: null, error }; }
  if (r.error) { if (g) { g.sucia = true; if (!parcial) g.entera = true; } return r; }
  let rows = r.data;
  if (parcial) {
    const id = (x) => F.pk.map((c) => x[c]).join('|'), m = new Map((guardado[k] || g).rows.map((x) => [id(x), x]));
    for (const x of rows) m.set(id(x), x);
    rows = [...m.values()]; if (F.solo) rows = rows.filter(F.solo);
    if (F.ord) rows.sort((a, b) => new Date(b[F.ord]) - new Date(a[F.ord])); if (F.max) rows = rows.slice(0, F.max);
  }
  let last = parcial ? g.last : null; if (F.at) for (const x of r.data) if (x[F.at] && (!last || new Date(x[F.at]) > new Date(last))) last = x[F.at];
  const h = guardado[k] || {}; guardado[k] = { rows, last, t: Date.now(), sucia: !!h.sucia, entera: !!h.entera };
  return { data: copia(rows), error: null };
}
// mirar: pregunta también por lo que no avisó (al volver a la app o si se cortó el aviso en vivo).
async function loadAll(mirar) {
  if (Date.now() - bajadaEntera > 432e5) { for (const k in guardado) delete guardado[k]; bajadaEntera = Date.now(); } // cada 12 horas, de cero
  const ver = mirar === true || !enVivo, de = (k) => traer(k, ver);
  const [p, d, pe, l, c, mt, ex, nt, inf, prg] = await Promise.all(['props', 'details', 'people', 'links', 'changes', 'matches', 'externals', 'notes', 'info', 'preg'].map(de));
  for (const r of [p, d, pe, l, c, mt, ex]) if (r.error) throw r.error;
  S.notes = nt.error ? [] : [...nt.data].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  S.notesBy = new Map(); for (const n of S.notes) { if (!S.notesBy.has(n.person_id)) S.notesBy.set(n.person_id, []); S.notesBy.get(n.person_id).push(n); }
  S.info = inf.error ? [] : inf.data; S.infoBy = new Map(); for (const x of S.info) { const k = x.property_id + '|' + x.operation; if (!S.infoBy.has(k)) S.infoBy.set(k, []); S.infoBy.get(k).push(x); }
  S.preg = prg.error ? [] : prg.data; S.pregBy = new Map(); for (const x of S.preg) { const k = x.property_id + '|' + x.operation; if (!S.pregBy.has(k)) S.pregBy.set(k, []); S.pregBy.get(k).push(x); }
  S.matches = mt.data; S.externals = ex.data;
  S.props = new Map(p.data.map((x) => [x.id, x]));
  S.details = d.data; S.people = pe.data; S.links = l.data; S.changes = c.data;
  S.offers = S.details.map((det) => {
    const pr = S.props.get(det.property_id); if (!pr) return null;
    const o = (pr.commercial_offers || {})[det.operation] || {};
    return { key: det.property_id + '|' + det.operation, pid: det.property_id, op: det.operation, d: det, p: pr,
      name: o.card_title || pr.card_title, loc: o.location ?? pr.location ?? '', price: o.price_label || pr.price_label || '',
      status: o.commercial_status || pr.commercial_status || 'Disponible', desc: o.description ?? pr.description ?? '',
      contract: o.contract ?? pr.contract ?? '' };
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  S.byKey = new Map(S.offers.map((o) => [o.key, o]));
  try { const ow = await de('owners'); if (ow.error) throw ow.error; S.owners = ow.data; S.ownOk = true; }
  catch (e) { console.warn('owners', e); S.owners = []; S.ownOk = false; }
  try { const vi = await de('visitas'); if (vi.error) throw vi.error; S.visitas = vi.data; S.visOk = true; }
  catch (e) { console.warn('visitas', e); S.visitas = []; S.visOk = false; }
  try { const wr = await de('wr'); if (wr.error) throw wr.error; S.wr = new Map(wr.data.map((r) => [r.property_id + '|' + r.operation, r])); S.wrOk = true; }
  catch (e) { console.warn('rapidas', e); S.wr = new Map(); S.wrOk = false; }
  try { const wa = await de('wa'); if (wa.error) throw wa.error; S.wa = new Map(wa.data.filter((c) => c.person_id).map((c) => [c.person_id, c])); }
  catch (e) { console.warn('whatsapp', e); S.wa = new Map(); }
  await loadPubs(ver);
  await loadSync();
  S.ready = true;
}
/* Publicaciones: dónde está publicada cada oferta (Zona Prop, La Voz, etc.). Si falla no rompe el resto. */
async function loadPubs(ver) {
  try {
    const [pb, im, pc] = await Promise.all(['pubs', 'imgs', 'precio'].map((k) => traer(k, ver)));
    S.priceAt = new Map(); if (pc && !pc.error) for (const r of pc.data) { const k = r.property_id + '|' + r.operation; if (!S.priceAt.has(k)) S.priceAt.set(k, r.fecha_registro); }
    if (pb.error) throw pb.error;
    S.pubs = new Map(pb.data.map((r) => [r.property_id + '|' + r.operation + '|' + r.lugar, r])); S.pubOk = true;
    S.imgs = new Map(); S.foto = new Map(); if (!im.error) for (const r of im.data) { S.imgs.set(r.property_id, (S.imgs.get(r.property_id) || 0) + 1); const f = S.foto.get(r.property_id); if (r.url && (!f || (r.sort_order ?? 0) < (f.sort_order ?? 0))) S.foto.set(r.property_id, r); }
  } catch (e) { console.warn('pubs', e); S.pubOk = false; }
  try {
    const dr = await traer('drive', ver);
    if (dr.error) throw dr.error;
    S.drive = new Map(dr.data.map((r) => [r.property_id + '|' + r.operation, r])); S.driveOk = true;
  } catch (e) { console.warn('drive', e); S.drive = new Map(); S.driveOk = false; }
}
/* Copia automática a la planilla y a los Docs (la hace un script de Google; acá solo se muestra el estado). */
async function loadSync() {
  try {
    if (S.sync && Date.now() - S.sync.t < 15e3) return;
    const { data, error } = await sb.rpc('crm_sync_overview');
    if (error) throw error;
    S.sync = { t: Date.now(), lastPull: data?.last_pull || null, byKey: new Map((data?.items || []).map((x) => [x.property_id + '|' + x.operation, x])) };
  } catch (e) { console.warn('sync', e); S.sync = null; }
}
function syncLine(o) {
  const sy = S.sync; if (!sy || !sy.lastPull) return '';
  const it = sy.byKey.get(o.key); if (!it) return '';
  const t = it.last_ok_at ? new Date(it.last_ok_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  const day = it.last_ok_at ? fmtDay(it.last_ok_at).split(',')[0] : '';
  if (it.estado === 'ok') return `🟢 Planilla y Doc al día${t ? ' · ' + esc(day) + ' ' + t : ''}`;
  if (it.estado === 'error') return `🔴 No se pudo copiar a la planilla o al Doc. Se reintenta solo.<span style="display:block;opacity:.8">${esc(it.error)}</span>`;
  return 'Copiando a la planilla y al Doc… (tarda hasta 5 minutos)';
}
const clientsOf = (o) => leadsOf(o).filter((p) => !isInmo(p));
const leadsOf = (o) => S.links.filter((l) => l.property_id === o.pid && l.operation === o.op).map((l) => S.people.find((p) => p.id === l.person_id)).filter(Boolean);
const offersOf = (person) => S.links.filter((l) => l.person_id === person.id).map((l) => S.byKey.get(l.property_id + '|' + l.operation)).filter(Boolean);
const offerName = (pid, op) => S.byKey.get(pid + '|' + op)?.name || S.props.get(pid)?.card_title || 'Propiedad';
let mirarAlVolver = false;
const reloadSoon = debounce(async () => { const m = mirarAlVolver; mirarAlVolver = false; try { await loadAll(m); sinPisar(); } catch (e) { console.warn(e); } }, 700);
// Si están escribiendo en Inicio, se espera a que terminen para volver a dibujar: así no se corta lo que escriben.
const sinPisar = () => { const e = document.activeElement; if (e && e.matches('#gq,#infoTxt,[data-pqn],[data-hd]') && ['inicio', 'completar', 'ficha'].includes(route().view)) e.addEventListener('blur', () => setTimeout(render, 400), { once: true }); else render(); };

async function saveOffer(o, fields) {
  tocar('braier_properties'); tocar('crm_offer_details');
  const { error } = await sb.rpc('crm_update_offer', { p_property_id: o.pid, p_operation: o.op, p_fields: fields });
  if (error) throw error;
}
async function saveDetail(o, patch) {
  const { error } = await sb.from('crm_offer_details').update({ ...patch, updated_by: S.user?.email || '' }).eq('property_id', o.pid).eq('operation', o.op);
  if (error) throw error;
}
async function run(task, okMsg = 'Guardado') {
  const desde = tocadas.length;
  try { await task(); for (const [t, borra] of tocadas.slice(desde)) tocar(t, borra); const m = typeof okMsg === 'function' ? okMsg() : okMsg; if (m) toast(m); await loadAll(); render(); return true; }
  catch (e) { console.warn(e); toast(errMsg(e), true); return false; }
}

/* ---------- ruteo ---------- */
function route() {
  const h = decodeURIComponent(location.hash.slice(1) || 'inicio').replace(/^inicio\/completar/, 'completar'); // dirección de antes de la 1.72.0
  const [view, ...rest] = h.split('/');
  return { view, arg: rest.join('/') };
}
/* Volver atrás: cada pantalla recuerda hasta dónde se había bajado (por dirección), y al volver queda en el mismo lugar.
   history.state: { v } pantalla ya vista · { sheet, person } hay una hoja abierta encima (así el "atrás" del celular cierra la hoja y no la pantalla). */
const yDe = new Map(); let hashY = location.hash, volver = false;
try { history.scrollRestoration = 'manual'; } catch {}
window.addEventListener('scroll', () => { yDe.set(hashY, window.scrollY); }, { passive: true });
window.addEventListener('hashchange', () => {
  const st = history.state, vuelve = volver || !!(st && (st.v || st.sheet)), y = vuelve ? yDe.get(location.hash) || 0 : 0; volver = false;
  if (!st) history.replaceState({ v: 1 }, '');
  hashY = location.hash; closeSheet(true); render(); window.scrollTo(0, y); flot();
  if (st && st.person && S.ready) openPerson(st.person); // desde un lead se tocó su propiedad: al volver, sigue en el lead
});
window.addEventListener('popstate', () => {
  if (location.hash !== hashY || !(history.state && history.state.base)) return; // cambió de pantalla: lo atiende hashchange
  if ($('#sheet').classList.contains('show')) sheetVolver(); else history.back(); // la hoja ya se había cerrado con un botón: ese paso no cuenta
});

// Numeritos del menú: rojo lo que hay que hacer (leads sin contestar, propiedades sin completar, cambios sin ver); celeste, cuántas propiedades activas hay.
function tabNum(t, n, dice) {
  const a = document.querySelector(`#tabs a[data-tab=${t}]`); if (!a) return;
  a.classList.toggle('has-new', n > 0); a.dataset.n = n > 999 ? '999+' : String(n);
  if (n) a.setAttribute('aria-label', a.textContent.trim() + ', ' + dice); else a.removeAttribute('aria-label');
}
// Contar las incompletas revisa todas las fichas: se hace una sola vez por cada bajada de datos y después de dibujar, para no frenar la pantalla.
let compDe = null, compT = 0;
function tabComp() {
  if (compDe === S.offers) return;
  clearTimeout(compT); compT = setTimeout(() => { compDe = S.offers; const n = physCount(pubOffers().filter((o) => !hNada(o))); tabNum('completar', n, hPl(n, 'propiedad sin completar', 'propiedades sin completar')); }, 80);
}
function render() {
  if (!S.ready) return;
  const { view, arg } = route();
  const tabOf = { ficha: 'propiedades', externas: 'propiedades', publicaciones: 'propiedades', faltantes: 'propiedades', propietarios: 'propiedades', rapidas: 'propiedades', matches: 'inicio', preguntas: 'completar' };
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (tabOf[view] || view)));
  if (view !== 'cambios') { S.chMax = 60; S.chSince = undefined; S.chWho = 'todos'; }
  if (view !== 'preguntas' && view !== 'completar' && view !== 'ficha' && view !== 'rapidas') S.pqNum = null;
  if (!store.get('crm-ch-seen') && S.changes[0]) store.set('crm-ch-seen', S.changes[0].fecha_registro);
  const nNew = view === 'cambios' ? 0 : unseenChanges(), nSin = hLeads().filter(hSin).length, nAct = physCount(pubOffers());
  tabNum('cambios', nNew, hPl(nNew, 'cambio nuevo', 'cambios nuevos'));
  tabNum('personas', nSin, hPl(nSin, 'lead sin contestar', 'leads sin contestar'));
  tabNum('propiedades', nAct, hPl(nAct, 'propiedad activa', 'propiedades activas'));
  tabComp();
  $('#shareBar').innerHTML = '';
  $('#tabs').classList.remove('hide');
  $('#main').classList.toggle('wide', view === 'publicaciones' || view === 'faltantes');
  if (view === 'propiedades') { vProps(); return bandify(); }
  if (view === 'publicaciones') { vPubs(); return bandify(); }
  if (view === 'faltantes') { vFalt(); return bandify(); }
  if (view === 'propietarios') { vOwners(); return bandify(); }
  if (view === 'rapidas') { if (arg) return vRapida(arg); vRapidas(); return bandify(); }
  if (view === 'ficha') { const [fk, sec] = arg.split('/'); vFicha(fk); // la parte (cond, desc, datos) se abre una sola vez y sale de la dirección
    if (sec) { const y = yDe.get(hashY); history.replaceState(history.state || { v: 1 }, '', '#ficha/' + encodeURIComponent(fk)); hashY = location.hash; yDe.set(hashY, y || 0); const o = S.byKey.get(fk); if (o) setTimeout(() => fiAbre(o, sec), 60); } return; }
  if (view === 'externas') { vExternas(); return bandify(); }
  if (view === 'preguntas') { vPreguntas(); return bandify(); }
  if (view === 'matches') return vMatches();
  if (view === 'personas') { vPersonas(); $('#top').classList.add('topq'); return bandify(); }
  if (view === 'cambios') { vCambios(); return bandify(); }
  if (view === 'completar') return vCompletar(arg);
  return vInicio(arg);
}
function top(title, sub = '', opts = {}) {
  $('#top').classList.remove('topx', 'topq', 'topfi');
  $('#top').innerHTML = `${opts.back ? `<button class="back" data-act="back">${ICON.back}${esc(opts.back)}</button>` : ''}
    <div class="tt"><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
    ${opts.right || ''}`;
}
// Propiedades y sus secciones: el panel de filtros pasa a ser parte de la franja de arriba (no una burbuja aparte).

/* Filtros elegidos, flotando arriba cuando el panel de filtros ya no se ve. Lee el panel de la franja, así sirve para todas las secciones.
   Tocar el nombre vuelve a los filtros; la cruz saca ese filtro. */
function flotL() {
  const fp = $('#top .topf'), L = []; if (!fp) return L;
  const inp = fp.querySelector('input'); if (inp && inp.value.trim()) L.push({ k: 'Buscar', v: inp.value.trim(), off: () => { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); } });
  fp.querySelectorAll('.chips').forEach((g) => { const on = g.querySelector('.chip.on'), uno = g.querySelector('.chip'); if (!on || on === uno) return; const c = on.cloneNode(true); c.querySelector('.cnt')?.remove(); L.push({ k: '', v: c.textContent.trim(), op: on.dataset.v, off: () => uno.click() }); });
  fp.querySelectorAll('.fsel.on').forEach((f) => { const sl = f.querySelector('select'); L.push({ k: f.querySelector('.fk').textContent, v: f.querySelector('.fv').textContent, off: () => { sl.selectedIndex = 0; sl.dispatchEvent(new Event('change', { bubbles: true })); } }); });
  if (S.ownF !== 'todos' && fp.querySelector('[data-act=ownf]')) L.push({ k: 'Propietario', v: ownFLabel(), off: () => { S.ownF = 'todos'; render(); } });
  if (fp.querySelector('.ordb.on')) L.push({ k: 'Orden', v: 'Últimas', off: () => fp.querySelector('.ordb').click() });
  return L;
}
let flotOn = false;
function flot() {
  const el = $('#flot'); if (!el) return;
  const ver = $('#top').getBoundingClientRect().bottom < 60, L = ver ? flotL() : [], bk = ver && $('#top .back');
  el.innerHTML = (bk ? `<button class="back" data-act="back">${bk.innerHTML}</button>` : '') + L.map((x, i) => `<span class="fpill"><button data-fl="up">${x.k ? `<small>${esc(x.k)}</small>` : ''}<b>${esc(x.v)}</b></button><button class="fx" data-fl="${i}" aria-label="Quitar ${esc(x.v)}">×</button></span>`).join('');
  el.classList.toggle('show', !!L.length || !!bk); flotOn = ver;
}
document.addEventListener('click', (e) => { if (e.target.closest?.('[data-volver]')) volver = true; });
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-fl]'); if (!b) return;
  if (b.dataset.fl === 'up') return window.scrollTo({ top: 0, behavior: 'smooth' });
  const x = flotL()[+b.dataset.fl]; if (!x) return; x.off(); window.scrollTo(0, 0); flot();
});
window.addEventListener('scroll', () => { if (($('#top')?.getBoundingClientRect().bottom < 60) !== flotOn) flot(); }, { passive: true });
function bandify() {
  const t = $('#top'), fp = $('#main .view > .fpanel');
  if (!fp) return;
  fp.classList.add('topf'); t.classList.add('topx'); t.appendChild(fp); flot();
}

/* ---------- Inicio (Leads y Estadísticas) y Completar ----------
   Cada una tiene su dirección (#inicio, #inicio/estadisticas, #completar, #completar/<propiedad>): así anda el "atrás" del celular. */
const H = { lf: 'todos', vi: 'prop', ab: null, mas: {}, yo: new Set(), set: null, undo: null, cf: 'falta', ord: ['mas', 'menos', 'nuevas'].includes(store.get('crm-cord')) ? store.get('crm-cord') : 'leads', tx: 'ds', cola: null, snap: null, nw: null, dn: null, ns: 'leads', per: 0, op: '', det: null, bus: '' };
const hTab = (arg) => /^(estadisticas|numeros)/.test(arg) ? 'num' : 'leads';
const hIr = (k) => '#completar/' + encodeURIComponent(k);
const hPl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const hSum = (l, f) => l.reduce((a, x) => a + f(x), 0);
// Pestaña Completar: la lista de propiedades con lo que les falta, y adentro de cada una sus preguntas.
function vCompletar(key) {
  const o = key && S.byKey.get(key);
  if (!o) top('Completar', `${hPl(physCount(pubOffers()), 'propiedad', 'propiedades')} · ${hPl(pubOffers().length, 'publicación', 'publicaciones')}`);
  const h = hComp(key); // también arma el orden de la lista (H.cola)
  if (o) { const { j, n, otra } = hOrden(o); top(`${j + 1} de ${n}`, '', { back: 'Todas', right: `<span class="hnav"><a class="hx" href="${hIr(otra(-1))}" aria-label="Propiedad anterior">‹</a><a class="hx" href="${hIr(otra(1))}" aria-label="Propiedad siguiente">›</a></span>` }); }
  $('#main').innerHTML = `<div class="view hview"><div id="hbody">${h}</div></div>`; flot();
}
function vInicio(arg = '') {
  const tab = hTab(arg), t = $('#top');
  t.classList.remove('topq', 'topfi'); t.classList.add('topx');
  t.innerHTML = `<div class="hhd"><div class="brand"><img src="https://braierpropiedades.com/media/ui/logo.png" alt=""><h1>Braier Propiedades</h1></div><button class="gear" data-act="settings" aria-label="Ajustes">${ICON.gear}</button></div>
    <label class="search hbus">${ICON.search}<input id="gq" placeholder="Buscar propiedad o persona" enterkeyhint="search" aria-label="Buscar" value="${esc(H.bus)}"></label>`;
  const nSin = hLeads().filter(hSin).length;
  const tb = (id, href, n, sub) => `<a href="${href}" role="tab" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}"><b>${n}</b>${sub}</a>`;
  $('#main').innerHTML = `<div class="view hview"><div class="htabs" role="tablist" aria-label="Inicio">
      ${tb('leads', '#inicio', 'Leads', nSin ? `<em class="am"><i>${nSin}</i> sin contestar</em>` : '<em class="ve">Todo contestado</em>')}
      ${tb('num', '#inicio/estadisticas', 'Estadísticas', '')}</div>
    <div id="hbody">${H.bus ? hBuscar() : healthAlert() + (tab === 'num' ? hNum() : hVLeads())}</div></div>`;
  $('#gq').addEventListener('input', debounce((e) => { H.bus = e.target.value.trim(); $('#hbody').innerHTML = H.bus ? hBuscar() : ''; if (!H.bus) vInicio(route().arg); }, 180));
}
function hBuscar() {
  const q = normTxt(H.bus), num = q.replace(/\D/g, ''), ps = S.offers.filter((o) => normTxt(o.name + ' ' + o.loc).includes(q)).slice(0, 8), pe = S.people.filter((p) => normTxt(p.nombre).includes(q) || (num.length > 3 && String(p.telefono || '').replace(/\D/g, '').includes(num))).slice(0, 15);
  return `<h2>Propiedades</h2>${ps.map((o) => `<div class="hgr"><a class="hgb" href="#ficha/${encodeURIComponent(o.key)}"><span class="hgt"><b>${esc(o.name)}</b><small>${esc(o.op)} · ${esc(o.status)}</small></span><em>›</em></a></div>`).join('') || '<p class="hs">Ninguna.</p>'}
    <h2>Personas</h2>${pe.map((p) => hFila(p, true)).join('') || '<p class="hs">Ninguna.</p>'}`;
}

/* --- Leads --- */
const hLeads = () => clientes().filter((p) => p.activo !== false);
const hSin = (p) => p.estado === 'nuevo' && !isProb(p);
// "Seguimiento": ya se le escribió y la agenda dice que toca volver a escribirle hoy o antes.
const hSeg = (p) => p.estado === 'contactado' && !!p.proxima_fecha && new Date(p.proxima_fecha) <= endToday();
const H_F = { todos: ['Total', () => true], sin: ['Sin contestar', hSin], seg: ['Seguimiento', hSeg], cont: ['Contestados', (p) => !hSin(p)], hoy: ['Hoy', (p) => ofWhen(p, 'hoy')], ayer: ['Ayer', (p) => ofWhen(p, 'ayer')], d7: ['7 días', (p) => ofWhen(p, '7')], d30: ['30 días', (p) => ofWhen(p, '30')] };
// Al escribirle a alguien, su renglón no cambia de lugar hasta cambiar de filtro: evita tocar a otra persona sin querer.
const hSinO = (p) => hSin(p) || H.yo.has(p.id);
const hOrd = (a, b) => hSinO(b) - hSinO(a) || new Date(b.created_at) - new Date(a.created_at);
const hCont = (p) => notesOf(p).find((n) => n.tipo === 'whatsapp' || n.tipo === 'llamada');
function hEstado(p) {
  if (isProb(p)) return '<span class="ro">no seguir</span>';
  if (p.estado === 'nuevo') return `<span class="am">${esc(fmtAgo(p.created_at))}</span>`;
  if (p.estado === 'visita') return '<span class="ve">visita</span>';
  if (p.estado !== 'contactado') return esc(p.estado);
  const n = hCont(p), w = n ? who(noteWho(n)).label : ''; return n ? `${w && w !== 'Registro' ? (w === 'Bernardo' ? 'Berna' : esc(w)) + ', ' : ''}${esc(fmtAgo(n.created_at))}` : 'contactado';
}
function hFila(p, conProp) {
  const tel = p.telefono && waNumber(p.telefono).length >= 10, o = conProp ? offersOf(p)[0] : null, c = p.estado === 'nuevo' ? '' : p.estado === 'visita' ? 'v' : 'c';
  return `<div class="hle"><button data-act="person" data-id="${esc(p.id)}"><i class="hdot ${c}"></i><span><strong>${esc(p.nombre || 'Sin nombre')}</strong>${o ? `<small>${esc(o.name)}</small>` : ''}</span><small class="hst">${hEstado(p)}</small></button>${tel && !isProb(p) && !isInmo(p)
    ? `<button class="hwa ${p.estado === 'nuevo' ? '' : 'ya'}" data-act="hWa" data-id="${esc(p.id)}" aria-label="Abrir el WhatsApp de ${esc(p.nombre)}">${ICON.waLogo}</button>` : `<button class="hwa no" data-act="person" data-id="${esc(p.id)}" aria-label="${tel ? 'No se le escribe' : 'Sin teléfono'}">${ICON.waLogo}</button>`}</div>`;
}
function hVLeads() {
  const all = hLeads(), sel = H.set, pasa = (p) => H.yo.has(p.id) || (sel ? sel.ids.has(p.id) : H_F[H.lf][1](p)), ls = all.filter(pasa);
  const tile = (k) => { const n = all.filter(H_F[k][1]).length; return `<button class="${!sel && H.lf === k ? 'on' : ''} ${k === 'sin' && n ? 'al' : ''}" aria-pressed="${!sel && H.lf === k}" data-act="hLf" data-v="${k}"><b>${n}</b>${H_F[k][0]}</button>`; };
  const lim = (k, a, pr) => { const n = H.mas[k] || 10; return a.slice(0, n).map((p) => hFila(p, pr)).join('') + (a.length > n ? `<button class="hlk" data-act="hMas" data-v="${esc(k)}">Ver ${Math.min(30, a.length - n)} más de ${a.length - n}</button>` : ''); };
  let body;
  if (!ls.length) body = '<p class="hs" style="padding:14px 2px">No hay leads en este grupo.</p>';
  else if (H.vi === 'todos') body = lim('todos', [...ls].sort(hOrd), true);
  else {
    // La barra verde de cada propiedad se llena con todos sus leads contestados, sin importar el filtro elegido.
    const by = new Map(), add = (k, p) => { if (!by.has(k)) by.set(k, []); by.get(k).push(p); }, ids = new Map(all.map((p) => [p.id, p])), conP = new Set();
    for (const l of S.links) { const p = ids.get(l.person_id), k = l.property_id + '|' + l.operation; if (p && S.byKey.has(k)) { conP.add(p.id); add(k, p); } }
    for (const p of all) if (!conP.has(p.id)) add('__sin', p);
    body = [...by].map(([k, t]) => ({ k, t, o: S.byKey.get(k), l: t.filter(pasa).sort(hOrd), s: t.filter(hSin).length, so: t.filter(hSinO).length })).filter((g) => g.l.length)
      .sort((a, b) => !a.o - !b.o || b.so - a.so || b.t.length - a.t.length).map(({ k, t, o, l, s }) => {
        const on = H.ab === k, ok = t.length - s, pc = Math.floor(ok / t.length * 100);
        return `<div class="hgr ${on ? 'on' : ''}"><button class="hgb hfill" style="--p:${pc}%" data-act="hAb" data-v="${esc(k)}" aria-expanded="${on}"><span class="hgt"><b>${esc(o ? o.name : 'Sin propiedad asociada')}</b><small>${o ? esc(o.op) + (o.status === 'Disponible' ? '' : ` · <span class="am">${esc(o.status)}</span>`) + ' · ' : ''}${ok} de ${t.length} contestados</small></span><span class="hnu">${s ? `<b class="am">${s}</b><small>sin contestar</small>` : '<b class="ve">✓</b><small>al día</small>'}</span><em>›</em></button>${on ? `<div class="hin">${lim(k, l)}</div>` : ''}</div>`;
      }).join('');
  }
  return `<div class="hpan htt">${Object.keys(H_F).map(tile).join('')}</div>
    ${sel ? `<div class="hdet"><span>${esc(sel.t)}: ${sel.ids.size}</span><button class="hlk" data-act="hLf" data-v="todos">Quitar</button></div>` : ''}
    ${visitasInicio()}
    <div class="hseg">${[['prop', 'Por propiedad'], ['todos', 'Todos juntos']].map(([v, n]) => `<button class="${H.vi === v ? 'on' : ''}" aria-pressed="${H.vi === v}" data-act="hVi" data-v="${v}">${n}</button>`).join('')}</div>
    <div class="hpan hlis">${body}</div><a class="hlk" href="#personas">Abrir la sección Personas ›</a>
    ${H.undo ? `<div class="zpundo" role="status"><span>Se abrió el chat de ${esc(firstName(H.undo.n))}. Pasa a contestados.</span><button data-act="hUndo">Deshacer</button></div>` : ''}`;
}
let hUndoT;
function hWa(p) {
  const antes = { id: p.id, n: p.nombre || 'esa persona', patch: { estado: p.estado, responsable: p.responsable, etiquetas: p.etiquetas || [] } };
  H.yo.add(p.id); clearTimeout(hUndoT);
  H.undo = p.estado === 'nuevo' ? antes : null;
  openWaSheet(p, true);
  hUndoT = setTimeout(() => { H.undo = null; document.querySelector('.hview .zpundo')?.remove(); }, 12000);
}

/* --- Completar --- */
const HT = { ds: 'Descripción', wa: 'WhatsApp', fi: 'Ficha', we: 'Web' };
const H_WEB = ['precio', 'dorm', 'banos', 'm2', 'terreno', 'cochera'];
const hSuma = (q) => !!q.gap && q.gap.pr === 3; // las que solo la hacen más linda: no cuentan como faltante
const hResp = (o, g) => (S.pregBy.get(o.key) || []).some((r) => r.estado !== 'pendiente' && r.respuesta !== 'No sé' && r.pregunta === g.q(o));
// Qué le falta a cada una de las cuatro piezas. k: el dato, n: cómo se nombra.
function hFalta(o) {
  const it = (g) => ({ k: g.k, n: g.n }), a = wrAudit(o), ds = dsFalta(o).map(it);
  const fi = GAPS.filter((g) => g.f && g.pr !== 3 && g.app(o) && g.miss(o) && !gCerrado(o, g) && !hResp(o, g)).map(it);
  const wa = a.st === 'falta' ? GAPS.filter((g) => !g.po && (g.wa || (!g.ds && g.f)) && g.pr !== 3 && g.app(o) && g.miss(o) && !gCerrado(o, g)).map(it) : a.l.map((i) => ({ k: i.k === 'num' ? 'num-' + i.w.k : i.k === 'linea' ? 'linea-' + normTxt(i.t).replace(/[^a-z0-9]+/g, '-') : i.k, n: i.t, i }));
  const we = [...ds, ...fi.filter((x) => H_WEB.includes(x.k) && !ds.some((y) => y.k === x.k))];
  // Lo que ya contestaron y espera la próxima pasada no es un faltante: va aparte (cam), con la respuesta que lo cubre.
  const f = { ds, wa, fi, we }, cam = {};
  for (const t of Object.keys(f)) { cam[t] = []; f[t] = f[t].filter((m) => { const r = hCam(o, m); if (r) cam[t].push({ ...m, r }); return !r; }); }
  return { ...f, cam, sinWa: a.st === 'falta' };
}
// La pregunta que corresponde a algo que falta, tal como queda guardada al contestarla.
const UBI_Q = '¿Qué ubicación ponemos en la respuesta de WhatsApp?';
function hPide(o, m) {
  const g = wrGapF(m.k); if (g) return g.q(o);
  return m.k === 'dia' ? wrDiaQ(o) : m.k === 'ubicacion' ? UBI_Q : m.i && m.i.k === 'num' ? m.i.w.q : m.i && m.i.k === 'linea' ? wrLineaQ(m.i.t) : '';
}
const hVale = (r) => r.estado === 'respondida' && r.respuesta !== 'No sé';
function hCam(o, m) {
  if (m.i && m.i.r) return hVale(m.i.r) ? m.i.r : null; const q = hPide(o, m);
  return (q && wrRows(o).find((r) => hVale(r) && r.pregunta === q)) || S.preg.find((r) => r.created_by !== 'app' && r.property_id === o.pid && hVale(r) && wrMatch(m.i || { k: m.k }, r)) || null;
}
/* Red de seguridad: todo lo que figura como faltante tiene que poder contestarse. Si algo quedó sin pregunta (y no se arregla
   pasando un dato que ya está cargado, ni es que el texto quedó largo), acá se arma. */
function hHuerf(o, Q) {
  const todos = (f) => [...f.wa, ...f.ds, ...f.fi], out = [], M = todos(hFalta(o)).filter((m) => m.k !== 'largo' && !hPreg(m, Q)); if (!M.length) return out;
  const s = txSync(o), y = { ...o, desc: s.ds || o.desc, d: { ...o.d, ...(s.wa ? { condiciones_requisitos: s.wa } : {}) } }, quedan = s.wa || s.ds ? todos(hFalta(y)) : M;
  for (const m of M) {
    if (!quedan.some((x) => x.k === m.k) || hPreg(m, out)) continue;
    const cl = S.preg.find((r) => r.created_by !== 'app' && r.estado === 'pendiente' && (r.property_id === o.pid || (m.i && m.i.k === 'num')) && wrMatch(m.i || { k: m.k }, r));
    if (cl) { out.push(pqDeco(cl, o)); continue; }
    const pregunta = hPide(o, m), g = wrGapF(m.k === 'dia' ? 'fecha' : m.k); if (!pregunta || (!g && m.k !== 'ubicacion')) continue;
    const v = !g ? o.loc : g.f ? (g.w === 'o' ? o.price : o.d[g.f]) : '', ya = !gVacio(v) && m.k !== 'dia' ? [{ t: 'Lo que ya está cargado: ' + short(String(v), 70), v: String(v) }] : [];
    const ubi = (y, x) => { const L = wrText(y).split('\n'), j = L.findIndex((l) => !l.trim()); L.splice(j < 0 ? L.length : j, 0, '📍 ' + x); return wrFin(y, L); };
    const gap = { ...(g || { n: 'ubicación', pr: 2, op: () => [{ t: 'Otra ubicación', txt: true, save: true }] }), k: m.k, q: () => pregunta, miss: (z) => todos(hFalta(z)).some((x) => x.k === m.k),
      ...(m.k === 'dia' ? { patch: (z, x) => wrPatch(z, 'fecha', x) } : m.k === 'ubicacion' ? { patch: ubi } : {}) };
    out.push({ id: 'gap~' + m.k + '~' + o.key, gap, also: [], property_id: o.pid, operation: o.op, pregunta, os: [...ya, ...gap.op(o)], multi: gap.multi, pri: pqPri(o, typeof gap.pr === 'function' ? gap.pr(o) : gap.pr), use: 'Para completar los textos' });
  }
  return out;
}
// Cuándo pasa Claude a ordenar lo contestado (hora de Córdoba).
const PASADAS = ['8:43', '11:43', '14:43', '17:43', '19:43'];
function hProx() { const d = new Date(), x = d.getHours() * 60 + d.getMinutes(), p = PASADAS.find((t) => { const [h, m] = t.split(':'); return h * 60 + +m > x; }); return p ? 'hoy a las ' + p : 'mañana a las ' + PASADAS[0]; }
const hLargo = (o) => wrLen(wrText(o)) - QR_MAX;
// Qué queda por hacer cuando ya no hay preguntas: nada (está en camino), acortar o pasar un dato de un lado al otro.
const hQueda = (f) => { const l = [...f.wa, ...f.ds, ...f.fi]; return !l.length ? 'cam' : l.some((m) => m.k === 'largo') ? 'largo' : 'pasar'; };
const HQ = { cam: 'todo contestado, Claude lo está pasando', largo: 'hay que acortar la respuesta de WhatsApp', pasar: 'falta pasar un dato a los textos' };
const hLista = (o, f, t) => !f[t].length && !f.cam[t].length && !(t === 'wa' && f.sinWa) && !((t === 'ds' || t === 'we') && !String(o.desc || '').trim());
// La pregunta que resuelve algo que falta (del catálogo, de un renglón suelto o de las que deja Claude).
const hPreg = (x, Q) => Q.find((q) => q.gap && q.gap.k === x.k) || Q.find((q) => !q.gap && (x.i ? x.i.r === q || wrMatch(x.i, q) : pqTemas(q.pregunta).some((t) => t[0] === x.k)));
// A qué piezas va un dato. Null: lo reparte Claude en la próxima pasada.
function hVa(q) {
  const g = q.gap ? GAPS.find((x) => x.k === q.gap.k) : null; if (!g) return q.gap ? ['wa'] : null;
  return ['ds', 'wa', 'fi', 'we'].filter((t) => t === 'fi' ? g.f : t === 'wa' ? !g.po && (g.wa || !g.ds) : t === 'ds' ? g.ds : g.ds || H_WEB.includes(g.k));
}
const hEst = (o) => { const Q = pqOf(o, true), n = Q.filter((q) => !hSuma(q)).length, f = hFalta(o), ok = !n && Object.keys(HT).every((t) => hLista(o, f, t)); return { o, n, f, ok, Q, pc: ok ? 100 : Math.min(99, pqComp(o).pc) }; };
// Verde: completa. Amarillo: falta poco. Rojo: falta mucho (4 datos o más, o menos de la mitad cargada).
// El % de cada propiedad para la lista de Propiedades: revisar todas las fichas cuesta, así que se guarda hasta la próxima bajada de datos.
let pcDe = null, pcM = new Map();
const hPc = (o) => { if (pcDe !== S.offers) { pcDe = S.offers; pcM = new Map(); } if (!pcM.has(o.key)) { const e = hEst(o); pcM.set(o.key, [e.pc, e.ok || (!e.n && hQueda(e.f) === 'cam')]); } return pcM.get(o.key)[0]; };
const hNada = (o) => (hPc(o), pcM.get(o.key)[1]); // completa o con todo contestado: no hay nada para hacer
const hNiv = (n, pc, ok) => ok ? 'v' : n >= 4 || pc < 50 ? 'r' : 'a';
const N_C = { v: 've', a: 'am', r: 'ro' };
const hPz = (o, f, t) => hNiv(f[t].length, (t === 'wa' && f.sinWa) || (t === 'ds' && !String(o.desc || '').trim()) ? 0 : 100, hLista(o, f, t));
// Orden de la lista de Completar (se recuerda en el celular): más leads, les falta más, les falta menos o las últimas que entraron.
const H_ORD = { leads: ['Más leads', (a, b) => b.nl - a.nl], mas: ['Falta más', (a, b) => b.n - a.n || a.pc - b.pc], menos: ['Falta menos', (a, b) => !a.n - !b.n || a.n - b.n || b.pc - a.pc], nuevas: ['Últimas', (a, b) => b.t - a.t] };
const hProps = () => pubOffers().map((o) => ({ ...hEst(o), nl: clientsOf(o).length, t: +new Date(o.p.created_at || 0) || 0 })).sort((a, b) => H_ORD[H.ord][1](a, b) || b.nl - a.nl || a.o.name.localeCompare(b.o.name, 'es'));
function hComp(key) {
  if (key) { const o = S.byKey.get(key); return o ? hProp(o) : '<p class="empty">No se encontró esta propiedad.</p>'; }
  H.snap = H.nw = null;
  const a = hProps(), li = (t) => a.filter((x) => hLista(x.o, x.f, t)).length, g = { falta: a.filter((x) => !x.ok), lista: a.filter((x) => x.ok), todas: a }, l = g[H.cf], tot = pqTotal(), dt = hSum(a, (x) => x.n);
  H.cola = l.map((x) => x.o.key);
  return `<div class="hpan hpad"><div class="hlin"><p><b class="hbig">${tot.pc}%</b> completo</p><p class="hs">${dt ? `${hPl(dt, 'dato', 'datos')} por completar` : 'No queda nada por contestar'}</p></div>${pqBar(tot.pc)}
      <div class="hk4">${Object.keys(HT).map((t) => `<div><b class="${li(t) === a.length ? 've' : ''}">${li(t)}<small> de ${a.length}</small></b>${HT[t]}</div>`).join('')}</div></div>
    <p class="hley"><span class="v">Completa</span><span class="a">Falta poco</span><span class="r">Falta mucho</span></p>
    <div class="hseg">${[['falta', 'Incompletas'], ['lista', 'Completas'], ['todas', 'Todas']].map(([k, n]) => `<button class="${H.cf === k ? 'on' : ''}" aria-pressed="${H.cf === k}" data-act="hCf" data-v="${k}">${n} ${g[k].length}</button>`).join('')}</div>
    <div class="hord"><p class="hs">Ordenar por</p><div class="hseg" role="group" aria-label="Ordenar por">${Object.entries(H_ORD).map(([k, [n]]) => `<button class="${H.ord === k ? 'on' : ''}" aria-pressed="${H.ord === k}" data-act="hOrdC" data-v="${k}">${n}</button>`).join('')}</div></div>
    <div class="hpan hlis">${l.map(({ o, n, f, ok, pc, nl, t }) => `<div class="hgr"><a class="hgb hfill n-${hNiv(n, pc, ok)}" style="--p:${pc}%" href="${hIr(o.key)}"><span class="hgt"><b>${esc(o.name)}</b><small>${esc(o.op)}${o.status === 'Reservada' ? ' · <span class="am">Reservada</span>' : ''} · ${pc}% completo${H.ord === 'leads' ? ' · ' + hPl(nl, 'lead', 'leads') : H.ord === 'nuevas' && t ? ' · entró el ' + new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }) : ''}${hItems(o).length ? ` · <span class="ve">${hItems(o).length} sin guardar</span>` : ''}</small><span class="hpi">${Object.keys(HT).map((t) => { const y = hLista(o, f, t); return `<i class="n-${hPz(o, f, t)}">${y ? '✓ ' : ''}${HT[t]}</i>`; }).join('')}</span></span><span class="hnu">${ok ? '<b class="ve">✓</b><small>lista</small>' : n ? `<b class="${N_C[hNiv(n, pc)]}">${n}</b><small>${n === 1 ? 'dato falta' : 'datos faltan'}</small>` : hQueda(f) === 'cam' ? '<b class="mu">…</b><small>en camino</small>' : `<b class="am">1</b><small>${hQueda(f) === 'largo' ? 'acortar' : 'pasar'}</small>`}</span><em>›</em></a></div>`).join('') || '<p class="hs" style="padding:14px 2px">Ninguna en este grupo.</p>'}</div>
    <a class="hlk" href="#preguntas">Ver todas las preguntas juntas ›</a>`;
}
const hMk = (k) => '⟦' + k + '⟧';
// Los textos con un hueco marcado donde va a ir cada dato que falta: usa las mismas funciones que escriben la respuesta de verdad.
function hTexto(o, t, f) {
  const x = { ...o, d: { ...o.d } }, L = f[t], libre = [];
  if (t === 'ds') { for (const m of L) { const r = dsPatch(x, wrGapF(m.k), hMk(m.k)); if (r && r !== x.desc) x.desc = r; else libre.push(m); } return { s: String(x.desc || '').replace(PROX, '').trim(), libre }; }
  if (f.sinWa) x.d.condiciones_requisitos = qrText(o);
  for (const m of L) {
    let r = null; const raw = m.i && m.i.raw;
    if (raw && wrText(x).split('\n').includes(raw)) { const y = raw.replace(/a confirmar|consultar/i, (c) => c + ' ' + hMk(m.k)); r = wrText(x).split('\n').map((l) => l === raw ? y : l).join('\n'); }
    else if (wrGapF(m.k)) r = wrPatch(x, m.k, hMk(m.k), hMk(m.k));
    if (r) x.d.condiciones_requisitos = r; else libre.push(m);
  }
  return { s: wrText(x), libre };
}
function hHueco(m, Q, o) {
  const q = m && hPreg(m, Q), k = `data-k="${esc(o.key)}"`; if (!m) return '';
  if (q) return `<button class="hue" data-act="hQ" data-v="${esc(q.id)}">${m.i && m.i.r ? 'Falta confirmar: ' + esc(short(pqText(q.pregunta), 110)) : 'Falta: ' + esc(m.n)}</button>`;
  if (m.k === 'largo') return `<button class="hue" data-act="editDT" data-k="condiciones_requisitos" data-l="Respuesta de WhatsApp">Sobran ${hPl(hLargo(o), 'letra', 'letras')}: tocá para acortarla</button>`;
  return `<button class="hue" data-act="wrFill" ${k}>Ya está cargado, falta pasarlo acá: ${esc(m.n)}</button>`;
}
// Lo contestado que todavía no llegó al texto: qué se preguntó y qué contestaron.
const hEnCam = (l) => [...new Map(l.map((m) => [m.r.id, m.r])).values()].map((r) => `<p>${esc(short(pqText(r.pregunta), 140))} <b>${esc(short(r.respuesta, 90))}</b></p>`).join('');
function hVista(o, t, f, Q) {
  const nw = H.nw || {}, hu = (s, L) => s.replace(/⟦([^⟧]+)⟧/g, (_, k) => hHueco(L.find((m) => esc(m.k) === k), Q, o));
  const cam = f.cam[t].length ? `<div class="hcam"><p class="hti">Ya contestado</p>${hEnCam(f.cam[t])}<p class="hvac">Claude lo pasa acá ${hProx()}. No hay que hacer nada.</p></div>` : '';
  if (t === 'ds' || t === 'wa') {
    const { s, libre } = hTexto(o, t, f), nuevas = new Set(nw[t] || []);
    if (!s) return `<p class="hvac">Todavía no hay texto. Se arma con lo que vayas contestando.</p>${libre.map((m) => `<p>${hHueco(m, Q, o)}</p>`).join('')}${cam}`;
    return s.split('\n').map((l) => { const h = hu(t === 'wa' ? wrHtml(l) : esc(l), f[t]); return `<p class="${t === 'ds' && dsHead(l) ? 'hti' : ''}">${l.trim() && nuevas.has(l) ? `<mark>${h}</mark>` : h}</p>`; }).join('') + (libre.length ? `<p class="hti">${libre.every((m) => m.k === 'largo') ? 'Muy larga para WhatsApp' : 'Falta también'}</p>${libre.map((m) => `<p>${hHueco(m, Q, o)}</p>`).join('')}` : '') + cam;
  }
  const val = (g) => String((g.w === 'o' ? o.price : o.d[g.f]) || '').trim(), mk = (g, v) => (nw.fi || []).includes(g.k) ? `<mark>${esc(v)}</mark>` : esc(v), falta = (g) => f.fi.find((m) => m.k === g.k);
  if (t === 'fi') return `<button class="hfr" data-act="statusPick"><span>situación</span><span>${esc(o.status)}</span></button>` + GAPS.filter((g) => g.f && g.app(o)).map((g) => { const m = falta(g), v = val(g), q = m && hPreg(m, Q), txt = g.f === 'dormitorios' || g.f === 'antiguedad' ? fmtTile(g.f, v) : /^sup_/.test(g.f) && v ? feM2(v) : v;
    const ed = `data-act="fe" data-k="${g.f}"`;
    return `<button class="hfr" ${m && q ? `data-act="hQ" data-v="${esc(q.id)}"` : ed}><span>${esc(g.n)}</span><span class="${m ? 'fa' : ''}">${m ? 'Falta' : v ? mk(g, short(txt, 90)) : 'Está en el texto'}</span></button>`; }).join('');
  const foto = fotoUrl(o.pid, 760, 360), D = String(o.desc || '').replace(PROX, '').trim(), nd = new Set(nw.ds || []);
  const chips = H_WEB.slice(1).map(wrGapF).filter((g) => g.app(o)).map((g) => { const m = f.we.find((x) => x.k === g.k), v = val(g); return m ? hHueco(m, Q, o) : v && !gVacio(v) && g.fr(v, o) ? `<span>${mk(g, g.fr(v, o))}</span>` : ''; }).join('');
  const pm = f.we.find((x) => x.k === 'precio'), resto = f.we.filter((x) => !H_WEB.includes(x.k));
  return `${foto ? `<img class="hfoto" src="${esc(foto)}" alt="Foto de portada">` : '<p class="hvac">Sin foto de portada</p>'}<p class="hs2">${esc(o.d.tipo || 'Propiedad')} en ${esc(o.op.toLowerCase())}${gVacio(o.d.zona) ? '' : ' · ' + esc(o.d.zona)}</p><p class="hpre">${pm ? hHueco(pm, Q, o) : mk(wrGapF('precio'), o.price || 'Consultar precio')}</p>${chips ? `<div class="hchi">${chips}</div>` : ''}
    ${D ? D.split('\n').map((l) => `<p class="${dsHead(l) ? 'hti' : ''}">${l.trim() && nd.has(l) ? `<mark>${esc(l)}</mark>` : esc(l)}</p>`).join('') : '<p class="hvac">Sin descripción todavía</p>'}${resto.map((m) => `<p>${hHueco(m, Q, o)}</p>`).join('')}`;
}
/* Las preguntas de una propiedad, todas juntas en renglones. Lo que se va contestando queda en este celular (HD) hasta tocar Guardar:
   se guarda todo de una vez, y mientras tanto la vista de abajo muestra cómo van a quedar los cuatro lugares.
   Respuesta a medio hacer: t opción elegida · m varias elegidas · n número · u en qué unidad · w casillero de texto abierto · x lo escrito */
let HD = {}; try { HD = JSON.parse(store.get('crm-hdr')) || {}; } catch {}
const hDr = (o) => HD[o.key] || {};
function hDrSet(o, id, d) {
  const l = { ...hDr(o) }; if (d && (d.t || d.n || d.w || (d.m || []).length)) l[id] = d; else delete l[id];
  if (Object.keys(l).length) HD[o.key] = l; else delete HD[o.key]; store.set('crm-hdr', JSON.stringify(HD));
}
const hOpts = (q) => pqOpts(q).filter((x) => !q.gap || x.t !== 'No sé');
// Lo contestado, listo para guardar: resp (lo que se anota) y val (lo que va a la ficha y a los textos; sin val lo redacta Claude).
function hItem(q, d) {
  if (!d) return null; const os = hOpts(q), x = d.w ? String(d.x || '').trim() : '';
  const uno = d.t && os.find((y) => y.t === d.t); if (uno) return { q, resp: uno.t, val: uno.v, tap: true };
  if (q.multi) {
    const l = os.filter((y) => (d.m || []).includes(y.t)).map((y) => y.t); if (!l.length && !x) return null;
    const corto = !x || (x.length <= 40 && !/\n|\b(no|sin|pero|creo|consultar|preguntar)\b/i.test(x)), v = [...l, x].filter(Boolean).join(', ');
    return { q, resp: v, val: corto ? v : undefined, tap: corto };
  }
  if (d.n) { const ns = os.filter((y) => y.num), y = ns.find((z) => z.t === d.u) || ns[0], n = +String(d.n).replace(/\D/g, ''); if (!y || !n) return null;
    const v = y.fmt ? y.fmt(n) : '$' + pqMiles(n); return { q, resp: q.gap ? v : y.t + ': ' + v, val: q.gap ? v : undefined, tap: true }; }
  if (!x) return null; const y = os.find((z) => z.t === d.w); return { q, resp: y && !q.gap ? y.t + ': ' + x : x, val: y && y.save && q.gap ? x : undefined, tap: false };
}
const hItems = (o, Q) => HD[o.key] ? (Q || pqOf(o, true)).map((q) => hItem(q, HD[o.key][q.id])).filter(Boolean) : [];
const hClon = (o) => ({ ...o, d: { ...o.d } });
// Aplica una respuesta sobre una copia. La usan la vista previa y el guardado: lo que se ve es lo que se guarda.
function hAplica(y, it) {
  const g = it.q.gap; let s = {};
  if (!g) { const p = it.tap && wrDeClaude(y, it.q, it.resp); if (!p) return; Object.assign(y.d, p); s = txSync(y); }
  else {
    if (it.val == null) return;
    if (g.patch) s.wa = it.tap && g.patch(y, it.val);
    if (g.f) { if (g.w === 'o') y.price = it.val; else y.d[g.f] = it.val; }
    if (!g.patch) s = txSync(y, {}, it.tap ? g.k : '', it.tap ? it.val : '');
  }
  if (s.wa) y.d.condiciones_requisitos = s.wa; if (s.ds) y.desc = s.ds;
}
async function hGuardar(o) {
  if (!o) return; if (!viewer()) { askViewer(() => hGuardar(o)); return; }
  const its = hItems(o); if (!its.length || H.gu) return; H.gu = true; hRefr(o);
  const hoy = new Date().toISOString(), va = {}, ya = []; let ok = false;
  try { ok = await run(async () => {
    await loadAll(true); // por si la otra persona cargó algo recién: no se pisa
    const M = new Map(), de = (k) => { if (!M.has(k)) { const a = S.byKey.get(k); if (!a) return null; M.set(k, { a, y: hClon(a) }); } return M.get(k); }, filas = [];
    if (!de(o.key)) throw new Error('No encontré esta propiedad. Actualizá la pantalla.');
    for (const it of its) { const q = it.q, g = q.gap;
      if (g && it.val != null && !g.miss(de(o.key).a)) { ya.push(g.n || 'un dato'); continue; }
      if (!g && !S.preg.some((r) => r.id === q.id && r.estado === 'pendiente')) { ya.push('una pregunta'); continue; }
      for (const k of [o.key, ...(q.also || []).map((x) => x.key)]) { const e = de(k); if (!e || (k !== o.key && it.val != null && !g.miss(e.a))) continue;
        hAplica(e.y, it); if (g) filas.push({ property_id: e.a.pid, operation: e.a.op, pregunta: gapPregunta(g, e.a), opciones: q.os.map((x) => x.t), para: viewer(), estado: 'respondida', respuesta: it.resp, respondida_por: viewer(), respondida_at: hoy, created_by: 'app' }); }
    }
    for (const { a, y } of M.values()) {
      const of = {}, pat = {}; if (y.price !== a.price) of.price_label = y.price; if (y.desc !== a.desc) of.description = y.desc;
      for (const k of Object.keys(y.d)) if (y.d[k] !== a.d[k]) pat[k] = y.d[k];
      if (Object.keys(pat).length) await saveDetail(a, pat); if (Object.keys(of).length) await saveOffer(a, of);
      if (pat.condiciones_requisitos) va.wa = 1; if (of.description || of.price_label) va.ds = 1; if (of.price_label || Object.keys(pat).some((k) => k !== 'condiciones_requisitos')) va.fi = 1;
    }
    if (filas.length) { const { error } = await sb.from('crm_preguntas').insert(filas); if (error) throw error; }
    for (const it of its) if (!it.q.gap && S.preg.some((r) => r.id === it.q.id && r.estado === 'pendiente')) {
      const { error } = await sb.from('crm_preguntas').update({ estado: 'respondida', respuesta: it.resp, respondida_por: viewer(), respondida_at: hoy }).eq('id', it.q.id).eq('estado', 'pendiente'); if (error) throw error;
      await sb.from('crm_changes').insert({ property_id: o.pid, operation: o.op, bp_offer_id: o.d.bp_offer_id || '', categoria: 'Respuesta', concepto: 'Respondió una pregunta', valor_anterior: short(it.q.pregunta, 200), valor_nuevo: short(it.resp, 80), observaciones: it.q.pregunta + ' → ' + it.resp, created_by: S.user?.email || '' });
    }
    for (const it of its) hDrSet(o, it.q.id, null);
    H.gu = false;
  }, () => { const n = its.length - ya.length, l = [va.fi ? 'ficha' : '', va.wa ? 'WhatsApp' : '', va.ds ? 'descripción y web' : ''].filter(Boolean);
    return (n ? hPl(n, 'respuesta guardada', 'respuestas guardadas') + '.' : '') + (l.length ? ' Se actualizó: ' + l.join(', ') + '.' : '') + (ya.length ? ` Ya estaba cargado: ${ya.join(', ')}.` : ''); });
  } finally { H.gu = false; }
  if (!ok) { hRefr(o); return; }
  for (const it of its) if (!it.tap && estadoDe(it.resp, o.op)) { await estadoResp(S.byKey.get(o.key), it.resp); break; }
}
// Un renglón: la pregunta y todas las formas de contestarla a la vista (número, opciones o texto).
function hRow(o, q) {
  const d = hDr(o)[q.id] || {}, os = hOpts(q), ns = os.filter((x) => x.num), it = hItem(q, d), k = `data-k="${esc(o.key)}" data-id="${esc(q.id)}"`;
  const ch = (c, t, on, cl = '', n = t) => `<button class="hch ${cl} ${on ? 'sel' : ''}" aria-pressed="${!!on}" data-act="hA" ${k} data-c="${c}" data-v="${esc(t)}">${on ? '✓ ' : ''}${esc(n)}</button>`;
  const u = ns.find((x) => x.t === d.u) || ns[0], post = u && (u.num === 'm²' || u.num === 'años'), nose = q.gap && (S.pregBy.get(o.key) || []).find((r) => r.estado !== 'pendiente' && r.pregunta === q.pregunta), va = hVa(q);
  const num = u ? `<label class="hnm">${ns.length === 1 && !/^Poner/.test(u.t) ? `<span>${esc(u.t)}</span>` : ''}${post ? '' : `<span>${u.num === 'USD' ? 'USD' : '$'}</span>`}<input data-hd="n" ${k} inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="${u.num === 'años' ? 3 : 13}" placeholder="${u.num === 'años' ? 'Ej: 12' : post ? 'Número' : 'Monto'}" aria-label="${esc(q.pregunta)}" value="${esc(d.n || '')}">${post ? `<span>${u.num}</span>` : ''}</label>` : '';
  const txt = os.filter((x) => x.txt), abre = txt.length ? txt.map((x) => ch('w', x.t, d.w === x.t, 'wri', x.t)).join('') : ch('w', '~', d.w === '~', 'wri', q.multi ? 'Agregar otra…' : 'Otra…');
  return `<div class="hqr ${it ? 'ok' : ''}" data-q="${esc(q.id)}"><b>${esc(pqText(q.pregunta))}</b>
    <small>${nose ? `<em>${esc(pqWho(nose.respondida_por))} puso "${esc(short(nose.respuesta, 60))}" ${pqAgo(nose.respondida_at || nose.created_at)}.</em> ` : ''}${q.gap && q.gap.po ? 'Completa los datos para los portales' : va ? 'Completa ' + va.map((x) => HT[x]).join(', ') : 'Claude la reparte en la próxima pasada'}</small>
    <div class="hcs">${num}${ns.length > 1 ? ns.map((x) => ch('u', x.t, u === x, 'uni')).join('') : ''}${os.filter((x) => !x.num && !x.txt).map((x) => { const m = q.multi && x.v && !x.no && !x.dir; return ch(m ? 'm' : 't', x.t, m ? (d.m || []).includes(x.t) : d.t === x.t); }).join('')}${abre}</div>
    ${d.w ? `<textarea data-hd="x" ${k} rows="2" placeholder="Escribí o dictá" aria-label="Tu respuesta">${esc(d.x || '')}</textarea>` : ''}</div>`;
}
const hBarra = (o) => { const n = hItems(o).length; return n ? `<button class="btn wa" data-act="hGu" data-k="${esc(o.key)}" ${H.gu ? 'disabled' : ''}>${H.gu ? 'Guardando…' : n === 1 ? 'Guardar la respuesta' : `Guardar las ${n} respuestas`}</button>` : ''; };
function hForm(o, Q) {
  const a = Q.filter((q) => !hSuma(q)), b = Q.filter(hSuma);
  return `<div class="hq" id="hq">${a.map((q) => hRow(o, q)).join('')}${b.length ? `<p class="hop">Opcional, para que quede más linda</p>${b.map((q) => hRow(o, q)).join('')}` : ''}<div id="hbar" class="hba2">${hBarra(o)}</div></div>`;
}
// Se tocó una opción: se redibuja solo ese renglón, sin mover la pantalla.
function hTap(b) {
  const o = S.byKey.get(b.dataset.k), q = o && pqOf(o, true).find((x) => x.id === b.dataset.id); if (!q) return;
  const { c, v } = b.dataset, d = { ...(hDr(o)[q.id] || {}) };
  if (c === 't') { const on = d.t === v; for (const k of ['m', 'n', 'w']) delete d[k]; d.t = on ? '' : v; }
  if (c === 'm') { d.t = ''; d.m = (d.m || []).includes(v) ? d.m.filter((x) => x !== v) : [...(d.m || []), v]; }
  if (c === 'u') { d.u = v; d.t = ''; }
  if (c === 'w') { d.w = d.w === v ? '' : v; d.t = ''; if (!q.multi) d.n = ''; }
  if (c === 'u' && !d.n) (HD[o.key] = hDr(o))[q.id] = d; else hDrSet(o, q.id, d);
  const r = b.closest('.hqr'); r.outerHTML = hRow(o, q); const nr = document.querySelector(`.hqr[data-q="${CSS.escape(q.id)}"]`);
  if (c === 'w' && d.w) nr?.querySelector('textarea')?.focus({ preventScroll: true }); if (c === 'u') nr?.querySelector('input')?.focus({ preventScroll: true });
  hRefr(o);
}
document.addEventListener('input', (e) => {
  const t = e.target; if (!t || !t.dataset || !t.dataset.hd) return;
  const o = S.byKey.get(t.dataset.k), q = o && pqOf(o, true).find((x) => x.id === t.dataset.id); if (!q) return;
  if (t.dataset.hd === 'n') t.value = t.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const d = { ...(hDr(o)[q.id] || {}), [t.dataset.hd]: t.value }, r = t.closest('.hqr');
  if (t.dataset.hd === 'n' && t.value) { d.t = d.w = ''; r.querySelectorAll('.hch.sel:not(.uni)').forEach((b) => { b.classList.remove('sel'); b.setAttribute('aria-pressed', 'false'); b.textContent = b.textContent.replace('✓ ', ''); }); r.querySelector('textarea')?.remove(); }
  hDrSet(o, q.id, d); r.classList.toggle('ok', !!hItem(q, d)); hRefr(o);
});
function hRefr(o) {
  const set = (id, h) => { const e = document.getElementById(id); if (e) e.innerHTML = h; }; set('hbar', hBarra(o));
  if (document.getElementById('hprev')) { const v = hVer(o); set('hcab', hCab(o, v)); set('hprev', hPrev(o, v)); }
}
// Foto de los cuatro lugares y qué cambió entre dos fotos: lo nuevo se resalta.
const hFoto = (o) => { const l = (s) => String(s || '').split('\n'); return { k: o.key, ds: l(String(o.desc || '').trim()), wa: l(wrText(o)), fi: Object.fromEntries(GAPS.filter((g) => g.f).map((g) => [g.k, String((g.w === 'o' ? o.price : o.d[g.f]) || '')])) }; };
function hDif(p, c) { const d = { ds: c.ds.filter((x) => !p.ds.includes(x)), wa: c.wa.filter((x) => !p.wa.includes(x)), fi: Object.keys(c.fi).filter((k) => c.fi[k] !== p.fi[k]) }; d.we = [...d.ds, ...d.fi.filter((k) => H_WEB.includes(k))]; return d.ds.length || d.wa.length || d.fi.length ? d : null; }
function hNuevo(o) {
  const c = hFoto(o), p = H.snap, d = p && p.k === o.key ? hDif(p, c) : null;
  if (!p || p.k !== o.key) H.nw = null; else if (d) H.nw = { ...d, ya: true }; else if (H.nw) H.nw.ya = false;
  H.snap = c;
}
// Cómo queda la propiedad sumando lo contestado sin guardar (y: copia con las respuestas puestas).
function hVer(o) {
  const e = hEst(o), its = hItems(o, e.Q); if (!its.length) return { ...e, y: o, its, enc: [] };
  const y = hClon(o); its.forEach((it) => hAplica(y, it));
  const f = hFalta(y), enc = [], hecho = new Set(its.map((it) => it.q));
  for (const t of Object.keys(HT)) f[t] = f[t].filter((m) => { const q = hPreg(m, e.Q); if (!q || !hecho.has(q)) return true; if (its.find((i) => i.q === q).val == null && !enc.includes(m.n)) enc.push(m.n); return false; });
  const n = e.Q.filter((q) => !hSuma(q) && !hecho.has(q)).length, c = pqComp(o), ok = !n && !enc.length && Object.keys(HT).every((t) => hLista(y, f, t));
  return { ...e, y, f, n, its, enc, ok, pc: ok ? 100 : Math.min(99, Math.floor((c.ok + e.n - n) / c.n * 100)) };
}
const hCab = (o, { n, pc, ok, its, f }) => `<div class="hpan hpad hfill n-${hNiv(n, pc, ok)}" style="--p:${pc}%"><h3>${esc(o.name)}</h3><p class="hs">${esc(o.op)} · <button class="hun" data-act="statusPick">${esc(o.status)}</button> · ${pc}% · ${ok ? '<span class="ve">todo completo</span>' : n ? `<span class="${N_C[hNiv(n, pc)]}">${n === 1 ? 'falta 1 dato' : `faltan ${n} datos`}</span>` : HQ[hQueda(f)]}${its.length ? ' <span class="ve">(sin guardar)</span>' : ''}</p></div>`;
function hPrev(o, { y, f, Q, its, enc }) {
  const t = H.tx, li = hLista(y, f, t), txt = t === 'ds' ? String(y.desc || '').trim() : t === 'wa' ? wrText(y) : '', paso = wrPaso(o), nw = its.length ? hDif(hFoto(o), hFoto(y)) : H.nw, g0 = H.nw; H.nw = nw;
  const h = `<h2>${its.length ? 'Así va a quedar' : 'Así va quedando'}</h2>
    <div class="hseg hpie">${Object.keys(HT).map((x) => { const m = f[x].length, ya = hLista(y, f, x), nu = nw && nw.ya && nw[x].length; return `<button class="${t === x ? 'on' : ''} ${ya ? 'ok' : 'n-' + hPz(y, f, x)} ${nu ? 'nu' : ''}" aria-pressed="${t === x}" data-act="hTx" data-v="${x}">${HT[x]}<small>${ya ? '✓ lista' : m ? (x === 'wa' && f.wa.every((z) => z.k === 'largo') ? 'muy larga' : m === 1 ? 'falta 1' : 'faltan ' + m) : f.cam[x].length ? 'en camino' : 'sin armar'}</small></button>`; }).join('')}</div>
    <div class="hpap ${li ? 'ok' : ''}">${t === 'wa' && f.sinWa ? '<p class="hvac">Borrador con lo que ya está cargado. Todavía no está guardado.</p>' : ''}${hVista(y, t, f, Q)}</div>
    ${enc.length ? `<p class="hs">Lo que escribiste de ${esc(enc.join(', '))} lo pasa Claude a los textos en la próxima pasada.</p>` : ''}
    ${t === 'wa' && txt ? `<p class="hs" style="text-align:right">${wrLen(txt)} de 1.000 caracteres${its.length ? '' : paso === 'cargada' ? ' · <span class="ve">ya está en WhatsApp Business</span>' : paso === 'cambio' ? ' · <span class="am">cambió: actualizala en WhatsApp</span>' : ''}</p>` : ''}
    ${its.length ? '' : `<div class="hbt">${t === 'fi' ? `<button class="btn ${li ? 'wa' : ''}" data-act="share">Compartir ficha</button><a class="btn2" href="#ficha/${encodeURIComponent(o.key)}">Abrir la ficha</a>`
      : t === 'we' ? (o.p.published ? `<a class="btn ${li ? 'wa' : ''}" href="${esc(webLink(o))}" target="_blank" rel="noopener">Ver en la web</a>` : `<a class="btn2" href="#ficha/${encodeURIComponent(o.key)}/pub">Está oculta en la web. Abrir la ficha</a>`)
      : `${txt ? `<button class="${li ? 'btn wa' : 'btn2'}" data-act="copyTxt" data-k="${t === 'ds' ? 'description' : 'condiciones_requisitos'}">${ICON.copy}${li ? 'Copiar' : 'Copiar así'}</button>` : ''}${t === 'ds' ? '<button class="btn2" data-act="editWeb" data-k="description" data-l="Descripción comercial">Editar a mano</button>' : txt ? '<button class="btn2" data-act="editDT" data-k="condiciones_requisitos" data-l="Respuesta de WhatsApp">Editar a mano</button>' : '<button class="btn2" data-act="condTpl">Revisar y guardar el borrador</button>'}`}</div>
    ${t === 'wa' && li && S.wrOk && paso !== 'cargada' ? `<button class="hlk" data-act="hCarg" data-k="${esc(o.key)}">Ya la cargué en WhatsApp Business</button>` : ''}`}`;
  H.nw = g0; return h;
}
const hOrden = (o) => { const C = (H.cola || []).includes(o.key) ? H.cola : hProps().map((x) => x.o.key), j = C.indexOf(o.key); return { j, n: C.length, otra: (d) => C[(j + d + C.length) % C.length] }; };
function hProp(o) {
  hNuevo(o);
  const v = hVer(o), e = hEst(o), { f, Q } = e, { otra } = hOrden(o);
  // Lo que falta y no tiene pregunta: está cargado en otro lado (se pasa con un toque), el texto quedó largo o ya lo contestaron.
  const sin = [...new Set([...f.wa, ...f.ds, ...f.fi].filter((m) => m.k !== 'largo' && !hPreg(m, Q)).map((m) => m.n))], cam = Object.values(f.cam).flat(), larga = f.wa.some((m) => m.k === 'largo'), sig = hIr(otra(1)), k = `data-k="${esc(o.key)}"`;
  const pidio = infoPend(o).some((x) => x.texto === WR_CUT), caja = (t, h) => `<div class="hok gris"><b>${t}</b>${h}</div>`;
  const resto = e.ok ? `<div class="hok"><b class="ve">Todo completo</b><p class="hs">Los cuatro lugares quedaron listos.</p><a class="btn" href="${sig}">Siguiente propiedad ›</a></div>`
    : (sin.length ? caja('Falta pasarlo a los textos', `<p class="hs">Ya está cargado en un lado y falta en otro: ${esc(sin.join(', '))}.</p><button class="btn" data-act="wrFill" ${k}>Pasarlo a los textos</button>`) : '')
    + (larga ? caja('La respuesta de WhatsApp es muy larga', `<p class="hs">No falta ningún dato: ${hLargo(o) === 1 ? 'sobra 1 letra' : `sobran ${hLargo(o)} letras`} y WhatsApp la cortaría.${pidio ? ` Ya se lo pediste a Claude: la acorta ${hProx()}.` : ''}</p>${pidio ? '' : `<button class="btn" data-act="wrCut" ${k}>Que la acorte Claude</button>`}<button class="btn2" data-act="editDT" data-k="condiciones_requisitos" data-l="Respuesta de WhatsApp">Acortarla a mano</button>`) : '')
    + (cam.length ? caja(Q.length ? 'Ya contestado' : 'No hay nada para contestar', `${hEnCam(cam)}<p class="hs">Claude lo pasa a los textos ${hProx()}.</p>`) : '');
  return `<div id="hcab">${hCab(o, v)}</div>${Q.length ? hForm(o, Q) : ''}${resto}<div id="hprev">${hPrev(o, v)}</div>
    ${infoBox(o)}<a class="btn2" href="${sig}">Siguiente propiedad ›</a>`;
}

/* --- Estadísticas --- */
const H_ETA = [['nuevo', 'Sin contestar'], ['contactado', 'Contactados'], ['visita', 'Con visita'], ['cerrado', 'Cerrados'], ['descartado', 'Descartados']];
const GRUPOS = [['Alquiler', ['Alquiler']], ['Compra', ['Compra']], ['Temporal', ['Temporal']], ['Propietarios y otros', ['Vender', 'Poner en alquiler', 'Tasación', 'Otro']], ['Sin definir', ['']]];
const DEM_B = [['1', '1 dormitorio'], ['2', '2 dormitorios'], ['3', '3 dormitorios'], ['4+', '4 o más']];
const dormB = (v) => { if (/mono/i.test(v || '')) return '1'; const n = parseInt(String(v || '').replace(/\D/g, ''), 10); return Number.isFinite(n) && n >= 1 ? (n >= 4 ? '4+' : String(n)) : '?'; };
let hD = {};
const hDet = (k, x) => { hD[k] = x; return H.det === k ? `<div class="hdet"><span>${esc(x.d || x.t)}</span>${x.ids && x.ids.length ? `<button class="hlk" data-act="hVer" data-v="${k}">Ver ${x.ids.length === 1 ? 'el lead' : 'los ' + x.ids.length} ›</button>` : x.o ? `<a class="hlk" href="#ficha/${encodeURIComponent(x.o)}">Ver ficha ›</a>` : x.h ? `<a class="hlk" href="${x.h}">Abrir ›</a>` : ''}</div>` : ''; };
// ancho: el nombre va entero arriba de la barra (propiedades y frases largas).
const hBar = (id, f, ancho) => { const n = (x) => x.ids ? x.ids.length : x.n, m = f[0]?.s === '%' ? 100 : Math.max(1, ...f.map(n)); return `<div class="hbars">${f.map((x, i) => `<button class="hcr ${ancho ? 'nom' : ''} ${H.det === id + i ? 'on' : ''}" data-act="hDet" data-v="${id + i}"><span>${esc(x.t)}</span><span class="hba"><i style="width:${n(x) / m * 100}%"></i></span><b>${n(x)}${x.s || ''}</b></button>${hDet(id + i, x)}`).join('')}</div>`; };
const hTot = (l) => `<div class="hpan hpad"><p class="hs hlb">Totales generales</p><div class="hk4 tot">${l.map((x, i) => `<button class="${H.det === 't' + i ? 'on' : ''}" data-act="hDet" data-v="t${i}"><b class="${x.c || ''}">${x.ids ? x.ids.length : x.n}</b>${esc(x.t)}</button>`).join('')}</div>${l.map((x, i) => hDet('t' + i, x)).join('')}</div>`;
function hNum() {
  hD = {};
  const all = hLeads(), id = (l) => l.map((p) => p.id), ofs = new Map(); for (const l of S.links) { const o = S.byKey.get(l.property_id + '|' + l.operation); if (o) { if (!ofs.has(l.person_id)) ofs.set(l.person_id, []); ofs.get(l.person_id).push(o); } }
  const de = (p) => ofs.get(p.id) || [], base = all.filter((p) => !H.op || de(p).some((o) => o.op === H.op)), ms = H.per * 864e5, now = Date.now(), en = (t, a, b) => { const x = now - new Date(t); return x >= a && x < b; };
  const a = H.per ? base.filter((p) => en(p.created_at, 0, ms)) : base, ant = H.per ? base.filter((p) => en(p.created_at, ms, ms * 2)).length : 0, ids = (f) => id(a.filter(f)), pc = (n) => a.length ? Math.round(n / a.length * 100) : 0;
  const of = S.offers.filter((o) => !o.p.catalog_archived), ofx = of.filter((o) => !H.op || o.op === H.op), pub = pubOffers(), que = H.per ? `en los últimos ${H.per} días` : 'desde el principio';
  const sub = `<div class="hseg">${[['leads', 'Leads'], ['props', 'Propiedades'], ['opor', 'Oportunidades']].map(([v, n]) => `<button class="${H.ns === v ? 'on' : ''}" aria-pressed="${H.ns === v}" data-act="hNs" data-v="${v}">${n}</button>`).join('')}</div>`;
  const fil = `<div class="hfil"><div class="hseg">${[[7, '7 días'], [14, '14'], [30, '30'], [0, 'Todo']].map(([v, n]) => `<button class="${H.per === v ? 'on' : ''}" aria-pressed="${H.per === v}" data-act="hPer" data-v="${v}">${n}</button>`).join('')}</div><label class="hsel">${H.op || 'Todas'}<select data-hop aria-label="Operación">${['', 'Alquiler', 'Venta', 'Temporal'].map((o) => `<option value="${o}" ${H.op === o ? 'selected' : ''}>${o || 'Todas'}</option>`).join('')}</select></label></div>`;
  if (H.ns === 'leads') {
    const c = (e) => all.filter((p) => p.estado === e), sin = all.filter(hSin), s = ids(hSin).length;
    const tot = hTot([{ t: 'Leads', ids: id(all), d: 'Todos los leads cargados' }, { t: 'Sin contestar', ids: id(sin), c: sin.length ? 'am' : 've' }, { t: 'Contactados', ids: id(c('contactado')) }, { t: 'Con visita', ids: id(c('visita')) }, { t: 'Cerrados', ids: id(c('cerrado')) }, { t: 'Seguimiento', ids: id(all.filter(hSeg)), d: 'Toca volver a escribirles hoy' }, { t: 'Hoy', ids: id(all.filter((p) => ofWhen(p, 'hoy'))), d: 'Entraron hoy' }, { t: '7 días', ids: id(all.filter((p) => ofWhen(p, '7'))), d: 'Entraron en los últimos 7 días' }]);
    // Columnas: días si el período es corto; semanas o meses cuando es "Todo".
    const d0 = today0(), fch = (d) => d.getDate() + '/' + (d.getMonth() + 1), dias = H.per || Math.max(1, Math.ceil((now - Math.min(now, ...base.map((p) => +new Date(p.created_at)))) / 864e5) + 1), mes = !H.per && dias > 77, paso = H.per === 7 ? 1 : H.per === 14 ? 2 : H.per === 30 ? 5 : 7, cs = [];
    if (mes) for (let i = Math.min(11, Math.ceil(dias / 30)); i >= 0; i--) { const x = new Date(d0.getFullYear(), d0.getMonth() - i, 1), y = new Date(d0.getFullYear(), d0.getMonth() - i + 1, 1); cs.push([x, y, x.toLocaleDateString('es-AR', { month: 'short' }).replace('.', ''), cap(x.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }))]); }
    else for (let i = Math.ceil(dias / paso) - 1; i >= 0; i--) { const z = (n) => new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - n), y = z(i * paso - 1), x = z((i + 1) * paso - 1), u = z(i * paso); cs.push([x, y, fch(u), paso > 1 ? `Del ${fch(x)} al ${fch(u)}` : `El ${fch(u)}`]); }
    const col = cs.map(([x, y, t, d]) => { const l = id(base.filter((p) => { const z = new Date(p.created_at); return z >= x && z < y; })); return { t, d: `${d}: ${hPl(l.length, 'lead', 'leads')}`, ids: l }; }), mx = Math.max(1, ...col.map((x) => x.ids.length));
    const og = [...new Set(a.map((p) => p.origen || ''))].map((o) => ({ t: origenName(o), ids: ids((p) => (p.origen || '') === o) })).sort((x, y) => y.ids.length - x.ids.length).slice(0, 8);
    return sub + tot + fil + `<div class="hk4 k3"><div><b>${a.length}</b>entraron${H.per ? `<small>antes: ${ant}</small>` : ''}</div><div><b class="${s ? 'am' : 've'}">${s}</b>sin contestar</div><div><b>${100 - pc(s)}%</b>contestados</div></div>
      <h2>Cuándo entraron</h2><div class="hcol">${col.map((x, i) => `<button class="${H.det === 'w' + i ? 'on' : ''}" data-act="hDet" data-v="w${i}" aria-label="${esc(x.d)}"><b>${x.ids.length || ''}</b><i style="height:${x.ids.length / mx * 62}px"></i>${esc(x.t)}</button>`).join('')}</div>${col.map((x, i) => hDet('w' + i, x)).join('')}
      <h2>En qué etapa están</h2>${hBar('e', H_ETA.map(([e, t]) => ({ t, ids: ids((p) => p.estado === e) })).filter((x) => x.ids.length).map((x) => ({ ...x, d: `${pc(x.ids.length)}% de los que entraron ${que}` })))}
      <h2>De dónde llegan</h2>${hBar('o', og.map((x) => { const S1 = new Set(x.ids), l = a.filter((p) => S1.has(p.id)); return { ...x, d: `${pc(x.ids.length)}% del total. ${l.filter(hSin).length} sin contestar, ${l.filter((p) => ['visita', 'cerrado'].includes(p.estado)).length} con visita o cierre` }; }))}
      <h2>Qué buscan</h2>${hBar('b', GRUPOS.map(([t, k]) => ({ t, ids: ids((p) => k.includes(p.interes || '')) })).filter((x) => x.ids.length).map((x) => ({ ...x, d: `${pc(x.ids.length)}% de los que entraron ${que}` })))}`;
  }
  if (H.ns === 'props') {
    const n = (f) => of.filter(f).length, est = [...new Set(ofx.map((o) => o.status))].map((s) => ({ t: s, n: ofx.filter((o) => o.status === s).length })).sort((x, y) => y.n - x.n), ex = pub.map(hEst);
    const tot = hTot([{ t: 'Ofertas', n: of.length, d: `${physCount(of)} propiedades, algunas en venta y alquiler`, h: '#propiedades' }, { t: 'Alquiler', n: n((o) => o.op === 'Alquiler') }, { t: 'Venta', n: n((o) => o.op === 'Venta') }, { t: 'Temporal', n: n((o) => o.op === 'Temporal') }, { t: 'Disponibles', n: n((o) => o.status === 'Disponible'), c: 've' }, { t: 'Reservadas', n: n((o) => o.status === 'Reservada') }, { t: 'En la web', n: n((o) => o.p.published) }, { t: 'Completas', n: ex.filter((x) => x.ok).length, d: `De ${pub.length} disponibles y reservadas`, h: '#inicio/completar' }]);
    const top = ofx.map((o) => ({ o, l: a.filter((p) => de(p).includes(o)) })).filter((x) => x.l.length).sort((x, y) => y.l.length - x.l.length), nt = H.mas.top || 8;
    return sub + tot + fil + `<h2>Las más consultadas</h2><p class="hs">Leads que preguntaron ${que}</p>${top.length ? hBar('p', top.slice(0, nt).map(({ o, l }) => ({ t: o.name, ids: id(l), d: `${o.op} · ${o.status}. ${l.filter(hSin).length} sin contestar` })), true) : '<p class="hs">Ninguna consulta en este período.</p>'}${top.length > nt ? `<button class="hlk" data-act="hMas" data-v="top">Ver ${Math.min(30, top.length - nt)} más</button>` : ''}
      <h2>En qué situación están</h2>${hBar('s', est.map((x) => ({ ...x, d: `${x.n} de ${ofx.length} ofertas`, h: '#propiedades' })))}
      <h2>Las menos completas</h2>${hBar('c', ex.filter((x) => !H.op || x.o.op === H.op).sort((x, y) => x.pc - y.pc).slice(0, 6).map((x) => ({ t: x.o.name, n: x.pc, s: '%', d: x.n ? `Le faltan ${hPl(x.n, 'dato', 'datos')}` : 'Sin preguntas pendientes', h: hIr(x.o.key) })), true)}`;
  }
  const viejos = (p) => { const l = de(p); return l.length > 0 && l.every((o) => !PUB_OK.includes(o.status)); }, cons = new Set([...ofs].filter(([k]) => all.some((p) => p.id === k)).flatMap(([, l]) => l.map((o) => o.key))), sinC = pub.filter((o) => !cons.has(o.key)), sinZ = pub.filter((o) => !zpOn(o));
  const vivos = (p) => !['cerrado', 'descartado'].includes(p.estado) && !isProb(p), tot = hTot([{ t: 'Para retomar', ids: id(all.filter(hSeg)), c: 'am', d: 'Ya se les escribió y toca volver a hacerlo' }, { t: 'Ofrecerles otra', ids: id(all.filter((p) => vivos(p) && viejos(p))), d: 'Preguntaron solo por algo que ya no está' }, { t: 'Sin consultas', n: sinC.length, d: sinC.length ? 'Nadie preguntó todavía: ' + pqNom(sinC.map((o) => o.name)) : 'Todas tienen alguna consulta' }, { t: 'Sin Zona Prop', n: sinZ.length, d: 'Disponibles o reservadas sin aviso en Zona Prop', h: '#publicaciones' }]);
  const op = H.op && H.op !== 'Temporal' ? H.op : 'Alquiler', dm = DEM_B.map(([k, t]) => ({ t, ids: id(a.filter((p) => vivos(p) && de(p).some((o) => o.op === op && dormB(o.d.dormitorios) === k))), n: of.filter((o) => o.op === op && o.status === 'Disponible' && dormB(o.d.dormitorios) === k).length })).filter((x) => x.ids.length || x.n).map((x) => ({ ...x, r: x.ids.length / Math.max(1, x.n) })), mr = Math.max(1, ...dm.map((x) => x.r)), best = [...dm].sort((x, y) => y.r - x.r)[0];
  return sub + tot + fil + `<h2>Qué piden y qué tenés</h2><p class="hs">${op}. La barra compara las consultas con lo que tenés disponible${H.op ? '' : '. Para ver Venta, elegila arriba'}</p><div class="hbars">${dm.map((x, i) => `<button class="hcr dos ${H.det === 'g' + i ? 'on' : ''}" data-act="hDet" data-v="g${i}"><span><b>${esc(x.t)}</b></span><small>${hPl(x.ids.length, 'persona', 'personas')}, ${hPl(x.n, 'disponible', 'disponibles')}</small><span class="hba"><i style="width:${x.r / mr * 100}%"></i></span></button>${hDet('g' + i, { ...x, d: x.n ? `${Math.round(x.r)} por cada disponible` : 'No tenés ninguna disponible' })}`).join('') || '<p class="hs">Todavía no hay datos.</p>'}</div>
    ${best && best.ids.length >= 3 && best.r >= 2 ? `<p class="hlee">Conviene captar más de <b>${esc(best.t)}</b>: preguntaron ${hPl(best.ids.length, 'persona', 'personas')} y tenés ${hPl(best.n, 'disponible', 'disponibles')}.</p>` : ''}
    <h2>Para volver a escribirles</h2>${hBar('n', [{ t: 'Les toca seguimiento', ids: ids(hSeg), d: 'Entraron ' + que }, { t: 'Preguntaron por algo que ya no está', ids: ids((p) => vivos(p) && viejos(p)), d: 'Se les puede ofrecer algo parecido' }], true)}`;
}
document.addEventListener('change', (e) => { if (e.target.matches?.('[data-hop]')) { H.op = e.target.value; H.det = null; render(); } });

// Vuelve a dibujar Inicio sin mover la pantalla de lugar.
function hRe() { const y = window.scrollY; render(); window.scrollTo(0, y); }
// Tocar "Inicio" estando en Inicio: vuelve arriba y saca la búsqueda.
document.addEventListener('click', (e) => { const a = e.target.closest?.('#tabs a[data-tab=inicio]'); if (a && route().view === 'inicio') { H.bus = ''; H.set = null; if (location.hash.slice(1) === 'inicio') { render(); window.scrollTo(0, 0); } } });

/* ---------- Deslizar entre pestañas (1.73.0) ----------
   En las cinco pantallas del menú, pasar el dedo de costado lleva a la de al lado. No corre con una hoja abierta, adentro de una propiedad,
   sobre algo que se desliza solo (filas de filtros), donde se está escribiendo ni desde el borde (ahí el iPhone usa el gesto para volver). */
const TABS = ['inicio', 'propiedades', 'personas', 'completar', 'cambios'];
const swTab = () => { const { view, arg } = route(); return S.ready && (view === 'inicio' || !arg) && !$('#sheet').classList.contains('show') ? TABS.indexOf(view) : -1; };
const swLibre = (e, tope) => { for (; e && e !== tope; e = e.parentElement) { if (e === document.activeElement && e.matches('input,textarea,[contenteditable]')) return false; if (e.scrollWidth > e.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return false; } return true; };
let sw = null;
const swPone = (x, tr = '') => { const m = $('#main'); m.style.transition = tr; m.style.transform = x == null ? '' : `translate3d(${x}px,0,0)`; m.style.opacity = x == null ? '' : String(1 - Math.min(0.6, Math.abs(x) / innerWidth)); };
const swQuieto = () => document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
document.addEventListener('touchstart', (e) => {
  if (sw && sw.sale) return; sw = null; const i = swTab(), t = e.touches[0]; if (i < 0 || e.touches.length > 1 || t.clientX < 26 || t.clientX > innerWidth - 26 || !e.target.closest('#main,#top')) return;
  if (!swLibre(e.target, document.body) || String(getSelection() || '')) return; sw = { i, x: t.clientX, y: t.clientY, t: Date.now(), dx: 0, on: false };
  // Se escucha en lo que se tocó: si la pantalla se vuelve a dibujar a mitad del gesto, eso ya no está en la página pero igual avisa.
  const el = e.target, fin = (x) => { el.removeEventListener('touchmove', swMueve); el.removeEventListener('touchend', fin); el.removeEventListener('touchcancel', fin); swFin(x); };
  el.addEventListener('touchmove', swMueve, { passive: true }); el.addEventListener('touchend', fin); el.addEventListener('touchcancel', fin);
}, { passive: true });
const swMueve = (e) => {
  if (!sw || sw.sale) return; if (e.touches.length > 1) { if (sw.on) swPone(0, 'transform .18s,opacity .18s'); sw = null; return; }
  const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
  if (!sw.on) { if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return; if (Math.abs(dx) < Math.abs(dy) * 1.6) { sw = null; return; } sw.on = true; }
  sw.dx = dx; const hay = TABS[sw.i + (dx < 0 ? 1 : -1)]; if (!swQuieto()) swPone(hay ? dx : dx * 0.22);
};
const swFin = (e) => {
  if (!sw || sw.sale) return; const { i, dx, on, t } = sw; if (!on) { sw = null; return; }
  const d = dx < 0 ? 1 : -1, a = TABS[i + d], va = a && e.type === 'touchend' && (Math.abs(dx) > innerWidth * 0.28 || (Math.abs(dx) > 45 && Date.now() - t < 280));
  const limpia = () => { swPone(null); sw = null; }, q = swQuieto();
  if (!va) { sw = null; if (q) return limpia(); swPone(0, 'transform .2s ease-out,opacity .2s'); setTimeout(() => { if (!sw) swPone(null); }, 220); return; }
  sw.sale = true; const ir = () => {
    window.addEventListener('hashchange', () => { if (q) return limpia(); swPone(d * innerWidth * 0.35); void $('#main').offsetWidth; swPone(0, 'transform .22s cubic-bezier(.2,.8,.3,1),opacity .22s'); setTimeout(limpia, 240); }, { once: true });
    volver = true; location.hash = a; // como al volver: cada pestaña queda donde se la dejó
  };
  if (q) return ir(); swPone(-d * innerWidth * 0.6, 'transform .13s ease-in,opacity .13s'); setTimeout(ir, 130);
};

// Vidrio líquido en la Ficha: al deslizar, la foto y su color de fondo se mueven más lento que los paneles y se van apagando.
let pxRaf = 0;
window.addEventListener('scroll', () => {
  if (pxRaf) return;
  pxRaf = requestAnimationFrame(() => {
    pxRaf = 0;
    const h = document.querySelector('.fhero'), a = document.querySelector('.famb'); if (!h && !a) return;
    const root = document.documentElement; if (!root.classList.contains('dark') || root.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const y = Math.max(0, Math.min(window.scrollY, 1200));
    if (h) { h.style.transform = `translate3d(0,${(y * 0.5).toFixed(1)}px,0)`; h.style.opacity = String(Math.max(0, 1 - y / 900).toFixed(3)); }
    if (a) { a.style.transform = `translate3d(0,${(-y * 0.35).toFixed(1)}px,0)`; a.style.opacity = String(Math.max(0.15, 1 - y / 1100).toFixed(3)); }
  });
}, { passive: true });

// Las luces del fondo suben más lento que la pantalla: al deslizar se ven pasar detrás del vidrio.
let bgRaf = 0;
window.addEventListener('scroll', () => {
  if (bgRaf) return;
  bgRaf = requestAnimationFrame(() => {
    bgRaf = 0;
    const bg = document.querySelector('.bgfx'), root = document.documentElement; if (!bg) return;
    if (root.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches) { bg.style.removeProperty('--bgy'); return; }
    bg.style.setProperty('--bgy', `${(-(window.scrollY * 0.4) % 1000).toFixed(1)}px`);
  });
}, { passive: true });
// iPhone instalado: al cerrar el teclado, a veces la pantalla "queda achicada" y el menú flotante aparece
// a la altura del teclado. Se mide cuánto quedó corrido y se baja (--kbfix) hasta que iOS se acomode.
if (navigator.standalone === true) {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  const full = {}; // alto normal visto para cada ancho (vertical / horizontal)
  let tm = 0;
  const typing = () => { const e = document.activeElement; return !!e && (e.isContentEditable || e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && !/^(button|submit|checkbox|radio|file|range|color)$/.test(e.type))); };
  const fix = () => {
    const root = document.documentElement, vv = window.visualViewport, w = window.innerWidth;
    const base = probe.getBoundingClientRect().bottom;
    if (typing()) { root.style.removeProperty('--kbfix'); return; }
    if (!vv || Math.abs(vv.scale - 1) > 0.01) return;
    full[w] = Math.max(full[w] || 0, base);
    const d = Math.round(vv.offsetTop + full[w] - base);
    if (d > 100 && d < 520) root.style.setProperty('--kbfix', d + 'px'); else root.style.removeProperty('--kbfix');
  };
  const later = () => { clearTimeout(tm); tm = setTimeout(fix, 120); };
  // al salir de un campo: un empujoncito de scroll para que iOS recalcule, y después se mide
  document.addEventListener('focusout', () => setTimeout(() => { if (typing()) return; window.scrollBy(0, 1); window.scrollBy(0, -1); fix(); setTimeout(fix, 600); }, 250));
  document.addEventListener('focusin', later);
  for (const ev of ['scroll', 'resize', 'pageshow', 'hashchange']) window.addEventListener(ev, later, { passive: true });
  if (window.visualViewport) { visualViewport.addEventListener('resize', later); visualViewport.addEventListener('scroll', later); }
  fix();
}
/* ---------- Propiedades ---------- */
function vProps() {
  top('Propiedades', `${S.offers.length} ofertas · ${new Set(S.details.map((d) => d.bp_physical_id)).size} propiedades`);
  $('#main').innerHTML = `<div class="view">
    <div class="fpanel">${segProps('propiedades')}
    <div class="srow"><label class="search g">${ICON.search}<input id="pq" placeholder="${S.owners.length ? 'Buscar' : 'Buscar por nombre o barrio'}" value="${esc(S.q)}" aria-label="Buscar propiedad"></label>
    ${S.owners.length ? `<button class="ownb ${S.ownF !== 'todos' ? 'on' : ''}" data-act="ownf" aria-label="Propietario: ${esc(ownFLabel())}"><small>Propietario</small><b>${esc(ownFLabel())}</b></button>` : ''}<button class="ownb ordb ${S.pOrd === 'nuevas' ? 'on' : ''}" data-act="pord" aria-label="Orden: ${S.pOrd === 'nuevas' ? 'últimas adquisiciones' : 'más interesados'}"><small>Orden</small><b>${S.pOrd === 'nuevas' ? 'Últimas' : 'Leads'}</b></button></div>
    <div class="chips opc opfit">${OPS.map((o) => `<button class="chip ${S.op === o ? 'on' : ''} ${S.op === o && o !== 'Todas' ? 'fon' : ''}" data-act="op" data-v="${o}">${o}<span class="cnt" data-c="${o}"></span></button>`).join('')}</div></div>
    <div class="list" id="plist"></div></div>`;
  $('#shareBar').innerHTML = `<button class="fab fab-prop" data-act="newProp" aria-label="Nueva propiedad">${ICON.plus}</button>`;
  const inp = $('#pq');
  inp.addEventListener('input', debounce(() => { S.q = inp.value; listProps(); }, 150));
  listProps();
}
// Número chico en cada burbuja de operación: cuenta lo que se ve con la búsqueda actual.
function setCounts(fn) { document.querySelectorAll('.opc .cnt').forEach((el) => { el.textContent = fn(el.dataset.c); }); }
function segProps(on) {
  const n = S.externals.filter((e) => e.activa).length;
  const fn = S.ready ? falOffers().filter((o) => falMiss(o)).length : 0;
  const ch = (v, t) => `<button class="chip ${on === v ? 'on' : ''}" data-act="seg" data-v="${v}">${t}</button>`;
  return `<div class="segp"><span class="sg">${ch('propiedades', 'Cartera propia')}${ch('externas', 'Captaciones externas' + (n ? ' · ' + n : ''))}</span><span class="segdiv" aria-hidden="true"></span><span class="sg sg4">${ch('publicaciones', 'Publicaciones')}${ch('rapidas', ICON.wa + 'Respuestas rápidas')}${ch('faltantes', 'Faltantes' + (fn ? ' · ' + fn : ''))}${ch('propietarios', 'Propietarios' + (S.owners.length ? ' · ' + S.owners.length : ''))}</span></div>`;
}
// Cuadrado de Drive en la tarjeta: abre la carpeta; apagado si la carpeta no tiene fotos, punteado si no hay carpeta.
function driveTile(o) {
  const url = o.d.drive_url, r = S.drive?.get(o.key), sinFotos = r && r.estado === 'sin_fotos';
  if (!url) return `<span class="prdrv none" role="button" data-act="cardDrive" data-k="${esc(o.key)}" aria-label="Sin carpeta de Drive: tocá para cargarla">${ICON.gdrive}<em>Sin carpeta</em></span>`;
  return `<span class="prdrv ${sinFotos ? 'nofo' : ''}" role="button" data-act="cardDrive" data-k="${esc(o.key)}" aria-label="Abrir la carpeta de Drive${sinFotos ? ' (no tiene fotos)' : ''}">${ICON.gdrive}${sinFotos ? '<em>Sin fotos</em>' : r && r.fotos ? `<em class="n">${r.fotos} fotos</em>` : ''}</span>`;
}
// Subtítulo corto (3-4 palabras) que solo confirma cuál es la propiedad: lo que el título todavía no dice (calle o barrio).
const normTxt = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function locParts(o) {
  const title = normTxt(o.name), seen = new Set(), out = [];
  for (const raw of [o.loc, o.d.zona]) for (let s of String(raw || '').split(/\s+[–—-]\s+|\s*[·,]\s*|\s+\/\s+/)) {
    s = s.trim(); const n = normTxt(s);
    if (!s || n === 'otra' || n === 'cordoba' || n === 'argentina' || seen.has(n)) continue;
    seen.add(n); if (title.includes(n) || n.includes(title)) continue; out.push(s);
  }
  return out;
}
const subShort = (o) => (locParts(o)[0] || '').split(/\s+/).slice(0, 4).join(' ');
const pcPill = (o) => { const pc = hPc(o); return `<span class="prpc n-${hNiv(0, pc, pc === 100)}" style="--p:${pc}" role="button" data-act="cardPc" data-k="${esc(o.key)}" aria-label="${pc}% completa. Abrir en Completar"><i></i>${pc}%</span>`; };
function listProps() {
  const q = S.q.trim().toLowerCase();
  const hit = S.offers.filter((o) => (!q || (o.name + ' ' + o.loc + ' ' + o.d.tipo).toLowerCase().includes(q)) && ownMatch(o));
  setCounts((o) => o === 'Todas' ? hit.length : hit.filter((x) => x.op === o).length);
  // Orden: "Leads" = más interesados primero; "Últimas" = última adquisición (la más nueva en la cartera) primero. Si empatan, por nombre.
  const nLeads = new Map(hit.map((o) => [o.key, clientsOf(o).length]));
  const acq = (o) => new Date(o.p?.created_at || 0).getTime() || 0;
  const rows = hit.filter((o) => S.op === 'Todas' || o.op === S.op).sort(S.pOrd === 'nuevas'
    ? (x, y) => acq(y) - acq(x) || x.name.localeCompare(y.name, 'es')
    : (x, y) => nLeads.get(y.key) - nLeads.get(x.key) || x.name.localeCompare(y.name, 'es'));
  $('#plist').innerHTML = rows.length ? rows.map((o) => {
    const cl = clientsOf(o), n = cl.length, wk = Date.now() - 7 * 864e5;
    const nuevos = S.links.filter((l) => l.property_id === o.pid && l.operation === o.op && new Date(l.created_at) > wk).map((l) => cl.find((p) => p.id === l.person_id)).filter(Boolean).length;
    const act = PUB_OK.includes(o.status), d = o.d, own = ownerOf(o);
    const sub = subShort(o);
    const exp = d.expensas ? (/^\d+$/.test(String(d.expensas).trim()) ? '$' + Number(d.expensas).toLocaleString('es-AR') : money(d.expensas)) : '';
    const ing = d.disponible_desde || '';
    const pAt = S.priceAt?.get(o.key) || o.p.created_at, pd = daysAgo(pAt);
    const falta = act ? [!S.imgs?.get(o.pid) && 'fotos', !d.expensas && 'expensas', !d.owner_id && 'propietario', !d.drive_url && 'Drive'].filter(Boolean) : [];
    const portal = (k, t) => { const r = k === 'web' ? pubGet(o, 'web') : S.pubs?.get(o.key + '|' + k); const e = r ? (k === 'youtube' && r.estado !== 'publicado' ? '' : r.estado) : ''; const nm = (PUB_L.find((x) => x.k === k) || {}).n || k; return `<i class="pp-${k} ${e === 'publicado' ? 'on' : e === 'falta' || e === 'desactualizado' ? 'falta' : ''}" title="${esc(nm)}: ${esc(PUB_TXT[e] || 'No usado')}">${t}</i>`; };
    const chips = (pregPend(o).length ? '<span class="pregchip">❓</span>' : '') + (infoPend(o).length ? '<span class="infochip">✏️</span>' : '') + (numCheck(o).length ? '<span class="warnchip">⚠</span>' : '');
    return `<a class="item card prc" href="#ficha/${encodeURIComponent(o.key)}">
      <div class="prb sb-${esc(String(o.status || '').split(' ')[0])}"><span>${esc(o.status)}</span><span class="prbr">${chips}${act && !o.p.catalog_archived ? pcPill(o) : ''}<span class="prop">${esc(o.op)}</span></span></div>
      <div class="prr"><div class="prm"><p class="prt">${esc(o.name)}</p>${sub ? `<p class="prs">${ICON.pin}<span>${esc(sub)}</span></p>` : ''}
        <div class="prd"><span class="prp">${esc(o.price || 'Precio a confirmar')}</span><span class="prc2 ${exp ? '' : 'wt'}"><b>EXP.</b>${esc(exp || 'Consultar')}</span>${ing ? `<span class="prc2 ${/inmediat/i.test(ing) ? 'ok' : 'wt'}"><b>${o.op === 'Venta' ? 'ENTREGA' : 'INGRESO'}</b>${esc(ing)}</span>` : ''}</div>
        ${act ? `<p class="prmeta"><span class="${pd >= 45 ? 'old' : ''}">Precio igual hace ${pd} ${pd === 1 ? 'día' : 'días'}</span>${falta.length ? ` · <span class="miss">Falta: ${esc(falta.join(', '))}</span>` : ''}</p>` : ''}</div>
      <div class="prside"><span class="prpb" role="button" data-act="cardLeads" data-k="${esc(o.key)}" aria-label="Ver ${n} ${n === 1 ? 'interesado' : 'interesados'}"><span class="prpi ${n ? '' : 'zero'}">${ICON.people}<b>${n}</b>${nuevos ? `<span class="prnw">+${nuevos} semana</span>` : ''}</span></span>
        ${act ? `<span class="prtools">${driveTile(o)}<span class="prport" role="button" data-act="cardPubs" data-k="${esc(o.key)}" aria-label="Ver en Publicaciones">${portal('zonaprop', 'ZP')}${portal('lavoz', 'LV')}${portal('instagram', ICON.pIg)}${portal('whatsapp', ICON.pWab)}${portal('marketplace', ICON.pMkt)}${portal('youtube', ICON.pYt)}</span></span>` : ''}</div></div>
      ${S.ownOk ? (own ? `<span class="prow" role="button" data-act="cardOwner" data-k="${esc(o.key)}">${ICON.key}<span>Propietario: <b>${esc(own.nombre)}</b></span><i>›</i></span>` : `<span class="prow none" role="button" data-act="cardOwner" data-k="${esc(o.key)}">${ICON.key}<span>Propietario sin cargar · tocá para elegir</span><i>›</i></span>`) : ''}</a>`;
  }).join('') : '<p class="empty">No hay propiedades con ese filtro.</p>';
}


/* ---------- Propietarios (solo interno: no se ve en la web ni se comparte) ---------- */
const ownerOf = (o) => S.owners.find((x) => x.id === o.d.owner_id) || null;
const physKey = (o) => o.d.bp_physical_id || o.pid;
const ownMatch = (o) => S.ownF === 'todos' || (S.ownF === 'sin' ? !o.d.owner_id : o.d.owner_id === S.ownF);
const ownFLabel = () => S.ownF === 'todos' ? 'Todos' : S.ownF === 'sin' ? 'Sin definir' : (S.owners.find((x) => x.id === S.ownF)?.nombre || 'Todos');
const physCount = (list) => new Set(list.map(physKey)).size;
async function assignOwner(o, ownerId) {
  const pids = [...new Set(S.details.filter((d) => (d.bp_physical_id || d.property_id) === physKey(o)).map((d) => d.property_id))];
  const { error } = await sb.from('crm_offer_details').update({ owner_id: ownerId, updated_by: S.user?.email || '' }).in('property_id', pids);
  if (error) throw error;
}
function vOwners() {
  top('Propiedades', 'Propietarios (solo interno)');
  if (!S.ownOk) { $('#main').innerHTML = `<div class="view"><div class="fpanel">${segProps('propietarios')}</div><p class="empty">Los propietarios todavía no están disponibles.</p></div>`; return; }
  const sin = S.offers.filter((o) => !o.d.owner_id);
  const card = (own) => {
    const list = S.offers.filter((o) => o.d.owner_id === own.id);
    const names = [...new Set(list.map((o) => o.name))].slice(0, 3).join(' · ');
    return `<button class="item card" data-act="own" data-id="${esc(own.id)}" style="text-align:left;width:100%"><div class="row"><p class="t" style="margin:0">${esc(own.nombre)}</p><span class="mu" style="font-size:13px">${physCount(list)} ${physCount(list) === 1 ? 'propiedad' : 'propiedades'}</span></div>${names ? `<p class="s" style="margin:6px 0 0">${esc(names)}${list.length > 3 ? '…' : ''}</p>` : ''}</button>`;
  };
  $('#main').innerHTML = `<div class="view"><div class="fpanel">${segProps('propietarios')}</div>
    <button class="btn2" data-act="ownNew">+ Nuevo propietario</button>
    <div class="list">${S.owners.map(card).join('') || '<p class="empty">Todavía no cargaste propietarios.</p>'}
    ${sin.length ? `<button class="item card" data-act="ownf2" style="text-align:left;width:100%"><div class="row"><p class="t" style="margin:0">A confirmar</p><span class="mu" style="font-size:13px">${physCount(sin)} ${physCount(sin) === 1 ? 'propiedad' : 'propiedades'}</span></div><p class="s" style="margin:6px 0 0">Sin propietario cargado. Se asigna desde la ficha de cada una.</p></button>` : ''}</div></div>`;
  if (S.ownFocus) { const id = S.ownFocus; S.ownFocus = null; const c = [...document.querySelectorAll('[data-act="own"]')].find((x) => x.dataset.id === id); if (c) { c.classList.add('pfocus'); c.scrollIntoView({ block: 'center' }); setTimeout(() => c.classList.remove('pfocus'), 4000); } openOwner(id); }
  const b = document.querySelector('[data-act="ownf2"]'); if (b) b.removeAttribute('data-act'), b.onclick = () => { S.ownF = 'sin'; location.hash = 'propiedades'; };
}
function openOwner(id) {
  const own = S.owners.find((x) => x.id === id); if (!own) return;
  const list = S.offers.filter((o) => o.d.owner_id === id);
  openSheet(`<div class="grab"></div><h3>${esc(own.nombre)}</h3>
    ${own.telefono ? `<p class="mu" style="margin:0">${esc(own.telefono)}</p>` : ''}
    ${own.notas ? `<p style="margin:0;font-size:14px;white-space:pre-line">${esc(own.notas)}</p>` : ''}
    <div class="g" style="padding:2px 16px">${list.map((o) => `<a class="lrow" href="#ficha/${encodeURIComponent(o.key)}"><span>${esc(o.name)}</span><span class="mu">${esc(o.op)}</span></a>`).join('') || '<p class="mu" style="margin:12px 0">Todavía no tiene propiedades asignadas.</p>'}</div>
    <div class="grid2"><button class="btn2" id="oed">Editar</button><button class="btn2" id="ofl">Ver en Cartera</button></div>
    ${own.telefono ? `<a class="btn" href="${esc(waLink(own.telefono, ''))}" target="_blank" rel="noopener">Abrir WhatsApp</a>` : ''}`);
  $('#oed').onclick = () => openOwnerForm(own);
  $('#ofl').onclick = () => { S.ownF = id; closeSheet(); location.hash = 'propiedades'; };
}
function openOwnerForm(own, then) {
  openSheet(`<div class="grab"></div><h3>${own ? 'Editar propietario' : 'Nuevo propietario'}</h3>
    <form id="of" style="display:flex;flex-direction:column;gap:12px" novalidate>
      <input class="f" name="n" value="${esc(own?.nombre || '')}" placeholder="Nombre" aria-label="Nombre">
      <input class="f" name="t" value="${esc(own?.telefono || '')}" placeholder="Teléfono (opcional)" aria-label="Teléfono" inputmode="tel">
      <textarea class="f" name="x" rows="4" placeholder="Notas internas (opcional)" aria-label="Notas">${esc(own?.notas || '')}</textarea>
      <div class="grid2"><button type="button" class="btn2" id="ofc">Cancelar</button><button class="btn" type="submit">Guardar</button></div>
      ${own ? '<button type="button" class="btn2" id="ofd">Eliminar propietario</button>' : ''}</form>`);
  const f = $('#of'); setTimeout(() => f.n.focus(), 320);
  $('#ofc').onclick = () => closeSheet();
  if (own) $('#ofd').onclick = async () => { if (!confirm('¿Eliminar a ' + own.nombre + '? Sus propiedades quedan sin propietario.')) return; if (await run(async () => { const { error } = await sb.from('crm_owners').delete().eq('id', own.id); if (error) throw error; }, 'Propietario eliminado')) closeSheet(); };
  f.onsubmit = async (e) => {
    e.preventDefault(); const nombre = f.n.value.trim(); if (!nombre) { toast('Poné un nombre', true); return; }
    const row = { nombre, telefono: f.t.value.trim() || null, notas: f.x.value.trim() || null };
    let newId = null;
    const ok = await run(async () => {
      if (own) { const { error } = await sb.from('crm_owners').update(row).eq('id', own.id); if (error) throw error; }
      else { const { data, error } = await sb.from('crm_owners').insert(row).select().single(); if (error) throw error; newId = data.id; }
    });
    if (ok) { closeSheet(); if (then && newId) then(newId); }
  };
}
function openPickOwner(o) {
  const cur = o.d.owner_id || '';
  openSheet(`<div class="grab"></div><h3>Propietario</h3>
    <div class="g" style="padding:2px 16px">${S.owners.map((x) => `<button class="lrow" data-oid="${esc(x.id)}"><span>${esc(x.nombre)}</span>${x.id === cur ? '<span class="mu">Actual</span>' : ''}</button>`).join('')}
    <button class="lrow" data-oid=""><span>Sin definir</span>${cur ? '' : '<span class="mu">Actual</span>'}</button></div>
    <button class="btn2" id="onew">+ Nuevo propietario</button>
    <p class="mu" style="margin:0;font-size:12px;text-align:center">Se aplica a todas las ofertas de esta propiedad. No se ve en la web.</p>`);
  document.querySelectorAll('[data-oid]').forEach((b) => { b.onclick = async () => { const id = b.dataset.oid || null; if (id === (o.d.owner_id || null)) { closeSheet(); return; } if (await run(() => assignOwner(o, id), 'Propietario guardado')) closeSheet(); }; });
  $('#onew').onclick = () => openOwnerForm(null, (id) => run(() => assignOwner(o, id), 'Propietario guardado'));
}
function openOwnerFilter() {
  openSheet(`<div class="grab"></div><h3>Filtrar por propietario</h3>
    <div class="g" style="padding:2px 16px">
    <button class="lrow" data-f="todos"><span>Todos</span></button>
    ${S.owners.map((x) => `<button class="lrow" data-f="${esc(x.id)}"><span>${esc(x.nombre)}</span><span class="mu">${physCount(S.offers.filter((o) => o.d.owner_id === x.id))}</span></button>`).join('')}
    <button class="lrow" data-f="sin"><span>Sin definir</span></button></div>`);
  document.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { S.ownF = b.dataset.f; closeSheet(); render(); }; });
}

/* ---------- Publicaciones ---------- */
const PUB_L = [{ k: 'zonaprop', n: 'Zona Prop' }, { k: 'lavoz', n: 'La Voz' }, { k: 'marketplace', n: 'Marketplace' }, { k: 'instagram', n: 'Instagram' }, { k: 'web', n: 'Web', auto: true }, { k: 'whatsapp', n: 'Catálogo WhatsApp' }, { k: 'youtube', n: 'YouTube', opt: true }];
const PUB_MAN = PUB_L.filter((l) => !l.auto && !l.opt).map((l) => l.k);
const PUB_NEXT = { falta: 'publicado', publicado: 'desactualizado', desactualizado: 'falta' };
const PUB_TXT = { publicado: 'Publicado', desactualizado: 'Desact.', falta: 'Falta' };
const PUB_OK = ['Disponible', 'Reservada']; // la reserva se puede caer: sigue en seguimiento
const pubOffers = () => S.offers.filter((o) => !o.p.catalog_archived && PUB_OK.includes(o.status));
const pubHidden = () => S.offers.filter((o) => !o.p.catalog_archived && !PUB_OK.includes(o.status)).length;
function pubGet(o, k) {
  if (k === 'web') return { estado: o.p.published ? 'publicado' : 'falta', auto: true };
  return S.pubs.get(o.key + '|' + k) || { estado: 'falta' };
}
const daysAgo = (iso) => iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : 0;
function vPubs() {
  top('Publicaciones', 'Dónde está publicada cada una');
  if (!S.pubOk) { $('#main').innerHTML = `<div class="view"><div class="fpanel">${segProps('publicaciones')}</div><p class="empty">No se pudieron cargar las publicaciones. Probá de nuevo en un rato.</p></div>`; return; }
  const F = S.pubF, all = pubOffers();
  const vistas = `<div class="pubv" role="group" aria-label="Qué ver">${[['tabla', 'Todos los portales'], ['zp', 'Cuentas Zona Prop']].map(([v, t]) => `<button class="chip ${F.vista === v ? 'on' : ''}" aria-pressed="${F.vista === v}" data-act="pubVista" data-v="${v}">${t}</button>`).join('')}</div>`;
  if (F.vista === 'zp') { $('#main').innerHTML = `<div class="view"><div class="fpanel">${segProps('publicaciones')}</div>${vistas}${zpView()}</div>`; bandify(); return; }
  const zonas = ['Todas', ...[...new Set(all.map((o) => o.d.zona || 'Sin barrio'))].sort((a, b) => a.localeCompare(b, 'es'))];
  const sum = PUB_L.map((l) => {
    if (l.auto) { const m = all.filter((o) => !o.p.published).length; return `<div class="pubs-s g"><b>${l.n}</b><span class="n ${m ? 'bad' : 'ok'}">${m} <small>${m === 1 ? 'falta' : 'faltan'}</small></span><small class="mu">Se completa sola</small></div>`; }
    if (l.opt) { const c = all.filter((o) => pubGet(o, l.k).estado === 'publicado').length; return `<div class="pubs-s g"><b>${l.n}</b><span class="n ok">${c} <small>${c === 1 ? 'con video' : 'con video'}</small></span><small class="mu">Opcional</small></div>`; }
    const m = all.filter((o) => pubGet(o, l.k).estado === 'falta').length, d = all.filter((o) => pubGet(o, l.k).estado === 'desactualizado').length;
    return `<div class="pubs-s g"><b>${l.n}</b><span class="n ${m ? 'bad' : 'ok'}">${m} <small>${m === 1 ? 'falta' : 'faltan'}</small></span><small class="mu">${d} ${d === 1 ? 'desactualizada' : 'desactualizadas'}</small></div>`;
  }).join('');
  $('#main').innerHTML = `<div class="view">
    <div class="fpanel">${segProps('publicaciones')}</div>
    ${vistas}
    <div class="pubs-sum">${sum}</div>
    <div class="chips" style="flex-wrap:wrap">
      <button class="chip ${F.miss ? 'on pubf-miss' : ''}" data-act="pubf" data-v="miss">Me falta publicar</button>
      <button class="chip ${F.old ? 'on pubf-old' : ''}" data-act="pubf" data-v="old">Desactualizado</button>
      <select class="chip pubsel" id="pubOp" aria-label="Operación">${OPS.map((x) => `<option value="${x}" ${F.op === x ? 'selected' : ''}>${x === 'Todas' ? 'Operación: todas' : x}</option>`).join('')}</select>
      <select class="chip pubsel" id="pubZona" aria-label="Barrio">${zonas.map((x) => `<option value="${esc(x)}" ${F.zona === x ? 'selected' : ''}>${x === 'Todas' ? 'Barrio: todos' : esc(x)}</option>`).join('')}</select>
    </div>
    <p class="mu" style="margin:-4px 0 0;font-size:13px">Tocá una celda para cambiar: 🟢 Publicado → 🟡 Desactualizado → 🔴 Falta. Queda la fecha de hoy. En Zona Prop elegís también la cuenta.</p>
    <div id="pubT"></div>
    <p class="mu" style="margin:0;font-size:12px">Solo se listan las propiedades Disponibles o Reservadas${pubHidden() ? ` (${pubHidden()} alquiladas o vendidas quedan afuera hasta que vuelvan a estar disponibles)` : ''}. La columna Web se completa sola desde el CRM. Más adelante se pueden sumar Mercado Libre y Argenprop.</p>
  </div>`;
  $('#pubOp').addEventListener('change', (e) => { F.op = e.target.value; pubTable(); });
  $('#pubZona').addEventListener('change', (e) => { F.zona = e.target.value; pubTable(); });
  pubTable();
  bandify();
}
function pubTable() {
  const F = S.pubF;
  const rows = pubOffers().filter((o) => {
    const st = PUB_MAN.map((k) => pubGet(o, k).estado);
    if (F.miss && !st.includes('falta') && o.p.published) return false;
    if (F.old && !st.includes('desactualizado')) return false;
    if (F.op !== 'Todas' && o.op !== F.op) return false;
    if (F.zona !== 'Todas' && (o.d.zona || 'Sin barrio') !== F.zona) return false;
    return true;
  });
  const total = pubOffers().length;
  $('#pubT').innerHTML = `<p class="mu" style="margin:0 0 8px;font-size:13px;text-align:right">${rows.length} de ${total}</p>
  <div class="pubs-wrap g"><table class="pubs"><thead><tr><th scope="col">Propiedad</th>${PUB_L.map((l) => `<th scope="col">${l.n}</th>`).join('')}</tr></thead><tbody>
  ${rows.length ? rows.map((o) => {
    const al = [];
    if (!S.imgs.get(o.pid)) al.push('Sin fotos en la web');
    if (!String(o.desc || '').trim()) al.push('Le falta descripción');
    const viejos = PUB_MAN.filter((k) => { const r = pubGet(o, k); return r.estado === 'publicado' && daysAgo(r.revisado_at) > 30; }).length;
    if (viejos) al.push(`Publicado hace más de 30 días${viejos > 1 ? ' en ' + viejos + ' lugares' : ''}`);
    return `<tr data-key="${esc(o.key)}"><th scope="row"><a href="#ficha/${encodeURIComponent(o.key)}" class="pn">${esc(o.name)}</a>
      <span class="pm"><span class="opk opk-${esc(o.op)}">${esc(o.op)}</span><span class="badge">${esc(o.d.zona || 'Sin barrio')}</span></span>
      ${al.map((a) => `<span class="pa">⚠ ${esc(a)}</span>`).join('')}</th>
      ${PUB_L.map((l) => {
        const r = pubGet(o, l.k);
        let sub = l.auto ? 'Automático' : r.estado === 'falta' ? (l.opt ? 'Sin video' : 'Sin publicar') : 'Rev. ' + fmtShort(r.revisado_at);
        if (l.k === 'zonaprop' && r.estado !== 'falta' && r.cuenta) sub = 'Cuenta ' + esc(r.cuenta) + (r.revisado_at ? ' · ' + fmtShort(r.revisado_at) : '');
        return `<td><button class="pc pc-${r.estado}${l.auto ? ' auto' : ''}" ${l.auto ? 'disabled' : `data-act="pubTap" data-key="${esc(o.key)}" data-l="${l.k}"`} aria-label="${esc(l.n)}: ${PUB_TXT[r.estado]}${l.auto ? ', automático' : ', tocá para cambiar'}"><b><i></i>${l.opt && r.estado === 'falta' ? 'Sin video' : PUB_TXT[r.estado]}</b><small>${sub}</small></button></td>`;
      }).join('')}</tr>`;
  }).join('') : `<tr><td colspan="${PUB_L.length + 1}"><p class="empty">No hay propiedades con ese filtro.</p></td></tr>`}
  </tbody></table></div>`;
  if (S.pubFocus) { const f = S.pubFocus; S.pubFocus = null; setTimeout(() => pubFocusRow(f), 80); }
}
// Viene de tocar los portales en la tarjeta: lleva a la fila de esa propiedad y la resalta.
function pubFocusRow(f) {
  const tr = [...document.querySelectorAll('.pubs tr[data-key]')].find((r) => r.dataset.key === f.k); if (!tr) return;
  tr.classList.add('pfocus'); tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const i = PUB_L.findIndex((l) => l.k === f.l), td = i >= 0 ? tr.children[i + 1] : null, w = $('.pubs-wrap');
  if (td) { td.classList.add('pfocus'); if (w) w.scrollTo({ left: Math.max(0, td.offsetLeft - w.clientWidth / 2 + td.offsetWidth / 2), behavior: 'smooth' }); }
  setTimeout(() => { tr.classList.remove('pfocus'); td?.classList.remove('pfocus'); }, 4000);
}
const fmtShort = (iso) => { if (!iso) return ''; const d = new Date(iso); return d.getDate() + '/' + (d.getMonth() + 1); };
async function pubTap(key, lugar) {
  const o = S.byKey.get(key); if (!o) return;
  if (lugar === 'zonaprop') { zpEdit(o); return; }
  const mk = key + '|' + lugar, prev = S.pubs.get(mk);
  const estado = lugar === 'youtube' ? ((prev || {}).estado === 'publicado' ? 'falta' : 'publicado') : PUB_NEXT[(prev || { estado: 'falta' }).estado];
  await pubSave(o, lugar, estado, prev?.cuenta || null);
}
async function pubSave(o, lugar, estado, cuenta) {
  const hoy = new Date().toISOString();
  const row = { property_id: o.pid, operation: o.op, lugar, estado, cuenta, revisado_at: estado === 'falta' ? null : hoy, updated_by: S.user?.email || '', updated_at: hoy };
  return pubPut(o, row);
}
async function pubPut(o, row) {
  const mk = o.key + '|' + row.lugar, prev = S.pubs.get(mk);
  S.pubs.set(mk, row); pubRefresh();
  const { error } = await sb.from('crm_publications').upsert(row, { onConflict: 'property_id,operation,lugar' });
  if (error) { console.warn(error); prev ? S.pubs.set(mk, prev) : S.pubs.delete(mk); pubRefresh(); toast(errMsg(error), true); return false; }
  return true;
}
function pubRefresh() { const y = window.scrollY, x = $('.pubs-wrap')?.scrollLeft || 0; vPubs(); const w = $('.pubs-wrap'); if (w) w.scrollLeft = x; window.scrollTo(0, y); }

/* ---------- Zona Prop por cuenta: qué aviso está en cada cuenta y cuántas consultas trae ----------
   La cuenta de cada aviso está en crm_publications.cuenta ("a + b" si está en dos). Las consultas se
   cuentan por la casilla que las trajo (crm_people.created_by = 'script:<cuenta>@…'). No se guardan nombres acá. */
const zpCta = (c) => /uriel/i.test(c || '') ? 'Uriel' : String(c || '').trim();
const zpNom = (c) => c === 'Uriel' ? (S.zpRaw || c) : c; // la cuenta personal se muestra con el nombre de su casilla
const zpRow = (o) => S.pubs.get(o.key + '|zonaprop') || { estado: 'falta' };
const zpOn = (o) => zpRow(o).estado !== 'falta';
const zpCtas = (o) => zpOn(o) ? [...new Set(String(zpRow(o).cuenta || '').split('+').map(zpCta).filter(Boolean))] : [];
const zpSort = (a, b) => (b === 'Uriel') - (a === 'Uriel') || a.localeCompare(b, 'es', { numeric: true });
const zpBaja = (o) => o.p.catalog_archived || !PUB_OK.includes(o.status); // publicada, pero ya no se ofrece
function zpLeads() {
  const add = (m, k, at) => { const x = m.get(k) || { n: 0, last: '' }; x.n++; if (at > x.last) x.last = at; m.set(k, x); };
  const by = new Map(), tot = new Map(), quien = new Map();
  for (const p of S.people) { const m = /^script:([^@]+)@/.exec(p.created_by || ''); if (m) { const c = zpCta(m[1]); if (c === 'Uriel') S.zpRaw = m[1]; quien.set(p.id, [c, p.created_at]); add(tot, c, p.created_at); } }
  for (const l of S.links) { const q = quien.get(l.person_id); if (q) add(by, l.property_id + '|' + l.operation + '|' + q[0], q[1]); }
  return { by, tot };
}
const zpAll = (tot) => [...new Set([...S.offers.flatMap(zpCtas), ...tot.keys()])].sort(zpSort);
const zpP = (n, a, b) => plural(String(n), a, b);
const zpN = (n) => n ? zpP(n, 'consulta', 'consultas') : 'sin consultas';
function zpView() {
  const F = S.pubF, L = zpLeads(), av = S.offers.filter(zpOn), sin = pubOffers().filter((o) => !zpOn(o));
  const ctas = zpAll(L.tot), of = (c) => av.filter((o) => zpCtas(o).includes(c)), nn = av.filter((o) => !zpCtas(o).length), bajar = av.filter(zpBaja);
  if (F.cta && !['sin', 'baja', 'nn'].includes(F.cta) && !ctas.includes(F.cta)) F.cta = '';
  const ch = (v, t, n, cls = '') => `<button class="chip ${F.cta === v ? 'on' : ''} ${cls}" aria-pressed="${F.cta === v}" data-act="zpCta" data-v="${esc(v)}">${esc(t)}${n === '' ? '' : ` · ${n}`}</button>`;
  const fila = (o, c) => {
    const r = zpRow(o), x = c && L.by.get(o.key + '|' + c), mas = zpCtas(o).filter((k) => k !== c), al = [];
    if (zpOn(o) && zpBaja(o)) al.push(`Figura ${(o.p.catalog_archived ? 'archivada' : o.status).toLowerCase()}: conviene bajar el aviso`);
    else if (r.estado === 'desactualizado') al.push('El aviso está desactualizado');
    if (c && mas.length) al.push('También en ' + mas.map(zpNom).join(' y '));
    const sub = c ? zpN(x ? x.n : 0) : zpOn(o) ? zpCtas(o).map(zpNom).join(' y ') : 'Sin publicar';
    return `<div class="zpr"><button class="zpgo" data-act="zpEdit" data-key="${esc(o.key)}"><i class="zpd ${zpOn(o) && zpBaja(o) ? 'baja' : r.estado}"></i><span class="zpt"><b>${esc(o.name)}</b><small><span class="opk opk-${esc(o.op)}">${esc(o.op)}</span>${esc(sub)}</small>${al.map((a) => `<small class="zpa">${esc(a)}</small>`).join('')}</span></button>${zpOn(o)
      ? `<button class="zpx" data-act="zpFin" data-key="${esc(o.key)}" data-c="${esc(c || '')}" aria-label="Finalicé el aviso de ${esc(o.name)}">Finalicé</button>`
      : `<button class="zpx mas" data-act="zpEdit" data-key="${esc(o.key)}" aria-label="Publiqué ${esc(o.name)}">Publiqué</button>`}</div>`;
  };
  const caja = (t, sub, os, c) => `<section class="g zpg"><div class="zph"><span><b>${esc(t)}</b><small class="mu">${sub}</small></span>${c ? `<button class="zpadd" data-act="zpAdd" data-c="${esc(c)}">+ Agregar</button>` : ''}</div>${os.map((o) => fila(o, c)).join('') || '<p class="mu" style="margin:0;padding:10px 0 4px;font-size:13px">Ningún aviso cargado en esta cuenta.</p>'}</section>`;
  const cta = (c) => { const os = of(c), t = L.tot.get(c); return caja(zpNom(c), `${zpP(os.length, 'aviso', 'avisos')} · ${zpN(t?.n || 0)}${t ? ' en total, la última ' + esc(agoText(minsAgo(t.last))) : ''}`, os.sort((a, b) => (L.by.get(b.key + '|' + c)?.n || 0) - (L.by.get(a.key + '|' + c)?.n || 0)), c); };
  const cNn = () => caja('Sin cuenta cargada', 'Tocá para poner en qué cuenta está', nn), cBaja = () => caja('Para bajar', 'Siguen marcadas como publicadas', bajar), cSin = () => caja('Sin publicar en Zona Prop', zpP(sin.length, 'propiedad', 'propiedades') + ' Disponibles o Reservadas', sin);
  const cuerpo = F.cta === 'sin' ? cSin() : F.cta === 'baja' ? cBaja() : F.cta === 'nn' ? cNn() : F.cta ? cta(F.cta) : (nn.length ? cNn() : '') + ctas.map(cta).join('');
  return `<div class="chips" style="flex-wrap:wrap">${ch('', 'Todas las cuentas', '')}${ctas.map((c) => ch(c, zpNom(c), of(c).length)).join('')}${nn.length ? ch('nn', 'Sin cuenta', nn.length, 'zpw') : ''}${bajar.length ? ch('baja', 'Para bajar', bajar.length, 'zpw') : ''}${ch('sin', 'Sin publicar', sin.length)}<button class="chip" data-act="zpNew">+ Otra cuenta</button></div>
    <p class="mu" style="margin:-4px 0 0;font-size:13px">¿Bajaste un aviso? <b>Finalicé</b>. ¿Subiste uno? <b>+ Agregar</b> en esa cuenta. Tocá el nombre para cambiar todo lo demás.</p>${cuerpo}
    <p class="mu" style="margin:0;font-size:12px">Las consultas son las que entraron solas al CRM desde cada cuenta de Zona Prop. Esto anota lo que hiciste: el aviso lo subís o bajás vos en Zona Prop.</p>${S.zpUndo ? `<div class="zpundo" role="status"><span>${esc(S.zpUndo.t)}</span><button data-act="zpUndo">Deshacer</button></div>` : ''}`;
}
const zpPide = () => zpCta((prompt('Nombre de la cuenta de Zona Prop') || '').replace(/@.*$/, '').replace(/\+/g, ' '));
// Un toque: anota el cambio y deja "Deshacer" unos segundos (vuelve a la fila tal cual estaba).
let zpUndoT;
async function zpGuardar(o, ctas, est, t) {
  const antes = S.pubs.get(o.key + '|zonaprop') || { property_id: o.pid, operation: o.op, lugar: 'zonaprop', estado: 'falta', cuenta: null, revisado_at: null, updated_by: S.user?.email || '', updated_at: new Date().toISOString() };
  S.zpUndo = { o, antes, t }; clearTimeout(zpUndoT); zpUndoT = setTimeout(() => { S.zpUndo = null; $('.zpundo')?.remove(); }, 9000);
  const cs = [...new Set(ctas)].sort(zpSort);
  const ok = await pubSave(o, 'zonaprop', cs.length ? est : 'falta', cs.join(' + ') || null);
  if (!ok) { S.zpUndo = null; $('.zpundo')?.remove(); }
  return ok;
}
function zpFin(o, c) { zpGuardar(o, c ? zpCtas(o).filter((k) => k !== c) : [], zpRow(o).estado, `${c ? 'Quitado de ' + zpNom(c) : 'Sin publicar'}: ${o.name}`); }
async function zpDeshacer() { const u = S.zpUndo; if (!u) return; S.zpUndo = null; clearTimeout(zpUndoT); if (await pubPut(u.o, { ...u.antes })) toast('Quedó como estaba'); }
// Agregar avisos a una cuenta: lista con buscador; si ya está en otra cuenta pregunta si la pasó o está en las dos.
function zpAdd(c) {
  let q = '', dudo = null;
  const os = () => pubOffers().filter((o) => !zpCtas(o).includes(c) && (!q || normTxt(o.name + ' ' + (o.d.zona || '') + ' ' + o.op).includes(normTxt(q)))).sort((a, b) => zpOn(a) - zpOn(b) || a.name.localeCompare(b.name, 'es', { numeric: true }));
  const pon = (o, ctas) => { closeSheet(); zpGuardar(o, ctas, 'publicado', `Agregado a ${zpNom(c)}: ${o.name}`); };
  const lista = () => {
    const l = os();
    $('#zal').innerHTML = l.map((o) => `<div class="zpr"><button class="zpgo" data-za="${esc(o.key)}"><span class="zpt"><b>${esc(o.name)}</b><small><span class="opk opk-${esc(o.op)}">${esc(o.op)}</span>${zpOn(o) ? 'Está en ' + esc(zpCtas(o).map(zpNom).join(' y ') || 'una cuenta sin cargar') : 'Sin publicar'}</small></span>${dudo === o.key ? '' : '<span class="zpx mas">Agregar</span>'}</button></div>${dudo === o.key ? `<div class="opts c2 zpd2"><button class="opt" data-zm="pasa">La pasé de ${esc(zpCtas(o).map(zpNom).join(' y '))}</button><button class="opt" data-zm="dos">Está en las dos</button></div>` : ''}`).join('') || '<p class="empty">No hay propiedades con ese nombre.</p>';
    $('#zal').querySelectorAll('[data-za]').forEach((b) => { b.onclick = () => { const o = S.byKey.get(b.dataset.za); if (zpCtas(o).length) { dudo = dudo === o.key ? null : o.key; lista(); } else pon(o, [c]); }; });
    $('#zal').querySelectorAll('[data-zm]').forEach((b) => { b.onclick = () => { const o = S.byKey.get(dudo); pon(o, b.dataset.zm === 'pasa' ? [c] : [...zpCtas(o), c]); }; });
  };
  openSheet(`<div class="grab"></div><h3>Agregar a ${esc(zpNom(c))}</h3><p class="mu" style="margin:-8px 0 0;font-size:14px">¿Qué propiedad publicaste en esta cuenta?</p><label class="search g">${ICON.search}<input id="zaq" placeholder="Buscar propiedad" aria-label="Buscar propiedad"></label><div id="zal"></div>`);
  $('#zaq').oninput = (e) => { q = e.target.value; dudo = null; lista(); };
  lista();
}
function zpEdit(o) {
  const r = zpRow(o), sel = new Set(zpCtas(o)), nom = zpAll(zpLeads().tot); let est = r.estado === 'falta' ? 'publicado' : r.estado;
  const pinta = () => {
    openSheet(`<div class="grab"></div><h3>Zona Prop</h3><p class="mu" style="margin:-8px 0 0;font-size:14px">${esc(o.name)} · ${esc(o.op)}</p>
      <div class="opts c3 zpe">${[['publicado', 'Publicado'], ['desactualizado', 'Desactualizado'], ['falta', 'Sin publicar']].map(([k, t]) => `<button class="opt ${est === k ? 'on' : ''}" aria-pressed="${est === k}" data-ze="${k}">${t}</button>`).join('')}</div>
      ${est === 'falta' ? '' : `<p class="lbl" style="margin:0">¿En qué cuenta está? Podés elegir más de una.</p>
      <div class="chips" style="flex-wrap:wrap">${nom.map((c) => `<button class="chip ${sel.has(c) ? 'on' : ''}" aria-pressed="${sel.has(c)}" data-zc="${esc(c)}">${sel.has(c) ? '✓ ' : ''}${esc(zpNom(c))}</button>`).join('')}<button class="chip" id="zpo">+ Otra cuenta</button></div>`}
      <button class="btn" id="zps">Guardar</button><a class="btn2" href="#ficha/${encodeURIComponent(o.key)}">Abrir la ficha</a>`);
    document.querySelectorAll('[data-ze]').forEach((b) => { b.onclick = () => { est = b.dataset.ze; pinta(); }; });
    document.querySelectorAll('[data-zc]').forEach((b) => { b.onclick = () => { const c = b.dataset.zc; sel.has(c) ? sel.delete(c) : sel.add(c); pinta(); }; });
    if ($('#zpo')) $('#zpo').onclick = () => { const c = zpPide(); if (!c) return; if (!nom.includes(c)) nom.push(c); sel.add(c); pinta(); };
    $('#zps').onclick = async () => {
      if (est !== 'falta' && !sel.size) { toast('Elegí en qué cuenta está.', true); return; }
      closeSheet(); if (await pubSave(o, 'zonaprop', est, est === 'falta' ? null : [...sel].sort(zpSort).join(' + '))) toast('Guardado');
    };
  };
  pinta();
}

/* ---------- Faltantes: qué le falta a cada propiedad para estar lista ---------- */
const DESC_MIN = 200; // menos caracteres = descripción muy corta
const FAL_C = [{ k: 'desc', n: 'Descripción comercial' }, { k: 'cond', n: 'Respuesta de WhatsApp' }, { k: 'drive', n: 'Fotos en Drive' }, { k: 'web', n: 'Fotos en la web' }];
const falOffers = () => pubOffers();
function falGet(o, k) {
  if (k === 'desc') { const t = String(o.desc || '').trim(); return !t ? { st: 'falta', t: 'Falta', s: 'Sin texto' } : t.length < DESC_MIN ? { st: 'corta', t: 'Muy corta', s: t.length + ' letras' } : dsFalta(o).length ? { st: 'corta', t: 'Incompleta', s: 'Falta ' + pqNom(dsFalta(o).map((g) => g.n)) } : { st: 'ok', t: 'Lista', s: '' }; }
  if (k === 'cond') return String(o.d.condiciones_requisitos || '').trim() ? { st: 'ok', t: 'Lista', s: '' } : { st: 'falta', t: 'Falta', s: 'Sin texto' };
  if (k === 'web') { const n = S.imgs.get(o.pid) || 0; return n ? { st: 'ok', t: n + (n === 1 ? ' foto' : ' fotos'), s: '' } : { st: 'falta', t: 'Falta', s: 'Sin fotos' }; }
  const r = S.drive.get(o.key);
  if (!r) return { st: 'norev', t: 'Sin revisar', s: '' };
  const when = 'Rev. ' + fmtShort(r.revisado_at);
  if (r.estado === 'con_fotos') return { st: 'ok', t: r.fotos + (r.fotos === 1 ? ' foto' : ' fotos'), s: when, url: r.carpeta_url };
  if (r.estado === 'sin_carpeta') return { st: 'falta', t: 'Sin carpeta', s: when };
  return { st: 'falta', t: 'Carpeta vacía', s: when, url: r.carpeta_url };
}
const falBad = (st) => st === 'falta' || st === 'corta';
const falMiss = (o) => FAL_C.some((c) => falBad(falGet(o, c.k).st));
function vFalt() {
  top('Faltantes', 'Qué le falta a cada una');
  const F = S.falF, all = falOffers();
  const lastRev = [...S.drive.values()].reduce((m, r) => (!m || r.revisado_at > m ? r.revisado_at : m), null);
  const sum = FAL_C.map((c) => {
    const m = all.filter((o) => falGet(o, c.k).st === 'falta').length, co = c.k === 'desc' ? all.filter((o) => falGet(o, 'desc').st === 'corta').length : 0;
    const nr = c.k === 'drive' ? all.filter((o) => falGet(o, 'drive').st === 'norev').length : 0;
    const sub = c.k === 'desc' ? `${co} muy ${co === 1 ? 'corta' : 'cortas'}` : c.k === 'drive' ? (lastRev ? 'Revisado el ' + fmtShort(lastRev) + (nr ? ` · ${nr} sin revisar` : '') : 'Sin revisar') : c.k === 'web' ? 'Se ve en la web' : 'Para mandar por WhatsApp';
    return `<button class="pubs-s g fals ${F.col === c.k ? 'on' : ''}" data-act="falCol" data-v="${c.k}" aria-pressed="${F.col === c.k}"><b>${c.n}</b><span class="n ${m || co ? 'bad' : 'ok'}">${m} <small>${m === 1 ? 'falta' : 'faltan'}</small></span><small class="mu">${sub}</small></button>`;
  }).join('');
  const listas = all.filter((o) => !falMiss(o)).length;
  $('#main').innerHTML = `<div class="view">
    <div class="fpanel">${segProps('faltantes')}</div>
    <div class="pubs-sum">${sum}<div class="pubs-s g"><b>Completas</b><span class="n ok">${listas} <small>de ${all.length}</small></span><small class="mu">Tienen todo listo</small></div></div>
    <div class="chips" style="flex-wrap:wrap">
      <button class="chip ${F.miss ? 'on pubf-miss' : ''}" data-act="falf" data-v="miss">Me falta algo</button>
      ${F.col ? `<button class="chip on" data-act="falCol" data-v="${F.col}">Solo: ${esc(FAL_C.find((c) => c.k === F.col).n)} ✕</button>` : ''}
      <select class="chip pubsel" id="falOp" aria-label="Operación">${OPS.map((x) => `<option value="${x}" ${F.op === x ? 'selected' : ''}>${x === 'Todas' ? 'Operación: todas' : x}</option>`).join('')}</select>
    </div>
    <p class="mu" style="margin:-4px 0 0;font-size:13px">Tocá una celda para ir directo a esa parte de la ficha y completarla. Tocá un contador para ver solo eso.</p>
    <div id="falT"></div>
    <p class="mu" style="margin:0;font-size:12px">Solo se listan las propiedades Disponibles o Reservadas. Descripción "muy corta" = menos de ${DESC_MIN} letras. Las fotos de Drive las revisa Claude cuando se lo pedís (mira la carpeta de Drive de cada propiedad).</p>
  </div>`;
  $('#falOp').addEventListener('change', (e) => { F.op = e.target.value; falTable(); });
  falTable();
}
function falTable() {
  const F = S.falF;
  const rows = falOffers().filter((o) => {
    if (F.miss && !falMiss(o)) return false;
    if (F.col && !falBad(falGet(o, F.col).st)) return false;
    if (F.op !== 'Todas' && o.op !== F.op) return false;
    return true;
  });
  const total = falOffers().length;
  const ic = { ok: '🟢', falta: '🔴', corta: '🟡', norev: '⚪' };
  $('#falT').innerHTML = `<p class="mu" style="margin:0 0 8px;font-size:13px;text-align:right">${rows.length} de ${total}</p>
  <div class="pubs-wrap g"><table class="pubs fal"><thead><tr><th scope="col">Propiedad</th>${FAL_C.map((c) => `<th scope="col">${c.n}</th>`).join('')}</tr></thead><tbody>
  ${rows.length ? rows.map((o) => {
    const href = '#ficha/' + encodeURIComponent(o.key);
    const hrefC = (c) => href + (c === 'desc' || c === 'cond' ? '/' + c : '');
    return `<tr><th scope="row"><a href="${href}" class="pn">${esc(o.name)}</a>
      <span class="pm"><span class="opk opk-${esc(o.op)}">${esc(o.op)}</span><span class="badge ${stCls(o.status)}">${esc(o.status)}</span></span></th>
      ${FAL_C.map((c) => {
        const r = falGet(o, c.k);
        const sub = r.url ? `<a class="fl" href="${esc(r.url)}" target="_blank" rel="noopener">Abrir carpeta</a>${r.s ? '<br>' + esc(r.s) : ''}` : esc(r.s);
        return `<td><a class="pc fc fc-${r.st}" href="${hrefC(c.k)}" aria-label="${esc(c.n)}: ${esc(r.t)}"><b>${ic[r.st]} ${esc(r.t)}</b></a>${sub ? `<small class="fcs">${sub}</small>` : ''}${c.k === 'desc' || c.k === 'cond' ? `<small class="fcs"><a class="fl" href="${hrefC(c.k)}">${r.st === 'ok' ? 'Ver en la ficha' : 'Completar en la ficha'}</a></small>` : ''}</td>`;
      }).join('')}</tr>`;
  }).join('') : `<tr><td colspan="5"><p class="empty">${F.miss || F.col ? '🟢 No falta nada con ese filtro.' : 'No hay propiedades con ese filtro.'}</p></td></tr>`}
  </tbody></table></div>`;
}

/* ---------- Controles de números (alquileres) ----------
   Revisa el texto de "Respuesta para clientes" contra el precio y las expensas de la ficha
   y contra sí mismo. No cambia nada: solo avisa para que alguien lo mire. */
const moneyIn = (s) => { const m = /\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?/.exec(s || ''); return m ? Number(m[1].replace(/\./g, '')) : null; };
const priceNum = (s) => { s = String(s || ''); const m = /^\s*\$?\s*(\d{1,3}(?:\.\d{3})+|\d+)\s*$/.exec(s); return /^\s*\$/.test(s) ? moneyIn(s) : m ? Number(m[1].replace(/\./g, '')) : null; };
const fmtARS = (n) => '$' + Math.round(n).toLocaleString('es-AR');
// Aviso al otro usuario: queda en Cambios y le llega una notificación al celular (si activó los avisos).
const otroNombre = () => (viewer() === 'papa' ? 'Uriel' : 'Bernardo');
const avisoKey = (o, w) => 'crm-aviso:' + o.key + ':' + w.map((x) => x.s).join('|');
const avisoReciente = (o, w) => { const t = Number(store.get(avisoKey(o, w)) || 0); return t && Date.now() - t < 6 * 3600 * 1000; };
async function avisarRevisar(o) {
  const w = numCheck(o); if (!w.length) return;
  await run(async () => {
    const { error } = await sb.from('crm_changes').insert({ property_id: o.pid, operation: o.op, bp_offer_id: o.d.bp_offer_id || '', categoria: 'Aviso', concepto: 'Revisar números',
      valor_anterior: '', valor_nuevo: w.map((x) => x.s).join(' · ').slice(0, 300), observaciones: w.map((x) => x.t).join(' '), created_by: S.user?.email || '' });
    if (error) throw error;
    store.set(avisoKey(o, w), String(Date.now()));
  }, `Aviso enviado a ${otroNombre()}`);
}
function numCheck(o) {
  if (o.op !== 'Alquiler' || !['Disponible', 'Reservada', 'A confirmar'].includes(o.status)) return [];
  const t = String(o.d.condiciones_requisitos || ''); if (!t.trim()) return [];
  const line = (re) => t.split('\n').find((l) => re.test(l)) || '';
  const A = moneyIn(line(/alquiler inicial|^💵\s*\*?alquiler/i)), M = moneyIn((/primer mes[^$\n(]*:\s*(\$.*)/i.exec(t) || [])[1]), lg = line(/gesti[oó]n/i), G = moneyIn(lg);
  const E = moneyIn(line(/expensas/i)), Ef = priceNum(o.d.expensas) ?? moneyIn(o.d.expensas), P = priceNum(o.price), R = P ?? A, out = [], al = line(/alquiler inicial|^💵\s*\*?alquiler/i), ml = line(/primer mes/i), el = line(/expensas/i);
  const ask = (k, l, x, y) => ({ k, line: l, n: [x, y], q: `En la respuesta de WhatsApp, ${{ alquiler: 'el alquiler', mes: 'el primer mes', gestion: 'la gestión', expensas: 'las expensas' }[k]} dice ${fmtARS(x)}, pero ${k === 'gestion' ? 'por cuenta' : 'según la ficha'} sería ${fmtARS(y)}. ¿Cuál va?` });
  if (P && A && A !== P) out.push({ t: `El alquiler del texto (${fmtARS(A)}) no es el precio de la ficha (${fmtARS(P)}).`, s: `Alquiler: texto ${fmtARS(A)}, ficha ${fmtARS(P)}`, ...ask('alquiler', al, A, P) });
  if (R && M && M !== R) out.push({ t: `El primer mes del texto (${fmtARS(M)}) no es igual al alquiler (${fmtARS(R)}).`, s: `Primer mes ${fmtARS(M)}, alquiler ${fmtARS(R)}`, ...ask('mes', ml, M, R) });
  if (R && G) {
    const pct = Number(String((/(\d+(?:[.,]\d+)?)\s*%/.exec(lg) || [])[1] || 5).replace(',', '.'));
    const meses = Number((/(\d+)\s*meses/i.exec(lg) || /(\d+)\s*meses/i.exec(line(/contrato/i)) || /(\d+)\s*mes/i.exec(o.d.contrato || '') || [])[1] || 24);
    const ex = R * meses * pct / 100;
    if (Math.abs(G - ex) > ex * 0.01) out.push({ t: `La gestión del texto (${fmtARS(G)}) no es el ${pct}% de ${meses} meses de alquiler (${fmtARS(ex)}).`, s: `Gestión ${fmtARS(G)}, el ${pct}% de ${meses} meses sería ${fmtARS(ex)}`, ...ask('gestion', lg, G, ex) });
  }
  if (E && Ef && E !== Ef) out.push({ t: `Las expensas del texto (${fmtARS(E)}) no son las de la ficha (${fmtARS(Ef)}).`, s: `Expensas: texto ${fmtARS(E)}, ficha ${fmtARS(Ef)}`, ...ask('expensas', el, E, Ef) });
  return out;
}

/* ---------- Ficha editable ---------- */
const STATUS_OPTS = (op) => op === 'Venta' ? ['Disponible', 'Reservada', 'Vendida', 'A confirmar', 'Suspendida'] : ['Disponible', 'Reservada', 'Alquilada', 'A confirmar', 'Suspendida'];
const TIPOS = ['Departamento', 'Dúplex', 'PH', 'Casa', 'Loft', 'Local comercial', 'Oficina', 'Galpón', 'Predio comercial', 'Predio industrial', 'Terreno'];
const MASC = ['Acepta', 'Acepta mascota chica', 'Consultar', 'No acepta'];
const SHOW = {
  antiguedad: (v) => /^\d+$/.test(v) ? v + (v === '1' ? ' año' : ' años') : v,
  dormitorios: (v) => v === '6+' ? '6 o más' : v,
  banos: (v) => v === '5+' ? '5 o más' : v,
  sup_cubierta: (v) => /^[\d.,]+$/.test(v) ? v + ' m²' : v,
  sup_terreno: (v) => /^[\d.,]+$/.test(v) ? v + ' m²' : v,
};
const fmtTile = (k, v) => v ? (SHOW[k] ? SHOW[k](v) : v) : '';
/* ---------- Info nueva: lo que Bernardo/Uriel pasan por texto o voz; Claude lo ordena después ---------- */
const infoOf = (o) => S.infoBy.get(o.pid + '|' + o.op) || [];
const infoPend = (o) => infoOf(o).filter((x) => x.estado === 'pendiente');
const short = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
async function infoPut(o, texto) {
  const quien = viewer(), email = S.user?.email || '';
  const { error } = await sb.from('crm_info_nueva').insert({ property_id: o.pid, operation: o.op, texto, autor: quien, created_by: email });
  if (error) throw error;
  // Si lo manda Bernardo, a Uriel le llega el aviso (el mismo mecanismo de siempre).
  if (quien === 'papa') await sb.from('crm_changes').insert({ property_id: o.pid, operation: o.op, bp_offer_id: o.d.bp_offer_id || '', categoria: 'Info nueva', concepto: 'Info nueva para ordenar', valor_anterior: '', valor_nuevo: short(texto, 80), observaciones: texto.slice(0, 1500), created_by: email });
}
async function sendInfo(o) {
  const ta = $('#infoTxt'), texto = (ta?.value || '').trim();
  if (!texto) { toast('Escribí o dictá la info primero.', true); return; }
  const btn = document.querySelector('[data-act=infoSend]'); if (btn) btn.disabled = true;
  const ok = await run(async () => { await infoPut(o, texto); S.infoSent = o.key; S.infoDraft[o.key] = ''; }, 'Recibido');
  if (!ok && btn) btn.disabled = false;
}
async function dropInfo(id) {
  await run(async () => { const { error } = await sb.from('crm_info_nueva').update({ estado: 'descartada', procesada_at: new Date().toISOString() }).eq('id', id); if (error) throw error; }, 'Quitado');
}
function infoBox(o) {
  const pend = infoPend(o), sent = S.infoSent === o.key;
  const last = infoOf(o).find((x) => x.estado === 'ordenada' && x.resultado && Date.now() - new Date(x.procesada_at || x.created_at) < 7 * 864e5);
  const list = pend.length ? `<div class="infolist"><p class="mu" style="margin:0;font-size:13px;font-weight:650">Pendiente de ordenar (${pend.length})</p>${pend.map((x) => `<div class="inforow"><p>${esc(short(x.texto, 160))}</p><span class="mu">${esc(who(x.autor).label)} · ${esc(fmtDay(x.created_at))} · <button class="link" data-act="infoDrop" data-id="${esc(x.id)}">Quitar</button></span></div>`).join('')}</div>` : '';
  const done = last ? `<p class="mu" style="margin:0;font-size:13px">✓ Último ordenado (${esc(fmtDay(last.procesada_at || last.created_at))}): ${esc(short(last.resultado, 200))}</p>` : '';
  if (sent) return `<div class="g infobox infook"><p style="margin:0;font-weight:700;font-size:16px">✓ Recibido</p><p class="mu" style="margin:0;font-size:14px">Ya lo anotamos. Lo ordenamos y te avisamos cuando esté listo.</p>${list}<button class="btn2" data-act="infoMore" style="height:44px;font-size:14px">Mandar otra info</button></div>`;
  return `<div class="g infobox"><p class="lbl">✏️ Info nueva</p>
    <textarea class="f" id="infoTxt" data-k="${esc(o.key)}" rows="3" aria-label="Info nueva" placeholder="Tirá acá lo que te pasaron: cambios, precio, expensas, requisitos… Podés escribir o dictar.">${esc(S.infoDraft[o.key] || '')}</textarea>
    <button class="btn" data-act="infoSend" style="height:48px">Enviar</button>${list}${done}</div>`;
}
/* ---------- Preguntas importantes (Claude le pregunta a Bernardo/Uriel solo lo que no se le puede decir mal a un cliente) ---------- */
/* ---------- Preguntas: se contestan con un toque (botones, números) desde Inicio, la Ficha o la pantalla Preguntas ----------
   Dos fuentes: las que deja Claude en crm_preguntas y las que arma la app sola con lo que le falta a cada ficha (GAPS).
   Las de la app no ocupan lugar en la base: recién al contestar se guarda el dato en la ficha y queda la respuesta anotada. */
const PQ_NUM = (t) => /monto|importe|cu[aá]nto/i.test(t) && !/^no s[eé]/i.test(t);
const PQ_TXT = (t) => /info nueva|^otr[ao]\b/i.test(t);
const pqLabel = (t) => String(t).replace(/\s*\(.*\)\s*$/, '').replace(/;.*info nueva.*$/i, '').trim();
const pqText = (t) => String(t || '').replace(/\s*Si paga, pas[aá] el monto en la caja "Info nueva" de la ficha\./i, '');
const pqWho = (p) => p === 'uriel' ? 'Uriel' : 'Bernardo';
const pqKey = (q) => q.property_id + '|' + q.operation;
const pqName = (q) => (S.byKey.get(pqKey(q)) || {}).name || 'Propiedad';
const pqAgo = (t) => { const d = Math.floor((Date.now() - new Date(t)) / 864e5); return d < 1 ? 'hoy' : d === 1 ? 'ayer' : 'hace ' + d + ' días'; };
const pqMiles = (n) => Number(n).toLocaleString('es-AR');
const PQ_P = { 1: { n: 'Urgente', c: 'p1', s: 'Lo básico: sin esto no hay publicación ni respuesta de WhatsApp.' }, 2: { n: 'Importante', c: 'p2', s: 'Completa la descripción, la respuesta de WhatsApp y la web.' }, 3: { n: 'Suma', c: 'p3', s: 'Hace la publicación más clara y más linda.' } };
const VIV = ['Departamento', 'Dúplex', 'PH', 'Casa', 'Loft'], gVacio = (v) => { const t = String(v ?? '').trim(); return !t || /^consultar/i.test(t); };
const isViv = (o) => VIV.includes(o.d.tipo), isRent = (o) => o.op === 'Alquiler', isLote = (o) => o.d.tipo === 'Terreno', sinReq = (o) => !String(o.d.requisitos || '').trim();
const ops = (...l) => l.map((t) => ({ t, v: t }));
const pqMes = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return cap(d.toLocaleDateString('es-AR', { month: 'long' })) + ' ' + d.getFullYear(); };
// "20/12 aprox." ya pasó: hay que volver a preguntar.
function fechaVieja(t) { const m = String(t || '').match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/); if (!m) return false;
  const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : new Date().getFullYear(), d = new Date(y, +m[2] - 1, +m[1], 23, 59); const a = (Date.now() - d) / 864e5; return a > 0 && a < 180; }
// Si el dato ya está escrito en el título, la descripción o la respuesta, no se pregunta.
const dice = (o, re) => re.test([o.name, o.desc, o.d.condiciones_requisitos].join(' \n '));
const isNave = (o) => /^(Galpón|Predio)/.test(o.d.tipo || ''), isLocal = (o) => /^(Local|Oficina)/.test(o.d.tipo || ''), enEdif = (o) => ['Departamento', 'Dúplex', 'Loft'].includes(o.d.tipo), isTemp = (o) => o.op === 'Temporal';
const lista = (v) => { const a = String(v).split(/,\s*/).filter(Boolean).map((x, i) => i ? wrLow(x) : x); return a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : a[0] || ''; };
const miles = (v) => String(v).replace(/\s*m²?$/, '').replace(/^\d{4,}$/, (x) => x.replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
const plural = (v, a, b) => /^\d+$/.test(v) ? v + ' ' + (v === '1' ? a : b) : v;
/* Todo lo que tiene que decir una descripción comercial y una respuesta de WhatsApp completas, según el tipo de propiedad.
   k: dato · n: cómo se nombra · pr: prioridad · app: a qué propiedades les corresponde · q: pregunta · lt: título cuando van juntas
   op: opciones de un toque (v = lo que se guarda; num = pide número; txt = escribir; no = no tiene) · multi: se eligen varias
   f: campo de la ficha · w: 'o' si es dato de la oferta (web) · fis: mismo dato para venta y alquiler
   re: cómo se reconoce en un texto (no: renglones que no cuentan) · wa / ds: va sí o sí en la respuesta de WhatsApp / en la descripción · po: solo lo piden los portales
   fr: el renglón que se escribe en los textos · sec: sección de la descripción (car, ame, cond) · miss: le falta */
const GAPS = [
  { k: 'precio', n: 'precio', pr: 1, f: 'price_label', w: 'o', app: () => true, miss: (o) => gVacio(o.price), lt: '¿Qué precio tienen?', q: (o) => o.op === 'Venta' ? '¿Cuál es el precio de venta?' : o.op === 'Temporal' ? '¿Cuánto sale por noche?' : '¿Cuánto es el alquiler por mes?',
    op: (o) => { const fin = o.op === 'Temporal' ? ' por noche' : '', P = { t: 'En pesos', num: '$', fmt: (n) => '$' + pqMiles(n) + fin }, U = { t: 'En dólares', num: 'USD', fmt: (n) => 'USD ' + pqMiles(n) + fin }; return [...(o.op === 'Venta' ? [U, P] : [P, U]), { t: 'No se publica: consultar' }]; } },
  { k: 'dorm', n: 'dormitorios', pr: 1, f: 'dormitorios', fis: true, app: isViv, re: /dormitorio|monoambiente/i, wa: true, ds: true, fr: (v) => plural(v, 'dormitorio', 'dormitorios'), miss: (o) => gVacio(o.d.dormitorios), lt: '¿Cuántos dormitorios?', q: () => '¿Cuántos dormitorios tiene?', op: () => [{ t: 'Monoambiente', v: 'Monoambiente' }, ...ops('1', '2', '3', '4')] },
  { k: 'banos', n: 'baños', pr: 1, f: 'banos', fis: true, app: isViv, re: /ba[ñn]o|toilette/i, no: /terraza común/i, wa: true, ds: true, fr: (v) => plural(v, 'baño', 'baños'), miss: (o) => gVacio(o.d.banos), lt: '¿Cuántos baños?', q: () => '¿Cuántos baños tiene?', op: () => ops('1', '2', '3', '4') },
  { k: 'm2', n: 'm² cubiertos', pr: 1, f: 'sup_cubierta', fis: true, app: (o) => !isLote(o), re: /(?<!(?:terreno|terraza|parque|lote)[^,;\n²]{0,25})\d\s*m²/i, wa: true, ds: true, fr: (v) => miles(v) + ' m² cubiertos', miss: (o) => gVacio(o.d.sup_cubierta) && !(/^Predio/.test(o.d.tipo || '') && dice(o, /\d\s*m²/)), lt: '¿Cuántos m² cubiertos tienen?', q: () => '¿Cuántos m² cubiertos tiene?', op: () => [{ t: 'Poner los m²', num: 'm²', fmt: String }] },
  { k: 'terreno', n: 'terreno', pr: (o) => isLote(o) ? 1 : 2, f: 'sup_terreno', fis: true, app: (o) => isLote(o) || /^Predio/.test(o.d.tipo || '') || (o.d.tipo === 'Casa' && !isRent(o)), re: /(terreno|lote|parque|superficie)[^\n]*\d\s*m²/i, wa: true, ds: true, fr: (v) => 'Terreno de ' + miles(v) + ' m²', miss: (o) => gVacio(o.d.sup_terreno) && !sabe(o, 'terreno'), lt: '¿Cuántos m² de terreno?', q: () => '¿Cuántos m² tiene el terreno?', op: () => [{ t: 'Poner los m²', num: 'm²', fmt: String }] },
  { k: 'cap', n: 'para cuántas personas', pr: 1, app: isTemp, re: /personas|hu[eé]spedes/i, no: /cu[aá]ntas personas/i, wa: true, ds: true, fr: (v) => 'Hasta ' + v + ' personas', lt: '¿Para cuántas personas?', q: () => '¿Para cuántas personas es?', op: () => ops('2', '3', '4', '5', '6', '8') },
  { k: 'expensas', n: 'expensas', pr: 1, f: 'expensas', app: (o) => o.op !== 'Temporal', miss: (o) => gVacio(o.d.expensas), lt: '¿Pagan expensas?', q: () => '¿Paga expensas?',
    op: () => [{ t: 'No paga expensas', v: 'No paga' }, { t: 'Sí paga', num: '$', fmt: (n) => '$' + pqMiles(n) }] },
  { k: 'requisitos', n: 'requisitos', pr: 1, f: 'requisitos', app: isRent, miss: (o) => sinReq(o) && !/garant/i.test(wrText(o)), lt: '¿Qué requisitos se piden?', q: () => '¿Qué requisitos se le piden al inquilino?',
    op: () => [{ t: '2 garantes con recibo', v: 'Inquilino + 2 garantes con recibo de sueldo' }, { t: '2 garantes, recibo o propiedad', v: 'Inquilino + 2 garantes con recibo de sueldo o propiedad' }, { t: 'Otros requisitos', txt: true, save: true }] },
  { k: 'fecha', n: 'desde cuándo se puede entrar', pr: 1, f: 'disponible_desde', app: isRent, miss: (o) => o.status !== 'Reservada' && (gVacio(o.d.disponible_desde) || fechaVieja(o.d.disponible_desde)), lt: '¿Desde cuándo se puede entrar?',
    q: (o) => fechaVieja(o.d.disponible_desde) ? `La ficha dice "${o.d.disponible_desde}" y esa fecha ya pasó. ¿Desde cuándo se puede entrar?` : '¿Desde cuándo se puede entrar?', op: () => [{ t: 'Ya, de inmediato', v: 'Inmediato' }, ...ops(pqMes(1), pqMes(2)), { t: 'Otra fecha', txt: true, save: true }] },
  { k: 'amb', n: 'living y cocina', pr: 1, fis: true, multi: true, app: isViv, re: /living|comedor|cocina|estar\b/i, wa: true, ds: true, fr: lista, lt: '¿Cómo son el living y la cocina?', q: () => '¿Cómo son el living y la cocina?', op: () => [...ops('Living-comedor', 'Living y comedor separados', 'Cocina integrada', 'Cocina separada', 'Cocina equipada', 'Lavadero')] },
  { k: 'ext', n: 'balcón, patio o terraza', pr: 1, fis: true, multi: true, app: isViv, re: /balc[oó]n|terraza|patio|jard[ií]n|galer[ií]a|parque|deck/i, no: /com[uú]n|sol[aá]rium|parque industrial|usd|\$/i, wa: true, ds: true, fr: lista, lt: '¿Tienen balcón, patio o terraza?', q: () => '¿Tiene balcón, patio o terraza propia?', op: () => [...ops('Balcón', 'Terraza propia', 'Patio', 'Jardín', 'Asador', 'Pileta propia'), { t: 'No tiene', no: true }] },
  { k: 'cochera', n: 'cochera', pr: 1, f: 'cochera', fis: true, app: isViv, re: /cochera|garage|garaje|estacionamiento/i, ds: true, fr: (v) => /^sin/i.test(v) || v.length > 60 ? '' : /^s[ií]$/i.test(v) ? 'Cochera' : /cochera|estacion/i.test(v) ? v : 'Cochera: ' + wrLow(v), miss: (o) => gVacio(o.d.cochera) && !dice(o, /cochera|garage|garaje|estacionamiento/i), lt: '¿Tienen cochera?', q: () => '¿Tiene cochera?', op: () => [{ t: 'No tiene', v: 'Sin cochera' }, ...ops('1 cubierta', '1 descubierta', '2 cubiertas'), { t: 'Otra opción', txt: true, save: true }] },
  { k: 'loc', n: 'qué tiene el local', pr: 1, fis: true, multi: true, app: isLocal, re: /vidriera|entrepiso|ba[ñn]o|toilette|dep[oó]sito\b/i, no: /dep[oó]sito (de|equiv)|sin dep/i, wa: true, ds: true, fr: lista, lt: '¿Qué tienen los locales?', q: () => '¿Qué tiene el local?', op: () => ops('Vidriera a la calle', 'Baño', 'Entrepiso', 'Depósito', 'Cocina', 'Aire acondicionado') },
  { k: 'nave', n: 'qué tiene la nave', pr: 1, fis: true, multi: true, app: isNave, re: /oficina|vestuario|port[oó]n|play[oó]n|garita/i, wa: true, ds: true, fr: lista, lt: '¿Qué tienen las naves?', q: () => '¿Qué tiene?', op: () => ops('Oficinas', 'Baños y vestuarios', 'Portón para camiones', 'Playón', 'Seguridad 24 h', 'Piso de hormigón') },
  { k: 'lserv', n: 'servicios del lote', pr: 1, fis: true, multi: true, app: isLote, re: /servicios|cloaca|agua corriente|asfalt/i, wa: true, ds: true, fr: (v) => 'Servicios: ' + wrLow(lista(v)), lt: '¿Qué servicios tienen?', q: () => '¿Qué servicios tiene el lote?', op: () => ops('Luz', 'Agua', 'Gas natural', 'Cloacas', 'Calle asfaltada') },
  { k: 'equip', n: 'equipamiento', pr: 2, fis: true, multi: true, app: (o) => isViv(o) && !isTemp(o), re: /placar|aire acond|\baires?\b|split|calefac|radiador|caldera|amoblad|mobiliario|radiante|salamandra/i, ds: true, fr: lista, lt: '¿Qué tienen adentro?', q: () => '¿Qué tiene adentro?', op: () => [...ops('Placares', 'Aire acondicionado', 'Calefacción por radiadores', 'Calefactor', 'Muebles de cocina', 'Amoblado'), { t: 'Nada de eso', no: true }] },
  { k: 'edif', n: 'el edificio o complejo', pr: 2, fis: true, edi: true, multi: true, app: enEdif, re: /ascensor|seguridad|guardia|\bSUM\b|pileta|piscina|c[aá]maras|terraza (com[uú]n|de uso)|port[oó]n autom/i, ds: true, sec: 'ame', fr: (v, o) => v[0] === '=' ? v.slice(1) : (o.d.tipo === 'Dúplex' ? 'Complejo con ' : 'Edificio con ') + wrLow(lista(v)), lt: '¿Qué tiene el edificio?', q: () => '¿Qué tiene el edificio o complejo?', op: () => [...ops('Ascensor', 'Seguridad 24 h', 'Cámaras', 'Pileta', 'SUM', 'Terraza común'), { t: 'Nada de eso', no: true }] },
  { k: 'incl', n: 'qué incluye', pr: 2, multi: true, app: isTemp, re: /wi-?fi|internet|starlink|\btv\b|ropa de cama|vajilla/i, wa: true, ds: true, fr: lista, lt: '¿Qué incluyen?', q: () => '¿Qué incluye la estadía?', op: () => ops('WiFi', 'TV', 'Ropa de cama y toallas', 'Vajilla completa', 'Aire acondicionado') },
  { k: 'gas', n: 'qué gas tiene', pr: 2, f: 'gas', fis: true, miss: (o) => gVacio(o.d.gas), app: (o) => isViv(o) && !isTemp(o), re: /\bgas\b|ecogas|(todo|totalmente) el[eé]ctric/i, wa: true, ds: true, fr: (v) => v, lt: '¿Qué gas tienen?', q: () => '¿Qué gas tiene?', op: () => [...ops('Gas natural', 'Gas envasado'), { t: 'Todo eléctrico', v: 'Todo eléctrico (sin gas)' }] },
  { k: 'serv', n: 'qué paga aparte el inquilino', pr: 2, multi: true, app: (o) => isRent(o) && !isNave(o), re: /servicios|epec|ecogas/i, no: /servicios subterr/i, wa: true, soloWa: true, fr: (v) => wrLow(lista(v)), lt: '¿Qué paga aparte el inquilino?', q: () => 'Además del alquiler y las expensas, ¿qué paga el inquilino?', op: () => ops('Luz', 'Gas', 'Agua', 'Rentas', 'Municipal') },
  { k: 'mascotas', n: 'mascotas', pr: 2, f: 'mascotas', app: (o) => o.op !== 'Venta' && isViv(o), miss: (o) => gVacio(o.d.mascotas), lt: '¿Aceptan mascotas?', q: () => '¿Acepta mascotas?', op: () => [{ t: 'Sí', v: 'Acepta' }, { t: 'Solo chica', v: 'Acepta mascota chica' }, { t: 'No', v: 'No acepta' }, { t: 'Se consulta en cada caso', v: 'Consultar' }] },
  { k: 'contrato', n: 'contrato', pr: 2, f: 'contrato', app: isRent, miss: (o) => gVacio(o.d.contrato) && !/contrato de \d/i.test(wrText(o)), lt: '¿De cuánto es el contrato?', q: () => '¿De cuántos meses es el contrato?', op: () => [...ops('24 meses', '36 meses'), { t: 'Otro plazo', txt: true, save: true }] },
  { k: 'ajuste', n: 'cada cuánto se ajusta', pr: 2, f: 'ajuste', app: isRent, miss: (o) => gVacio(o.d.ajuste) && !/ajuste[^\n]*(ipc|icl)/i.test(wrText(o)), lt: '¿Cómo se ajusta el alquiler?', q: () => '¿Cada cuánto y con qué índice se ajusta?', op: () => [...ops('Trimestral IPC', 'Trimestral ICL'), { t: 'Otro ajuste', txt: true, save: true }] },
  { k: 'ingreso', n: 'gastos de ingreso', pr: 2, f: 'gastos_ingreso', app: isRent, miss: (o) => gVacio(o.d.gastos_ingreso) && !/gesti[oó]n[^\n]*\d/i.test(wrText(o)), lt: '¿Qué se paga para ingresar?', q: () => '¿Qué tiene que pagar el inquilino para ingresar?',
    op: () => [{ t: 'Primer mes + escribanía + gestión 5%', v: 'Primer mes de alquiler, escribanía y gestión de ingreso (5% del contrato)' }, { t: 'Otra cosa', txt: true, save: true }] },
  { k: 'escritura', n: 'escritura', pr: 2, f: 'escritura', app: (o) => o.op === 'Venta', miss: (o) => gVacio(o.d.escritura), re: /escritura|boleto/i, ds: true, sec: 'cond', fr: (v) => /^cesi[oó]n de boleto$/i.test(v) ? 'Se vende por cesión de boleto (todavía no tiene escritura)' : v, lt: '¿Tienen escritura?', q: () => '¿Tiene escritura?',
    op: () => [...ops('Tiene escritura', 'Cesión de boleto'), { t: 'Otro caso', txt: true, save: true }] },
  { k: 'pago', n: 'forma de pago', pr: 2, f: 'forma_pago', multi: true, app: (o) => o.op === 'Venta', miss: (o) => gVacio(o.d.forma_pago), re: /contado|permuta|financia|cuotas|propuestas|forma de pago/i, wa: true, ds: true, sec: 'cond', fr: (v) => 'Forma de pago: ' + wrLow(lista(v)), lt: '¿Cómo se puede pagar?', q: () => '¿Cómo se puede pagar?', op: () => [...ops('Contado', 'Permuta', 'Financiación', 'Se escuchan propuestas')] },
  { k: 'estadia', n: 'estadía mínima', pr: 2, app: isTemp, miss: (o) => wrMiss(o, 'estadia'), lt: '¿Cuál es la estadía mínima?', q: () => '¿Cuántas noches como mínimo?', op: () => [...ops('2 noches', '3 noches', '7 noches'), { t: 'Otra', txt: true }] },
  { k: 'rubro', n: 'para qué rubros sirve', pr: 2, app: isLocal, re: /rubro|\bapto\b|gastron/i, wa: true, ds: true, fr: (v) => v, lt: '¿Para qué rubros sirven?', q: () => '¿Para qué rubros sirve?', op: () => [...ops('Apto para cualquier rubro', 'Apto para todo menos gastronomía', 'Apto para oficina o consultorio'), { t: 'Otro', txt: true }] },
  { k: 'altura', n: 'altura', pr: 2, fis: true, app: isNave, re: /altura|m de alto/i, ds: true, fr: (v) => 'Altura libre: ' + v, lt: '¿Qué altura tienen?', q: () => '¿Qué altura libre tiene?', op: () => [...ops('6 m', '7 m', '8 m', '10 m'), { t: 'Otra', txt: true }] },
  { k: 'fuerza', n: 'qué luz tiene', pr: 2, fis: true, app: isNave, re: /trif[aá]sic|monof[aá]sic|\bkva\b|\bkw\b/i, ds: true, fr: (v) => v, lt: '¿Qué luz tienen?', q: () => '¿Tiene luz trifásica?', op: () => [{ t: 'Sí, trifásica', v: 'Luz trifásica' }, { t: 'No, común', v: 'Luz monofásica' }, { t: 'Hay que pedirla', v: 'Luz trifásica a gestionar' }] },
  { k: 'lmed', n: 'frente y fondo', pr: 2, app: isLote, re: /\d\s*(?:m\s*)?[x×]\s*\d|metros de frente/i, ds: true, fr: () => '', lt: '¿Cuánto miden de frente y fondo?', q: () => '¿Cuánto mide de frente y de fondo?', op: () => [{ t: 'Poner las medidas', txt: true }] },
  { k: 'antig', n: 'antigüedad', pr: 1, f: 'antiguedad', fis: true, app: (o) => !isLote(o), re: /antig[uü]edad|a estrenar|\baños\b/i, no: /contrato|garant/i, ds: true, fr: (v) => /^\d+$/.test(v) ? 'Antigüedad: ' + plural(v, 'año', 'años') : v, miss: (o) => gVacio(o.d.antiguedad) && !sabe(o, 'antig') && !/a estrenar/i.test(o.name), lt: '¿Qué antigüedad tienen?', q: () => '¿Cuántos años tiene?', op: () => [{ t: 'A estrenar', v: 'A estrenar' }, { t: 'Poner los años', num: 'años', fmt: String }] },
  { k: 'orient', n: 'frente o contrafrente', pr: 2, f: 'orientacion', fis: true, app: (o) => o.d.tipo === 'Departamento', miss: (o) => gVacio(o.d.orientacion), re: /al frente|contrafrente|lateral|intern[oa]s?\b|vistas?\b/i, ds: true, fr: (v) => ({ Frente: 'Ubicado al frente', Contrafrente: 'Ubicado al contrafrente', Lateral: 'Ubicado al lateral', Interno: 'Departamento interno' })[v] || v, lt: '¿Frente o contrafrente?', q: () => '¿Da al frente o al contrafrente?', op: () => [{ t: 'Al frente', v: 'Frente' }, ...ops('Contrafrente', 'Lateral', 'Interno')] },
  { k: 'estado', n: 'en qué estado está', pr: 2, f: 'estado_inmueble', fis: true, miss: (o) => gVacio(o.d.estado_inmueble), app: (o) => (isViv(o) && !isTemp(o)) || isLocal(o), re: /a estrenar|reciclad|refaccion|\bestado\b|poco uso|nunca habitad|categor[ií]a|modern|calidad/i, no: /estado jur/i, ds: true, fr: (v) => v, lt: '¿En qué estado están?', q: () => '¿En qué estado está?', op: () => ops('A estrenar', 'Reciclado a nuevo', 'Excelente estado', 'Muy buen estado', 'Para refaccionar') },
  // Solo para los portales (po): se guardan en la ficha y no van en ningún texto.
  { k: 'ambn', n: 'ambientes', pr: 2, f: 'ambientes', fis: true, po: true, app: (o) => isViv(o) && !isTemp(o) && !/^monoamb/i.test(o.d.dormitorios || ''), miss: (o) => gVacio(o.d.ambientes), lt: '¿Cuántos ambientes?', q: () => '¿Cuántos ambientes tiene, contando el living?', op: () => ops('2', '3', '4', '5', '6') },
  { k: 'total', n: 'm² totales', pr: 2, f: 'sup_total', fis: true, po: true, app: (o) => !isTemp(o) && !isLote(o) && o.d.tipo !== 'Casa' && !/^Predio/.test(o.d.tipo || ''), miss: (o) => gVacio(o.d.sup_total), lt: '¿Cuántos m² totales?', q: () => '¿Cuántos m² totales tiene, con balcón y patio?', op: () => [{ t: 'Poner los m²', num: 'm²', fmt: String }] },
  { k: 'piso', n: 'en qué piso está', pr: 2, f: 'piso', fis: true, po: true, app: (o) => o.d.tipo === 'Departamento' && !isTemp(o), miss: (o) => gVacio(o.d.piso), lt: '¿En qué piso están?', q: () => '¿En qué piso está?', op: () => [...ops('Planta baja', '1.º', '2.º', '3.º', '4.º'), { t: 'Otro piso', txt: true, save: true }] },
  { k: 'cred', n: 'si es apta para crédito', pr: 2, f: 'apto_credito', fis: true, po: true, app: (o) => o.op === 'Venta' && (isViv(o) || isLocal(o)), miss: (o) => gVacio(o.d.apto_credito), lt: '¿Son aptas para crédito?', q: () => '¿Se puede comprar con crédito hipotecario?', op: () => [...ops('Sí', 'No'), { t: 'Hay que consultarlo', v: 'Consultar' }] },
  { k: 'dest', n: 'lo mejor que tiene', pr: 3, fis: true, multi: true, app: (o) => isViv(o) || isLocal(o), re: /lumino|vista|tranquil|silencios|amplio|amplia|pr[oó]xim|cerca|a metros|pleno centro/i, ds: true, fr: lista, lt: '¿Qué es lo mejor que tienen?', q: () => '¿Qué es lo mejor que tiene?', op: () => [...ops('Muy luminoso', 'Linda vista', 'Tranquilo', 'Ambientes amplios', 'Cerca de comercios y transporte'), { t: 'Contarlo', txt: true }] },
];
/* ---------- Textos: qué dice y qué le falta a cada uno ----------
   Un dato se pregunta solo si no está en ningún lado. Si está en la ficha o en un texto pero falta en el otro, se pasa solo (txSync). */
const wrap = (x) => typeof x === 'function' ? x : () => !!x;
const CONS = /consultar|a confirmar/i, PROX = /\s*(?:informaci[oó]n adicional|m[aá]s informaci[oó]n) pr[oó]ximamente\.?/ig, sinPar = (l) => l.replace(/\([^)]*\)/g, '');
const txLines = (g, t) => String(t || '').replace(PROX, '').split('\n').filter((l) => g.re.test(l) && !(g.no && g.no.test(l)) && !CONS.test(sinPar(l)));
const txIn = (g, t) => !g.re || txLines(g, t).length > 0;
const sibsOf = (o) => pubOffers().filter((x) => x.pid === o.pid && x.key !== o.key);
const sabe = (o, k) => { const g = GAPS.find((x) => x.k === k); return [o, ...(g.fis ? sibsOf(o) : [])].some((x) => txIn(g, wrText(x)) || txIn(g, x.desc)); };
for (const g of GAPS) if (!g.miss) g.miss = (o) => !sabe(o, g.k);
const gUse = (g) => { if (g.po) return 'Va a los datos para los portales'; const a = [g.wa || !g.ds ? 'WhatsApp' : '', ...(g.ds || g.w === 'o' ? ['descripción', 'web'] : [])].filter(Boolean); return 'Va a ' + (a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : a[0]); };
// Ya contestada con algo que cierra el tema ("No tiene", o ya aplicada por Claude): no se vuelve a pedir en los textos.
const gRow = (o, g) => (S.pregBy.get(o.key) || []).find((r) => r.estado !== 'pendiente' && r.pregunta === g.q(o) && r.respuesta !== 'No sé');
const gCerrado = (o, g) => { const r = gRow(o, g); return !!r && (r.estado === 'aplicada' || /^(no tiene|nada de eso|sin cochera)/i.test(r.respuesta || '')) || (g.k === 'pago' && wrDejado(o, wrLineaQ('forma de pago'))); };
const dsFalta = (o) => GAPS.filter((g) => g.ds && g.pr !== 3 && g.app(o) && !txIn(g, o.desc) && !gCerrado(o, g) && !(g.f && !gVacio(o.d[g.f]) && !g.fr(String(o.d[g.f]), o)));
// El valor de un dato que ya se sabe: el campo de la ficha o el renglón del otro texto (o de la otra operación de la misma propiedad).
function txVal(o, g) {
  if (g.f) { const v = g.w === 'o' ? o.price : o.d[g.f]; if (!gVacio(v)) return g.fr ? g.fr(String(v).trim(), o) : ''; }
  for (const x of [o, ...(g.fis ? sibsOf(o) : [])]) for (const t of [x.desc, wrText(x)]) {
    const l = txLines(g, t).filter((y) => /^\s*[•.]/.test(y)).map((y) => qrLead(y).replace(/\s+/g, ' ').replace(/\.$/, '')).find((y) => y.length <= 90 && !/\$|usd/i.test(y)); if (l) return l; }
  return '';
}
// Otro departamento del mismo edificio que ya lo tiene escrito: se ofrece copiarlo con un toque.
const edificio = (o) => normTxt(String(o.loc || '').split('·')[0]).replace(/\W+/g, ' ').trim();
function txVecino(o, g) {
  const e = edificio(o); if (e.length < 6) return null;
  for (const x of pubOffers()) if (x.pid !== o.pid && edificio(x) === e) {
    const l = txLines(g, x.desc).filter((y) => /^\s*•/.test(y) && !/piso/i.test(y)).map((y) => qrLead(y).replace(/\.$/, '')).filter((y) => y.length <= 60).sort((a, b) => b.length - a.length)[0]; if (l) return l; }
  return null;
}
// El título de esa sección dice qué es el lugar, no qué tiene ("Amenities y seguridad" queda mal en un edificio que solo tiene ascensor).
function dsLugar(o) {
  const t = normTxt([o.name, o.loc, String(o.desc || '').split('CARACTER')[0]].join(' ')), T = o.d.tipo || '';
  if (/galpon|predio|nave/i.test(normTxt(T))) return /parque industrial|\bpolo\b/.test(t) ? 'EL PARQUE INDUSTRIAL' : 'EL PREDIO';
  if (/terreno|lote/i.test(T)) return 'EL BARRIO';
  if (/\bcountry\b/.test(t)) return 'EL COUNTRY';
  if (/\bhousing\b/.test(t)) return 'EL HOUSING';
  if (/predio (cerrado|privado)/.test(t)) return 'EL PREDIO';
  if (/\bcomplejo\b/.test(t) || T === 'Dúplex') return 'EL COMPLEJO';
  return T === 'Casa' ? 'EL ENTORNO' : 'EL EDIFICIO';
}
const DS_SEC = { car: [/^CARACTER/, () => 'CARACTERÍSTICAS DE LA PROPIEDAD'], ame: [/^(AMENIT|INFRAESTRUCTURA|EL (COMPLEJO|EDIFICIO|HOUSING|COUNTRY|PREDIO|PARQUE|BARRIO|ENTORNO)\b)/, dsLugar], cond: [/^(CONDICIONES|PRECIO Y COND)/, (o) => 'CONDICIONES DE ' + (o.op === 'Venta' ? 'VENTA' : 'ALQUILER')] };
const dsHead = (l) => { const b = qrLead(String(l).trim()); return b.length >= 4 && /^[A-ZÁÉÍÓÚÑ0-9 ,.\-–/|()º]+$/.test(b) && /[A-ZÁÉÍÓÚÑ]{3}/.test(b) ? b : ''; };
// Agrega un renglón a la descripción, en su sección, sin tocar el resto. Si no hay descripción, arranca una con lo que dice la ficha.
function dsPatch(o, g, txt) {
  let t = String(o.desc || '').replace(PROX, '').trim(); if (!txt) return o.desc;
  if (!t) t = `${o.d.tipo || 'Propiedad'} en ${o.op === 'Venta' ? 'venta' : o.op === 'Temporal' ? 'alquiler temporario' : 'alquiler'}${gVacio(o.d.zona) ? '' : ' en ' + o.d.zona}.`;
  const L = t.split('\n'), con = { mascotas: /^\W*mascotas:\s*consultar/i, escritura: /^\W*escritura[^:]*:\s*consultar/i, pago: /^\W*forma de pago:\s*consultar/i, antig: /^\W*antig[uü]edad[^:]*:\s*(consultar|a confirmar)/i }[g.k];
  if (con) { const j = L.findIndex((x) => con.test(x)); if (j >= 0) { const pl = /planos/i.test(L[j]); L.splice(j, 1, '• ' + txt + '.', ...(pl ? ['• Planos: consultar.'] : [])); return L.join('\n'); } } if (g.k === 'mascotas') return o.desc;
  const [re, head] = DS_SEC[g.sec || 'car']; let j = L.findIndex((x) => re.test(dsHead(x)));
  if (j < 0) { // la sección no está: se crea en su lugar
    const n = L.findIndex((x) => dsHead(x)), k = g.sec === 'cond' ? -1 : g.sec === 'ame' ? L.findIndex((x, i) => i > n && /^(CONDICIONES|GASTOS|PRECIO|SERVICIOS)/.test(dsHead(x))) : n;
    const b = [head(o), '• ' + txt + '.'], p = L.findIndex((x) => !x.trim()); if (n < 0 && !g.sec && p > 0) { L.splice(p, 0, '', ...b); return L.join('\n'); } if (k < 0) return t + '\n\n' + b.join('\n'); L.splice(k, 0, ...b, ''); return L.join('\n');
  }
  let e = L.findIndex((x, i) => i > j && dsHead(x)); if (e < 0) e = L.length; while (e > j + 1 && !L[e - 1].trim()) e--;
  const blt = L.slice(j + 1, e).filter((x) => /^\s*•/.test(x)), fin = !blt.length || /\.\s*$/.test(blt[blt.length - 1]) ? '.' : '';
  const f = L.findIndex((x, i) => i > j && i < e && /^\s*•/.test(x)), a = g.k === 'dorm' ? f : g.k === 'banos' ? L.findIndex((x, i) => i > j && i < e && /dormitorio/i.test(x)) + 1 : 0;
  L.splice(a > 0 ? a : e, 0, '• ' + txt + fin); return L.join('\n');
}
/* Pone al día los dos textos con lo que ya se sabe. k/v: lo que se acaba de contestar (va aunque no sea obligatorio).
   Solo agrega lo que falta o completa un "consultar": nunca pisa lo escrito a mano. Devuelve { wa, ds } solo con lo que cambió. */
function txSync(o0, pat = {}, k, v) {
  const o = { ...o0, d: { ...o0.d, ...pat }, price: pat.price_label || o0.price }; o.p = o0.p;
  const wa0 = wrText(o), ds0 = String(o.desc || '').trim();
  for (const g of GAPS) {
    if (!g.app(o)) continue; const mio = g.k === k, raw = g.w === 'o' ? o.price : g.f ? o.d[g.f] : '', fr = mio && v && g.fr ? g.fr(v, o) : g.re || g.k === 'mascotas' ? (g.k === 'mascotas' ? (gVacio(raw) ? '' : 'Mascotas: ' + wrLow(raw)) : txVal(o, g)) : '';
    if ((g.ds || g.k === 'mascotas') && fr && (g.k === 'mascotas' || !txIn(g, o.desc))) o.desc = dsPatch(o, g, fr);
    if (wrText(o).length < 40) continue;
    const t = g.re && g.k !== 'escritura' ? ((g.wa || mio) && fr && !txIn(g, wrText(o)) ? wrPatch(o, g.k, mio && v ? v : g.f ? String(raw) : '', fr) : null) : mio && v ? wrPatch(o, g.k, v) : g.f && !gVacio(raw) && !(g.k === 'fecha' && /^📅|disponible/im.test(wrText(o))) ? wrPatch(o, g.k, String(raw)) : null;
    if (t) o.d.condiciones_requisitos = t;
  }
  // Sin respuesta de WhatsApp todavía: se arma sola cuando ya hay precio y lo básico de la propiedad.
  if (wrText(o).length < 40 && (/\d/.test(o.price || '') || wrDejado(o, wrGapF('precio').q(o))) && GAPS.filter((g) => g.re && g.wa && g.app(o) && (txIn(g, o.desc) || (g.f && !gVacio(o.d[g.f])))).length >= 2) o.d.condiciones_requisitos = qrText(o);
  const out = {}; if (wrText(o) !== wa0) out.wa = wrText(o); if (String(o.desc || '').trim() !== ds0) out.ds = o.desc; return out;
}
// De qué habla una pregunta de Claude: sirve para la prioridad y para no preguntar dos veces lo mismo.
const PQ_TEMAS = [['stock', /qu[eé] (departamentos|unidades) hay|sigue disponible/i, 1], ['precio', /precio|alquiler es|\bgesti[oó]n\b|importe/i, 1], ['requisitos', /requisit|garant/i, 1], ['fecha', /disponible desde|cu[aá]ndo se (puede|libera)/i, 1], ['expensas', /expensas/i, 1],
  ['mascotas', /mascota/i, 2], ['dorm', /ambientes|cu[aá]ntos dormitorios/i, 2], ['banos', /cu[aá]ntos baños/i, 2], ['cochera', /cochera/i, 2], ['antig', /antig[uü]edad/i, 2]];
function pqTemas(t) { const l = PQ_TEMAS.filter((x) => x[1].test(t)); return l[0] && l[0][0] === 'stock' ? [l[0]] : l; }
const pqPri = (o, p) => Math.min(3, p + (o.status === 'Reservada' ? 1 : 0));
const gapPregunta = (g, o) => g.q(o);
// Ya contestada: "No sé" vuelve a aparecer a la semana; el resto no se repite.
const pqYa = (rows, t, todo) => rows.some((r) => r.pregunta === t && r.estado !== 'pendiente' && (r.respuesta !== 'No sé' || !todo && Date.now() - new Date(r.respondida_at || r.created_at) < 7 * 864e5));
const enUno = (o, g) => !!g.re && g.pr !== 3 && (!g.f || gVacio(o.d[g.f])) && ((g.ds && !txIn(g, o.desc)) || (g.wa && wrText(o).length >= 40 && !txIn(g, wrText(o)))) && !txVal(o, g);
// todo: adentro de una propiedad se muestra todo lo que falta, también lo que quedó en "No sé" y lo que ya se pregunta en su otra operación.
function gapsOf(o, todo) {
  const rows = S.pregBy.get(o.key) || [], abiertas = rows.filter((r) => r.estado === 'pendiente' || (r.estado === 'respondida' && r.respuesta !== 'No sé'));
  const temas = new Set(abiertas.filter((r) => r.created_by !== 'app' ).flatMap((r) => pqTemas(r.pregunta).map((x) => x[0])));
  const sib = sibsOf(o), out = [];
  for (let g of GAPS) {
    if (!g.app(o) || temas.has(g.k) || gCerrado(o, g)) continue;
    // Un texto lo nombra, pero no de una forma que se pueda copiar al otro: también se pregunta, para escribirlo donde falta.
    if (!g.miss(o) && todo && enUno(o, g)) g = { ...g, miss: (y) => enUno(y, g) };
    if (!g.miss(o)) continue;
    const t = gapPregunta(g, o); if (pqYa(rows, t, todo)) continue;
    let opts = g.op(o); const also = [];
    if (g.k === 'expensas') { const x = sib.find((y) => !gVacio(y.d.expensas) && String(y.d.expensas).length < 40); if (x) opts = [{ t: `Igual que en ${x.op.toLowerCase()}: ${money(x.d.expensas)}`, v: x.d.expensas }, ...opts]; }
    if (g.edi) { const l = txVecino(o, g); if (l) opts = [{ t: 'Igual que el resto: ' + wrLow(l), v: '=' + l, dir: true }, ...opts]; }
    if (g.fis) { const lleno = sib.find((x) => g.app(x) && !g.miss(x)), vacios = sib.filter((x) => g.app(x) && g.miss(x));
      if (!todo && vacios.some((x) => S.offers.indexOf(x) < S.offers.indexOf(o))) continue; // la misma propiedad se pregunta una sola vez
      also.push(...vacios); if (lleno && g.f) opts = [{ t: `Igual que en ${lleno.op.toLowerCase()}: ${lleno.d[g.f]}`, v: lleno.d[g.f] }, ...opts]; }
    out.push({ id: 'gap~' + g.k + '~' + o.key, gap: g, also, property_id: o.pid, operation: o.op, pregunta: t, os: opts, multi: g.multi, pri: pqPri(o, typeof g.pr === 'function' ? g.pr(o) : g.pr), use: gUse(g) });
  }
  return [...out, ...wrExtras(o, todo)];
}
const pqOpts = (q) => [...(q.os || (Array.isArray(q.opciones) ? q.opciones : []).map((t) => ({ t: pqLabel(t), raw: t, num: PQ_NUM(t) ? '$' : '', txt: !PQ_NUM(t) && PQ_TXT(t) }))), { t: 'No sé', dim: true }];
function pqDeco(r, o) { const te = pqTemas(r.pregunta); let p = te.length ? Math.min(...te.map((x) => x[2])) : 2; if (te.length && te.every((x) => x[0] === 'expensas') && o.op !== 'Alquiler') p = 2;
  return Object.assign(r, { pri: pqPri(o, p), tema: te.length === 1 ? te[0][0] : '' }); }
const pqOf = (o, todo) => { const act = PUB_OK.includes(o.status) && !o.p.catalog_archived, Q = [...pregPend(o).map((r) => pqDeco(r, o)), ...(act ? gapsOf(o, todo) : [])]; if (act && todo) Q.push(...hHuerf(o, Q)); return Q.sort((a, b) => a.pri - b.pri); };
// Todas, de la más importante a la menos: prioridad → propiedades con más interesados → primero las dudas de Claude.
function pqPending() {
  const n = new Map(S.offers.map((o) => [o.key, clientsOf(o).length]));
  return S.offers.flatMap((o) => pqOf(o)).sort((a, b) => a.pri - b.pri || qWa(b) - qWa(a) || n.get(pqKey(b)) - n.get(pqKey(a)) || !!a.gap - !!b.gap);
}
const pqFind = (id) => S.preg.find((x) => x.id === id) || (String(id).startsWith('gap~') ? pqDe(S.byKey.get(id.split('~').slice(2).join('~')), id) : null);
const pqDe = (o, id) => o ? gapsOf(o).find((q) => q.id === id) || pqOf(o, true).find((q) => q.id === id) : null;
// Qué tan completa está cada ficha (datos que le corresponden y ya están).
function pqComp(o) { const l = GAPS.filter((g) => g.pr !== 3 && g.app(o)), rows = S.pregBy.get(o.key) || [], ok = l.filter((g) => !g.miss(o) || gCerrado(o, g) || rows.some((r) => r.estado !== 'pendiente' && r.respuesta !== 'No sé' && r.pregunta === gapPregunta(g, o))).length, n = l.length + wrExtras(o).length; return { ok, n, pc: Math.floor(ok / n * 100) }; }
function pqTotal() { const l = pubOffers(), c = l.map(pqComp), s = (k) => c.reduce((a, x) => a + x[k], 0); return { pc: Math.floor(s('ok') / (s('n') || 1) * 100), full: c.filter((x) => x.pc === 100).length, n: l.length }; }
const pqBar = (pc) => `<span class="pqbar" role="img" aria-label="${pc}% completo"><i style="width:${pc}%"></i></span>`;
document.addEventListener('input', (e) => { const t = e.target; if (t && t.matches && t.matches('.pqnum input')) t.value = t.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); });
// Preguntas iguales de varias propiedades (3 o más) van juntas, en lote.
function pqSplit(list) {
  const g = new Map(); for (const q of list) { const k = q.gap ? q.gap.k : q.tema === 'expensas' && /paga expensas/i.test(q.pregunta) ? 'expensas' : JSON.stringify(q.opciones || []); if (!g.has(k)) g.set(k, []); g.get(k).push(q); }
  return [...g.values()].flatMap((l) => l.length >= 3 ? [l] : l.map((q) => [q]));
}
const pqLoteTitle = (l) => (l.find((q) => q.gap) || {}).gap?.lt || (l.every((q) => q.tema === 'expensas') ? '¿Pagan expensas?' : 'Preguntas parecidas');
function pqBtns(q) {
  const on = S.pqNum && S.pqNum.id === q.id ? S.pqNum.i : -1, mul = q.multi && S.pqMul && S.pqMul.id === q.id ? S.pqMul.set : new Set();
  return pqOpts(q).map((x, i) => { const m = q.multi && x.v && !x.no && !x.dir; return `<button class="popt ${x.dim || x.no ? 'dim' : x.txt ? 'wri' : m ? 'mul' : ''} ${on === i || mul.has(i) ? 'sel' : ''}" ${m ? `aria-pressed="${mul.has(i)}"` : ''} data-act="pregAns" data-id="${esc(q.id)}" data-i="${i}">${mul.has(i) ? '✓ ' : ''}${esc(x.t)}${x.num && x.num !== 'años' && x.num !== 'm²' ? ` <span aria-hidden="true">${x.num === 'USD' ? 'U$S' : '$'}</span>` : x.txt ? '…' : ''}</button>`; }).join('');
}
function pqMulRow(q) {
  if (!q.multi) return ''; const n = S.pqMul && S.pqMul.id === q.id ? S.pqMul.set.size : 0;
  return n ? `<button class="popt pqok" data-act="pregMul" data-id="${esc(q.id)}">Guardar ${n === 1 ? 'la elegida' : 'las ' + n + ' elegidas'}</button>` : '<span class="pqs">Podés elegir varias.</span>';
}
function pqNumRow(q) {
  if (q.multi) return pqMulRow(q);
  if (!S.pqNum || S.pqNum.id !== q.id) return '';
  const u = (pqOpts(q)[S.pqNum.i] || {}).num || '$', post = u === 'm²' || u === 'años';
  return `<div class="pqnum">${post ? '' : `<span>${u}</span>`}<input data-pqn="${esc(q.id)}" inputmode="numeric" pattern="[0-9]*" placeholder="${post ? 'Número' : 'Monto'}" aria-label="${post ? u : 'Monto'}">${post ? `<span>${u}</span>` : ''}<button class="popt" data-act="pregNum" data-id="${esc(q.id)}" data-i="${S.pqNum.i}">Listo</button></div>`;
}
const pqFicha = (q) => `<a class="pqn" href="#ficha/${encodeURIComponent(pqKey(q))}">${esc(pqName(q))}<small>${esc(q.operation)}</small></a>`;
function pqMeta(q) { const o = S.byKey.get(pqKey(q)), n = o ? clientsOf(o).length : 0; return [n ? n + (n === 1 ? ' interesado' : ' interesados') : '', q.use || '', q.para ? 'Para ' + pqWho(q.para) + ' · ' + pqAgo(q.created_at) : ''].filter(Boolean).join(' · '); }
function pqCard(q, o = {}) {
  return `<div class="pq">${o.pill ? `<span class="pqp ${PQ_P[q.pri].c}">${PQ_P[q.pri].n}</span>` : ''}${o.name === false ? '' : pqFicha(q)}
    <p>${esc(pqText(q.pregunta))}</p><div class="popts">${pqBtns(q)}</div>${pqNumRow(q)}
    <div class="pqm"><span>${esc(o.name === false ? q.use || '' : pqMeta(q))}</span><button class="link" data-act="pregOtra" data-id="${esc(q.id)}">Escribir otra respuesta</button></div></div>`;
}
function pqLoteCard(l) {
  const k = l[0].id, all = S.pqOpen.has(k) || (S.pqNum && l.slice(4).some((q) => q.id === S.pqNum.id)), show = all ? l : l.slice(0, 4), num = l.some((q) => pqOpts(q).some((x) => x.num));
  return `<div class="g pqc ${PQ_P[l[0].pri].c}"><p class="lbl">${esc(pqLoteTitle(l))} (${l.length})</p><p class="pqs">Un toque por propiedad.${num ? ' Si lleva número, se abre el casillero.' : ''}</p>
    ${show.map((q) => `<div class="pqr">${pqFicha(q)}<div class="popts sm">${pqBtns(q)}</div>${pqNumRow(q)}</div>`).join('')}
    ${all ? '' : l.length > 4 ? `<button class="scall" data-act="pqOpen" data-v="${esc(k)}">Ver las ${l.length} ›</button>` : ''}</div>`;
}
// Qué le falta a cada uno de los dos textos que salen para afuera (la descripción es la que se ve en la web).
const pqNom = (l) => l.length > 4 ? l.slice(0, 3).join(', ') + ' y ' + (l.length - 3) + ' más' : l.join(', ');
function pqTextos(o) {
  const a = wrAudit(o), d = dsFalta(o).map((g) => g.n), it = (ok, t, f) => `<span class="pqtx ${ok ? 'ok' : ''}">${ok ? '✓' : '○'} <b>${t}:</b> ${esc(ok ? 'completa' : f)}</span>`;
  return `<div class="pqts">${it(a.st === 'ok', 'WhatsApp', a.st === 'falta' ? 'todavía sin armar' : 'falta ' + pqNom(a.l.map((x) => x.t)))}${it(!d.length, 'Descripción y web', (String(o.desc || '').trim() ? 'falta ' : 'sin armar; falta ') + pqNom(d))}</div>`;
}
// Las propiedades en el orden en que conviene completarlas: disponibles, las más consultadas y las que más urgente tienen algo.
function pqCola(pend = pqPending()) {
  const by = new Map(); for (const q of pend) { const k = pqKey(q); if (!by.has(k)) by.set(k, []); by.get(k).push(q); }
  return [...by].map(([k, l]) => ({ k, l: l.sort((a, b) => a.pri - b.pri), o: S.byKey.get(k) })).filter((x) => x.o).map((x) => ({ ...x, n: clientsOf(x.o).length, u: x.l.filter((q) => q.pri === 1).length }))
    .sort((a, b) => (a.o.status === 'Reservada') - (b.o.status === 'Reservada') || !!b.u - !!a.u || b.n - a.n || b.u - a.u);
}
const pqFuera = (o) => `<button class="link" data-act="pqEstado" data-k="${esc(o.key)}">¿Ya no está disponible?</button>`;
function pqProps(pend) {
  return pqCola(pend).map(({ k, l, o, n, u }) => { const c = pqComp(o), op = S.pqOpen.has(k);
    return `<div class="g pqc ${PQ_P[l[0].pri].c}"><button class="pqh" data-act="pqOpen" data-v="${esc(k)}" aria-expanded="${op}"><span><b>${esc(o.name)}</b><small>${esc(o.op)}${n ? ` · ${n} interesado${n > 1 ? 's' : ''}` : ''} · ${l.length === 1 ? 'falta 1 dato' : 'faltan ' + l.length + ' datos'}${u ? ` · <em>${u} urgente${u > 1 ? 's' : ''}</em>` : ''}</small></span><i>${c.pc}% ${op ? '▴' : '▾'}</i></button>
      ${pqBar(c.pc)}${pqTextos(o)}${op ? l.map((q) => pqCard(q, { name: false, pill: true })).join('') + pqFuera(o) : ''}</div>`; }).join('');
}
function vPreguntas() {
  const f = S.pqF, pend = pqPending(), done = S.preg.filter((q) => q.estado !== 'pendiente').sort((a, b) => new Date(b.respondida_at || b.created_at) - new Date(a.respondida_at || a.created_at)), tot = pqTotal();
  top('Preguntas', pend.length + (pend.length === 1 ? ' pendiente' : ' pendientes'), { back: 'Completar' });
  const chip = (act, v, l, on, n) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}${n != null ? `<span class="cnt">${n}</span>` : ''}</button>`;
  let body;
  if (f.tab === 'done') {
    body = done.length ? done.slice(0, 40).map((q) => `<div class="g pqc done">${pqFicha(q)}
      <p class="pqs">${esc(short(pqText(q.pregunta), 140))}</p><p class="pqa">→ ${esc(q.respuesta || '')}</p>
      <div class="pqm"><span>${esc(pqWho(q.respondida_por))} · ${pqAgo(q.respondida_at || q.created_at)}</span><span class="pqst ${q.estado === 'aplicada' ? 'ok' : ''}">${q.estado === 'aplicada' ? 'Aplicada en la ficha y los textos ✓' : 'Claude la repasa en la próxima pasada'}</span></div></div>`).join('') : '<p class="empty">Todavía no hay respuestas.</p>';
  } else if (!pend.length) body = '<p class="empty">No hay preguntas pendientes. ¡Todo al día!</p>';
  else if (f.modo === 'prop') body = pqProps(pend);
  else {
    const first = pend[0].pri;
    body = [1, 2, 3].map((p) => { const l = pend.filter((q) => q.pri === p); if (!l.length) return ''; const op = f.sec[p] ?? p === first;
      return `<button class="pqsec ${PQ_P[p].c}" data-act="pqSec" data-v="${p}" aria-expanded="${op}"><span><b>${PQ_P[p].n}</b><small>${PQ_P[p].s}</small></span><i>${l.length} ${op ? '▴' : '▾'}</i></button>
        ${op ? pqSplit(l).map((x) => x.length > 1 ? pqLoteCard(x) : `<div class="g pqc ${PQ_P[p].c}">${pqCard(x[0])}</div>`).join('') : ''}`; }).join('');
  }
  $('#main').innerHTML = `<div class="view"><div class="fpanel">
    <div class="chips opc opfit">${chip('pqTab', 'pend', 'Pendientes', f.tab === 'pend', pend.length)}${chip('pqTab', 'done', 'Respondidas', f.tab === 'done', done.length)}</div>
    ${f.tab === 'pend' ? `<div class="chips opc opfit" style="margin-top:8px">${chip('pqModo', 'pri', 'Por importancia', f.modo === 'pri')}${chip('pqModo', 'prop', 'Por propiedad', f.modo === 'prop')}</div>` : ''}</div>
    ${f.tab === 'pend' ? `<div class="pqtot"><p><b>${tot.pc}%</b> de los datos completos<span>${tot.full} de ${tot.n} fichas al 100%</span></p>${pqBar(tot.pc)}${wrInicio()}</div>` : ''}
    ${body}</div>`;
}
const qWa = (q) => !q.gap || /WhatsApp/.test(q.use || ''); // las que destraban la Respuesta para clientes van primero
const pregPend = (o) => (S.pregBy.get(o.pid + '|' + o.op) || []).filter((x) => x.estado === 'pendiente');
// Lo que cambia en los textos al contestar: la respuesta de WhatsApp (ficha) y la descripción (oferta, sale en la web).
async function txSave(y, pat, k, v) {
  const s = txSync(y, pat, k, v); if (s.wa) pat.condiciones_requisitos = s.wa;
  if (Object.keys(pat).length) await saveDetail(y, pat);
  if (s.ds) await saveOffer(y, { description: s.ds });
  return s;
}
const txMsg = (f, s) => { const l = [f ? 'ficha' : '', s.wa ? 'WhatsApp' : '', s.ds ? 'descripción y web' : ''].filter(Boolean); return l.length ? 'Listo. Se actualizó: ' + l.join(', ') : 'Respuesta anotada. ¡Gracias!'; };
// "Ya se alquiló", "Se vendió", "Reservado": no es un dato del texto, es el estado de la propiedad.
function estadoDe(t, op) {
  t = normTxt(t); if (t.length > 60 || /\bno\b/.test(t)) return '';
  if (/reservad[oa]|se reservo/.test(t)) return 'Reservada';
  if (op === 'Venta') return /se vendio|vendid[oa]/.test(t) ? 'Vendida' : '';
  return /se alquilo|alquilad[oa]/.test(t) ? 'Alquilada' : '';
}
async function estadoResp(o, resp) {
  const e = o && estadoDe(resp, o.op); if (!e || e === o.status || !PUB_OK.includes(o.status)) return;
  if (confirm(`¿Paso "${o.name}" (${o.op}) a ${e}? Cambia también en la web.`)) await run(() => saveOffer(o, { commercial_status: e }), `Quedó como ${e}`);
}
// val: lo que se guarda en la ficha y en los textos (solo en las que arma la app). Sin val queda anotada y Claude la ordena después.
async function answerPregunta(q, resp, val, tap) {
  const o = S.byKey.get(pqKey(q)), ok = await (q.gap ? answerGap(q, resp, val, tap) : answerClaude(q, resp, tap));
  if (ok && !tap) await estadoResp(o, resp);
  return ok;
}
async function answerClaude(q, resp, tap) {
  const o = S.byKey.get(pqKey(q)); let r = {}, f = false;
  return run(async () => {
    const { error } = await sb.from('crm_preguntas').update({ estado: 'respondida', respuesta: resp, respondida_por: viewer(), respondida_at: new Date().toISOString() }).eq('id', q.id).eq('estado', 'pendiente');
    if (error) throw error;
    // Aviso a la otra persona (mismo mecanismo de siempre)
    await sb.from('crm_changes').insert({ property_id: q.property_id, operation: q.operation, bp_offer_id: o?.d.bp_offer_id || '', categoria: 'Respuesta', concepto: 'Respondió una pregunta',
      valor_anterior: short(q.pregunta, 200), valor_nuevo: short(resp, 80), observaciones: q.pregunta + ' → ' + resp, created_by: S.user?.email || '' });
    // Si la respuesta es un dato claro, pasa ya a la ficha y a los textos. Lo demás lo redacta Claude en la próxima pasada.
    if (o && tap) { const pat = wrDeClaude(o, q, resp); if (pat) { f = true; r = await txSave(o, pat); r.wa = r.wa || pat.condiciones_requisitos; } }
  }, () => f ? txMsg(true, r) : 'Respuesta enviada. ¡Gracias!');
}
async function answerGap(q, resp, val, tap) {
  const g = q.gap, o = S.byKey.get(pqKey(q)), all = [o, ...q.also], hoy = new Date().toISOString(), hecho = {};
  return run(async () => {
    if (val != null) {
      await loadAll(true); // por si la otra persona lo cargó recién: no se pisa
      for (const x of all) { const y = S.byKey.get(x.key); if (!y || !g.miss(y)) { if (x === o) throw new Error('Ese dato ya lo cargaron recién. Actualicé la pantalla.'); continue; }
        const f = g.f, pat = {}, igual = f && String((g.w === 'o' ? y.price : y.d[f]) || '') === val;
        if (f && !igual) { if (g.w === 'o') { await saveOffer(y, { [f]: val }); y.price = val; } else pat[f] = val; }
        let s; if (g.patch) { const t = tap ? g.patch(y, val) : null; if (t) pat.condiciones_requisitos = t; s = { wa: t }; if (Object.keys(pat).length) await saveDetail(y, pat); }
        else s = await txSave(y, pat, tap ? g.k : '', tap ? val : ''); // lo escrito o dictado lo redacta Claude
        if (s.wa) hecho.wa = 1; if (s.ds) hecho.ds = 1; }
    }
    const { error } = await sb.from('crm_preguntas').insert(all.map((x) => ({ property_id: x.pid, operation: x.op, pregunta: gapPregunta(g, x), opciones: q.os.map((y) => y.t), para: viewer() || 'uriel', estado: 'respondida', respuesta: resp, respondida_por: viewer(), respondida_at: hoy, created_by: 'app' })));
    if (error) throw error;
  }, () => txMsg(val != null && g.f, hecho));
}
function pregTap(q, i) {
  const x = pqOpts(q)[i], con = (fn) => { if (!viewer()) askViewer(fn); else fn(); };
  if (x.num) { S.pqNum = { id: q.id, i }; const y = window.scrollY; render(); window.scrollTo(0, y); setTimeout(() => document.querySelector('[data-pqn]')?.focus(), 60); return; }
  S.pqNum = null;
  if (q.multi && x.v && !x.no && !x.dir) { if (!S.pqMul || S.pqMul.id !== q.id) S.pqMul = { id: q.id, set: new Set() }; const m = S.pqMul.set; m.has(i) ? m.delete(i) : m.add(i); const y = window.scrollY; render(); window.scrollTo(0, y); return; }
  S.pqMul = null;
  if (x.txt) { con(() => pregWrite(q, x)); return; }
  con(() => answerPregunta(q, x.t, x.v, true));
}
function pregMulOk(q) {
  const os = pqOpts(q), v = S.pqMul && S.pqMul.id === q.id ? [...S.pqMul.set].sort((a, b) => a - b).map((i) => os[i].t).join(', ') : ''; if (!v) return;
  S.pqMul = null; const go = () => answerPregunta(q, v, v, true); if (!viewer()) askViewer(go); else go();
}
function pregWrite(q, x) {
  openEdit({ title: x ? x.t : 'Tu respuesta', multi: true, hint: pqName(q) + ' · ' + pqText(q.pregunta), placeholder: 'Escribí o dictá', onSave: (v) => v ? answerPregunta(q, x && !q.gap ? x.t + ': ' + v : v, x && x.save ? v : undefined) : false });
}
function pregNumOk(q, i) {
  const x = pqOpts(q)[i], raw = (document.querySelector('[data-pqn]')?.value || '').replace(/\D/g, ''); if (!+raw) { toast('Poné el número.', true); return; }
  S.pqNum = null; const v = x.fmt ? x.fmt(+raw) : '$' + pqMiles(raw), go = () => answerPregunta(q, q.gap ? v : x.t + ': ' + v, q.gap ? v : undefined, true);
  if (!viewer()) askViewer(go); else go();
}
function openStatusPick(o) {
  openSheet(`<div class="grab"></div><h3>Estado</h3><div class="g" style="padding:2px 16px">${STATUS_OPTS(o.op).map((s) => `<button class="lrow" data-st="${esc(s)}"><span>${esc(s)}</span>${s === o.status ? '<span class="mu">Actual</span>' : ''}</button>`).join('')}</div>`);
  document.querySelectorAll('[data-st]').forEach((b) => { b.onclick = () => { closeSheet(); if (b.dataset.st !== o.status) run(() => saveOffer(o, { commercial_status: b.dataset.st }), 'Estado guardado. Se ve en la web.'); }; });
}
/* ---------- Ficha compacta (1.73.0) ----------
   Una sola pantalla corta: la foto, los datos (cada uno se cambia con un toque), Compartir, los tres textos para copiar e Info nueva.
   Las preguntas viven solo en Completar: acá queda el anillo con el % que lleva ahí.
   FE: cómo se edita cada dato. l etiqueta · o opciones de un toque · n botones grandes de número · ph otro valor escrito · m2 metros · multi varias · ta texto largo · url enlace */
const FE = {
  price_label: { l: (o) => o.op === 'Venta' ? 'Precio de venta' : o.op === 'Temporal' ? 'Precio por noche' : 'Alquiler', ph: 'USD 110.000 o $500.000', h: 'Se ve así en la web. Si lo dejás vacío dice "Consultar precio".' },
  expensas: { l: 'Expensas', o: ['No paga', 'Consultar'], ph: 'El monto, ej. 120.000' },
  tipo: { l: 'Tipo', o: TIPOS, ph: 'Otro tipo' }, zona: { l: 'Barrio' }, lugar: { l: 'Dirección' }, nombre: { l: 'Título' },
  dormitorios: { l: 'Dormitorios', n: true, o: ['1', '2', '3', '4', '5', '6+', 'Monoambiente'] }, ambientes: { l: 'Ambientes', n: true, o: ['1', '2', '3', '4', '5', '6', '7', '8+'] }, banos: { l: 'Baños', n: true, o: ['1', '2', '3', '4', '5+'] },
  sup_cubierta: { l: 'M2 cubiertos', m2: 'M2 cubiertos' }, sup_total: { l: 'M2 totales', m2: 'M2 totales' }, sup_terreno: { l: 'M2 terreno', m2: 'M2 de terreno' },
  cochera: { l: 'Cochera', o: ['Sin cochera', '1 cubierta', '1 semicubierta', '1 descubierta', '2 cubiertas', '2 descubiertas'], ph: 'Otro caso' },
  antiguedad: { l: 'Antigüedad', o: ['A estrenar', '5', '10', '15', '20', '30', '40', '50'], ph: 'Otra cantidad de años', num: true },
  disponible_desde: { l: 'Disponibilidad', o: () => ['Inmediato', pqMes(1), pqMes(2), pqMes(3)], ph: 'Otra fecha, ej. 15/01/2027' },
  estado_inmueble: { l: 'Conservación', o: ['A estrenar', 'Reciclado a nuevo', 'Excelente estado', 'Muy buen estado', 'Para refaccionar'], ph: 'Otro' },
  orientacion: { l: 'Orientación', o: ['Frente', 'Contrafrente', 'Lateral', 'Interno'], ph: 'Otra' }, piso: { l: 'Piso', o: ['Planta baja', '1.º', '2.º', '3.º', '4.º', '5.º', '6.º', '7.º', '8.º', '9.º', '10.º'], ph: 'Otro piso' },
  gas: { l: 'Gas', o: ['Gas natural', 'Gas envasado', 'Todo eléctrico (sin gas)'], ph: 'Otro' }, mascotas: { l: 'Mascotas', o: MASC, ph: 'Otra condición' },
  contrato: { l: 'Contrato', o: ['24 meses', '36 meses'], ph: 'Otro plazo' }, ajuste: { l: 'Ajuste', o: ['Trimestral IPC', 'Trimestral ICL', 'Cuatrimestral IPC'], ph: 'Otro ajuste' },
  apto_credito: { l: 'Apto crédito', o: ['Sí', 'No', 'Consultar'] }, escritura: { l: 'Escritura', o: ['Tiene escritura', 'Cesión de boleto', 'Apto escritura'], ph: 'Otro caso' }, forma_pago: { l: 'Forma de pago', o: ['Contado', 'Permuta', 'Financiación', 'Se escuchan propuestas'], multi: true },
  requisitos: { l: 'Requisitos y garantías', ta: true }, gastos_ingreso: { l: 'Gastos de ingreso', ta: true }, notas: { l: 'Notas internas', ta: true }, drive_url: { l: 'Enlace de Drive', url: true }, doc_url: { l: 'Enlace del documento', url: true },
};
const feL = (o, f) => { const l = FE[f].l; return typeof l === 'function' ? l(o) : l; };
const feV = (o, f) => String((f === 'price_label' ? o.price : f === 'lugar' ? o.loc : f === 'nombre' ? o.name : o.d[f]) || '').trim();
const feM2 = (v) => /^[\d.,]+$/.test(v) ? miles(v) + ' m²' : v;
const feT = (f, v) => FE[f].m2 ? feM2(v) : f === 'antiguedad' || f === 'dormitorios' || f === 'banos' ? fmtTile(f, v) : f === 'ambientes' && v === '8+' ? '8 o más' : f === 'price_label' || f === 'expensas' ? money(v) : v;
// Un monoambiente tiene, por definición, un ambiente.
const feAmb = (o) => feV(o, 'ambientes') || (/^monoamb/i.test(o.d.dormitorios || '') ? '1' : '');
// En la grilla los valores largos van abreviados, para que entren.
const FE_C = { 'Sin cochera': 'No tiene', Monoambiente: 'Monoamb.', 'Excelente estado': 'Excelente', 'Muy buen estado': 'Muy bueno', 'Reciclado a nuevo': 'Reciclado', 'Para refaccionar': 'A refaccionar', 'Tiene escritura': 'Tiene', 'Estacionamiento descubierto': 'Espacio descubierto', 'Estacionamiento de cortesía descubierto': 'Espacio de cortesía' };
// Falta de verdad: es un dato que se pregunta en Completar y nadie contestó todavía.
function feFalta(o, f) {
  if (f === 'tipo' || f === 'zona' || f === 'lugar') return !feV(o, f);
  const g = GAPS.find((x) => x.f === f); return !!g && g.app(o) && g.miss(o) && !gCerrado(o, g) && !hResp(o, g);
}
// Orden de Uriel: disponible, dormitorios, baños, cochera, M2 totales, M2 cubiertos, antigüedad y orientación.
function fiGrilla(o) {
  if (isLote(o)) return ['sup_terreno', 'escritura', 'forma_pago'];
  if (isNave(o)) return ['disponible_desde', 'sup_terreno', 'sup_cubierta', 'antiguedad', 'estado_inmueble', 'gas'];
  if (isLocal(o)) return ['disponible_desde', 'banos', 'sup_total', 'sup_cubierta', 'antiguedad', 'estado_inmueble'];
  if (isTemp(o)) return ['dormitorios', 'banos', 'cochera', 'sup_cubierta', 'ambientes', 'mascotas'];
  const c = o.d.tipo === 'Casa'; return ['disponible_desde', 'dormitorios', 'banos', 'cochera', c ? 'sup_terreno' : 'sup_total', 'sup_cubierta', 'antiguedad', o.d.tipo === 'Departamento' ? 'orientacion' : 'estado_inmueble', 'ambientes'];
}
// Todo lo que pide el formulario de un aviso, junto y en orden.
function portF(o) {
  const v = isViv(o), a = isRent(o), t = o.op === 'Venta', si = (c, ...l) => c ? l : [];
  return [...new Set(['price_label', ...si(!isTemp(o), 'expensas'), 'tipo', 'lugar', 'zona', ...fiGrilla(o).filter((f) => !['mascotas', 'disponible_desde', 'escritura', 'forma_pago'].includes(f)), ...si(v && !isTemp(o), 'estado_inmueble', 'gas'), ...si(o.d.tipo === 'Departamento' && !isTemp(o), 'piso'),
    ...si(a, 'disponible_desde'), ...si(v && !t, 'mascotas'), ...si(a, 'contrato', 'ajuste'), ...si(t && (v || isLocal(o)), 'apto_credito'), ...si(t, 'escritura', 'forma_pago')])];
}
const portN = (o) => portF(o).filter((f) => feFalta(o, f)).length;
const portT = (o) => portF(o).map((f) => { const v = f === 'ambientes' ? feAmb(o) : feV(o, f); return gVacio(v) ? '' : `${feL(o, f)}: ${feT(f, v)}`; }).filter(Boolean).join('\n');
const feBtn = (o, f) => { const v = f === 'ambientes' ? feAmb(o) : feV(o, f), t = FE_C[v] || feT(f, v), fa = feFalta(o, f); return `<button data-act="fe" data-k="${f}"><span class="l">${esc(feL(o, f))}</span><b class="${v ? '' : fa ? 'fxf' : 'vac'}">${esc(t || (fa ? 'Completar' : 'Agregar'))}</b></button>`; };
const fiRow = (o, f) => { const v = f === 'ambientes' ? feAmb(o) : feV(o, f), fa = feFalta(o, f); return `<button class="fli" data-act="fe" data-k="${f}"><span>${esc(feL(o, f))}</span><span class="${v ? 'va' : fa ? 'fxf' : ''}">${esc((FE[f].url && v ? 'Cambiar' : short(feT(f, v), 70)) || (fa ? 'Completar' : GAPS.some((x) => x.f === f && x.re && x.app(o) && sabe(o, x.k)) ? 'Está en el texto' : 'Agregar'))}</span></button>`; };
const FI_T = { ds: ['Descripción comercial', 'az'], wa: ['Respuesta de WhatsApp', 've'], po: ['Datos para los portales', 'am'] };
const FI_I = { ds: ICON.doc, wa: ICON.wa, po: ICON.lista };
// Cómo está cada texto, en pocas palabras.
function fiEst(o, k, f = hFalta(o)) {
  if (k === 'po') { const n = portN(o); return n ? { n, t: `Falta${n > 1 ? 'n' : ''} ${hPl(n, 'dato', 'datos')}` } : { n: 0, ok: 1, t: 'Listos para copiar' }; }
  if (k === 'ds' && !String(o.desc || '').trim()) return { n: 1, t: 'Todavía no hay texto' };
  if (k === 'wa') { if (!wrText(o)) return { n: 1, t: 'Todavía no hay texto' }; if (numCheck(o).length) return { n: f.wa.length, t: 'Revisá los números', c: 'fxf' }; }
  if (!PUB_OK.includes(o.status)) return { n: 0, t: 'Tocá para verla' };
  const n = f[k].length; if (k === 'wa' && n && f.wa.every((m) => m.k === 'largo')) return { n, t: 'Muy larga para WhatsApp', c: 'fxf' }; if (!n && f.cam[k].length) return { n: 0, t: 'Ya contestado, en camino' }; if (n) return { n, t: `Falta${n > 1 ? 'n' : ''} ${hPl(n, 'dato', 'datos')}` };
  const p = k === 'wa' ? wrPaso(o) : ''; return p === 'cambio' ? { n: 0, t: 'Cambió: actualizala en WhatsApp', c: 'fxf' } : { n: 0, ok: 1, t: p === 'cargada' ? 'Ya está en WhatsApp Business' : 'Lista para copiar' };
}
const fOpen = (key, id) => !!S.fOpen[key + '|' + id];
const fiInfo = (o) => { const p = infoPend(o), b = S.infoDraft[o.key] || '';
  if (S.infoSent === o.key) return `<section class="g fbx finf"><p class="fok"><b>✓ Recibido.</b> Se ordena solo en la próxima pasada. <button class="link" data-act="infoMore">Mandar otra</button></p></section>`;
  return `<section class="g fbx finf"><textarea id="infoTxt" data-k="${esc(o.key)}" aria-label="Info nueva" placeholder="Info nueva: escribí o dictá lo que cambió">${esc(b)}</textarea><div class="fe"><span>Se ordena 5 veces por día</span><button class="cp cl" data-act="infoSend">Enviar</button></div>${p.length ? `<div class="fpe">${p.map((x) => `<p><b>Sin ordenar:</b> ${esc(short(x.texto, 110))} <button class="link" data-act="infoDrop" data-id="${esc(x.id)}">Quitar</button></p>`).join('')}</div>` : ''}</section>`; };
function vFicha(key) {
  const o = S.byKey.get(key);
  if (!o) { top('Propiedad', '', { back: 'Propiedades' }); $('#main').innerHTML = '<p class="empty">No se encontró esta propiedad.</p>'; return; }
  const d = o.d, nCli = clientsOf(o).length, pub = PUB_OK.includes(o.status), f = hFalta(o), pc = pub ? hEst(o).pc : 0, nCom = (d.comodidades || []).length;
  const fAmb = fotoUrl(o.pid, 240), fBig = fotoUrl(o.pid, ...heroSize()), lastCh = S.changes.find((c) => c.property_id === o.pid && c.operation === o.op), ed = '<i>' + ICON.pen + '</i>';
  top('', ''); const t = $('#top'); t.classList.add('topfi');
  t.innerHTML = `<button class="back" data-act="back">${ICON.back}Propiedades</button>${pub ? `<a class="fpill2" href="${hIr(o.key)}" aria-label="${pc}% completa. Abrir en Completar">${pc < 100 ? 'Completar' : 'Completa'}<span class="fring n-${hNiv(0, pc, pc === 100)}" style="--p:${pc}">${pc}%</span></a>` : ''}`;
  const fila = (k) => { const e = fiEst(o, k, f), vacio = k !== 'po' && e.n === 1 && e.t === 'Todavía no hay texto';
    return `<div class="fro"><button data-act="fiTxt" data-k="${k}"><span class="fic ${FI_T[k][1]}">${FI_I[k]}</span><span class="tx"><b>${FI_T[k][0]}</b><span class="fse"><small class="${e.ok ? 've' : e.c || ''}">${esc(e.t)}</small><em class="fver">Ver</em></span></span></button>${vacio ? (k === 'wa' ? '<button class="cp" data-act="condTpl">Armar</button>' : '<button class="cp" data-act="editWeb" data-k="description" data-l="Descripción comercial">Escribir</button>') : `<button class="cp" data-act="fiCp" data-k="${k}">${ICON.copy}Copiar</button>`}</div>`; };
  $('#main').innerHTML = `<div class="view fi ${fBig ? '' : 'nof'}">
    ${fBig ? `<div class="famb" style="--amb:url(${esc(fAmb)})" aria-hidden="true"></div><div class="fhero" style="background-image:url(${esc(fBig)})" aria-hidden="true"></div>` : ''}
    <section class="g fbx fxa">
      <div class="fxc"><button class="fst ${stCls(o.status)}" data-act="statusPick" aria-label="Cambiar el estado"><i></i>${esc(o.op)} · ${esc(o.status)}</button><span>${d.drive_url ? `<a class="fsq" href="${esc(d.drive_url)}" target="_blank" rel="noopener" aria-label="Abrir las fotos en Drive">${ICON.drive}</a>` : `<button class="fsq" data-act="fe" data-k="drive_url" aria-label="Agregar la carpeta de Drive">${ICON.drive}+</button>`}<button class="fsq" data-act="leadsOf" aria-label="${nCli} ${nCli === 1 ? 'interesado' : 'interesados'}">${ICON.users}${nCli}</button></span></div>
      <button class="fnm2" data-act="fe" data-k="nombre" aria-label="Cambiar el título">${esc(o.name)}${ed}</button>
      <button class="flu" data-act="fe" data-k="lugar" aria-label="Cambiar la ubicación">${ICON.pin}<span>${esc(o.loc ? (locParts(o).slice(0, 3).join(' · ') || o.loc) : 'Agregar ubicación')}</span>${ed}</button>
      <div class="fpr ${isTemp(o) ? 'uno' : ''}">${feBtn(o, 'price_label')}${isTemp(o) ? '' : feBtn(o, 'expensas')}</div>
      <div class="fgd">${fiGrilla(o).map((k) => feBtn(o, k)).join('')}</div>
      <button class="fsh" data-act="share">${ICON.share}Compartir ficha</button>
    </section>
    <section class="g fbx">${['ds', 'wa', 'po'].map(fila).join('')}</section>
    ${fiInfo(o)}
    <details class="g fbx fmas" data-d="${esc(key + '|mas')}" ${fOpen(key, 'mas') ? 'open' : ''}><summary class="fro"><span class="fic">${ICON.mas}</span><span class="tx"><b>Más datos</b><small>Comodidades, propietario, notas…</small></span><em class="fver" aria-hidden="true"></em></summary><div class="fmb">
      <p class="l">Comodidades${nCom ? ' · ' + nCom : ''}</p><div class="chips" style="flex-wrap:wrap">${COMODIDADES.map((c) => `<button class="chip ${(d.comodidades || []).includes(c) ? 'x-on' : 'x-off'}" data-act="amen" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div>${isRent(o) ? fiRow(o, 'requisitos') + fiRow(o, 'gastos_ingreso') : ''}
      <button class="fli" data-act="pickOwner"><span>Propietario (solo interno)</span><span class="${ownerOf(o) ? 'va' : ''}">${esc(ownerOf(o)?.nombre || (S.ownOk ? 'Sin definir' : 'No disponible'))}</span></button>${fiRow(o, 'notas')}${fiRow(o, 'drive_url')}${fiRow(o, 'doc_url')}
      <button class="fli" data-act="pub" aria-pressed="${!!o.p.published}"><span>Publicada en la web</span><span class="sw ${o.p.published ? 'on' : ''}"></span></button>
      ${o.p.published ? `<a class="fli" href="${esc(webLink(o))}" target="_blank" rel="noopener"><span>Ver en la web</span><span class="va">Abrir</span></a>` : ''}
      ${d.doc_url ? `<a class="fli" href="${esc(d.doc_url)}" target="_blank" rel="noopener"><span>Ver el documento comercial</span><span class="va">Abrir</span></a>` : ''}</div>
      <p class="fin">${syncLine(o) ? syncLine(o) + '<br>' : ''}${lastCh ? 'Último cambio: ' + esc(fmtDay(lastCh.fecha_registro)) + ' · ' + esc(lastCh.concepto) : 'Sin cambios registrados'}</p></div></details>
  </div>`;
  // Si la foto no carga, la ficha queda sin foto arriba.
  if (fBig) { const im = new Image(); im.onerror = () => { document.querySelectorAll('.fhero,.famb').forEach((x) => x.remove()); $('.fi')?.classList.add('nof'); }; im.src = fBig; }
  flot();
}
// Los tres textos, en una hoja: se leen enteros, se copian y se editan. sec: la parte de la dirección (#ficha/<propiedad>/cond).
const FI_SEC = { desc: 'ds', cond: 'wa', datos: 'po' };
function fiAbre(o, sec) {
  if (sec === 'pub') { const m = $('.fmas'); if (m) { m.open = true; m.querySelector('[data-act=pub]')?.scrollIntoView({ block: 'center' }); } return; }
  if (FI_SEC[sec]) openFiTxt(o, FI_SEC[sec]);
}
function openFiTxt(o, k) {
  const e = fiEst(o, k), pub = PUB_OK.includes(o.status), f = hFalta(o), fal = k === 'po' ? portF(o).filter((x) => feFalta(o, x)).map((x) => feL(o, x).toLowerCase()) : pub ? f[k].map((x) => x.n) : [];
  const avi = fal.length && pub ? `<a class="favi" href="${hIr(o.key)}"><span>Falta: ${esc(fal.slice(0, 3).join(', ') + (fal.length > 3 ? ` y ${fal.length - 3} más` : ''))}</span><b>Completar ›</b></a>` : '';
  const pie = (b) => `<div class="fpg"><button class="fsh" data-act="fiCp" data-k="${k}">${ICON.copy}Copiar</button>${b}</div>`; let h;
  if (k === 'po') h = `<p class="mu fsm">Todo lo que se carga en un aviso, junto. Tocá un renglón para cambiarlo.</p>${avi}<div>${portF(o).map((x) => fiRow(o, x)).join('')}</div>${pie('')}`;
  else { const t = k === 'ds' ? String(o.desc || '').trim() : wrText(o), w = k === 'wa' ? numCheck(o) : [], n = wrLen(t);
    h = `${avi}${w.length ? `<div class="warnbox"><p class="t">Revisá los números</p>${w.map((x) => `<p class="d">• ${esc(x.t)}</p>`).join('')}<div class="wbtns"><button class="wsend" data-act="avisar" ${avisoReciente(o, w) ? 'disabled' : ''}>${avisoReciente(o, w) ? 'Aviso enviado a ' + otroNombre() : 'Avisarle a ' + otroNombre()}</button></div></div>` : ''}
      <p class="ftx">${t ? (k === 'wa' ? wrHtml(t) : esc(t)) : 'Todavía no hay texto.'}</p>${k === 'wa' && t ? `<p class="mu fsm" style="text-align:right;${n > QR_MAX ? 'color:#ff9a8a' : ''}">${n} de ${QR_MAX} caracteres${n > QR_MAX ? ' · se pasa' : ''}</p>${pub && S.wrOk ? `<a class="hlk" href="#rapidas/${encodeURIComponent(o.key)}">${e.ok || e.c ? esc(WR_P[wrPaso(o)].n) + '. ' : ''}Ver en Respuestas rápidas ›</a>` : ''}` : ''}
      ${pie(k === 'ds' ? `<button class="cp" data-act="editWeb" data-k="description" data-l="Descripción comercial">${ICON.pen}Editar</button>` : t ? `<button class="cp" data-act="editDT" data-k="condiciones_requisitos" data-l="Respuesta de WhatsApp">${ICON.pen}Editar</button>` : '<button class="cp" data-act="condTpl">Armar</button>')}`; }
  openSheet(`<div class="grab"></div><h3>${FI_T[k][0]}</h3>${h}`); if (k === 'po') $('#sheet').dataset.port = o.key;
}
async function fiCopia(o, k, b) { await copyText(k === 'po' ? portT(o) : k === 'ds' ? o.desc : wrText(o)); if (b.classList.contains('cp') && document.contains(b)) { const h = b.innerHTML; b.classList.add('ya'); b.textContent = '✓ Copiado'; setTimeout(() => { b.classList.remove('ya'); b.innerHTML = h; }, 1700); } }
/* Guardar un dato: una bajada para no pisar lo recién cargado, y los textos se ponen al día igual que al contestar una pregunta
   (solo se completa lo que falta). Queda "Deshacer" unos segundos: vuelve atrás todo lo que tocó, salvo que alguien lo haya cambiado después. */
const OF_V = { price_label: (o) => o.price, description: (o) => o.desc, card_title: (o) => o.name, location: (o) => o.loc };
async function feGuarda(o, pat, of = {}) {
  let a = null, P, O, dice = [];
  const ok = await run(async () => {
    await loadAll(true); const y = S.byKey.get(o.key); if (!y) throw new Error('No encontré esta propiedad. Actualizá la pantalla.');
    const z = hClon(y); Object.assign(z.d, pat); if (of.price_label != null) z.price = of.price_label; if (of.card_title) z.name = of.card_title; if (of.location != null) z.loc = of.location;
    const s = PUB_OK.includes(o.status) ? txSync(z) : {};
    P = { ...pat, ...(s.wa ? { condiciones_requisitos: s.wa } : {}) }; O = { ...of, ...(s.ds ? { description: s.ds } : {}) };
    a = { d: Object.fromEntries(Object.keys(P).map((k) => [k, y.d[k] ?? ''])), of: Object.fromEntries(Object.keys(O).map((k) => [k, OF_V[k](y) || ''])) };
    // El valor anterior sigue escrito en un texto: no se pisa, se avisa.
    for (const [k, v] of Object.entries({ ...a.d, ...a.of })) { const g = GAPS.find((x) => x.f === k); if (!g || gVacio(v)) continue; const m = k === 'price_label' || k === 'expensas' ? (/\d[\d.]{3,}/.exec(money(v)) || [''])[0] : g.fr ? g.fr(v, y) : ''; if (m.length < 3) continue;
      const en = [[z.desc, 'la descripción'], [wrText(z), 'el WhatsApp']].filter(([t]) => normTxt(t || '').includes(normTxt(m))).map((x) => x[1]); if (en.length) dice.push(`${cap(en.join(' y '))} todavía ${en.length > 1 ? 'dicen' : 'dice'} "${m}".`); }
    if (Object.keys(P).length) await saveDetail(y, P); if (Object.keys(O).length) await saveOffer(y, O);
  }, '');
  if (!ok) return false;
  const tx = [P.condiciones_requisitos && !pat.condiciones_requisitos ? 'WhatsApp' : '', O.description ? 'descripción' : ''].filter(Boolean);
  fiUndo(dice.length ? 'Guardado. ' + dice[0] : tx.length ? `Guardado en la ficha. Se completó también: ${tx.join(' y ')}.` : 'Guardado en la ficha.', () => run(async () => {
    await loadAll(true); const y = S.byKey.get(o.key);
    if (!y || Object.keys(P).some((k) => String(y.d[k] ?? '') !== String(P[k] ?? '')) || Object.keys(O).some((k) => String(OF_V[k](y) || '') !== String(O[k] || ''))) throw new Error('Ese dato cambió de nuevo: no lo toqué.');
    if (Object.keys(a.d).length) await saveDetail(y, a.d); if (Object.keys(a.of).length) await saveOffer(y, a.of);
  }, 'Quedó como estaba'));
  return true;
}
let fuT;
function fiUndo(t, fn) {
  $('#fundo')?.remove(); clearTimeout(fuT); const e = document.createElement('div'); e.id = 'fundo'; e.className = 'zpundo'; e.setAttribute('role', 'status'); e.innerHTML = `<span>${esc(t)}</span><button type="button">Deshacer</button>`;
  e.querySelector('button').onclick = () => { e.remove(); fn(); }; document.body.appendChild(e); fuT = setTimeout(() => e.remove(), t.length > 60 ? 9000 : 6000);
}
// La hoja de un dato. Con un toque en una opción ya queda guardado. port: se abrió desde "Datos para los portales" y vuelve ahí.
function openFe(o, f) {
  const c = FE[f], cur = feV(o, f), port = $('#sheet').classList.contains('show') && $('#sheet').dataset.port;
  const fin = () => { const y = S.byKey.get(o.key); if (port && y) openFiTxt(y, 'po'); else closeSheet(); };
  let ocup = false; const guarda = async (pat, of) => { if (ocup) return; ocup = true; const nada = Object.entries(pat).every(([k, v]) => v === String(o.d[k] || '')) && Object.entries(of || {}).every(([k, v]) => v === String(OF_V[k](o) || '')); if (nada || await feGuarda(o, pat, of)) fin(); ocup = false; };
  const os = c.o ? (typeof c.o === 'function' ? c.o() : c.o).slice() : [], sel = c.multi ? new Set(cur.split(/,\s*/).filter(Boolean)) : null; if (sel) for (const x of sel) if (!os.includes(x)) os.push(x);
  const chips = (l, on, cl = '') => `<div class="fxs ${cl}">${l.map((x) => `<button type="button" class="fck ${on(x) ? 'on' : ''}" aria-pressed="${on(x)}" data-v="${esc(x)}">${esc(feT(f, x))}</button>`).join('')}</div>`;
  const G = '<button class="fsh" type="submit">Guardar</button>', inp = (v, ph, mode = '', id = 'v') => `<input class="f" name="${id}" value="${esc(v)}" placeholder="${esc(ph)}" aria-label="${esc(ph || feL(o, f))}" autocomplete="off" ${mode ? `inputmode="${mode}"` : ''}>`;
  const m2 = c.m2 && ['sup_total', 'sup_terreno', 'sup_cubierta'].filter((k) => k === f || fiGrilla(o).includes(k) || feV(o, k)), lug = f === 'lugar' || f === 'zona'; let zona = o.d.zona || '';
  const h = m2 ? m2.map((k) => `<label class="fm2"><span>${FE[k].m2}</span><input class="f" name="${k}" inputmode="decimal" value="${esc(feV(o, k).replace(/\s*m²$/, ''))}" placeholder="0" autocomplete="off"><em>m²</em></label>`).join('') + G
    : lug ? `<label class="fl">Dirección o lugar${inp(o.loc, 'Calle y número, o el complejo')}</label><p class="fl" style="margin:0">Barrio</p>${chips([...new Set([...(zona ? [zona] : []), ...ZONAS])], (x) => x === zona)}${G}`
    : f === 'nombre' ? `<textarea class="f" name="v" rows="2" aria-label="Título">${esc(o.name)}</textarea><p class="mu fsm">Se ve en la web.</p>${G}`
    : c.ta ? `<textarea class="f" name="v" rows="5" aria-label="${esc(feL(o, f))}">${esc(cur)}</textarea>${G}`
    : `${os.length ? chips(os, (x) => sel ? sel.has(x) : x === cur, c.n ? 'num' : '') : ''}${sel ? G : c.ph || c.url || !os.length ? inp(os.includes(cur) ? '' : f === 'price_label' && gVacio(cur) ? '' : cur, c.url ? 'https://…' : c.ph || '', c.num ? 'numeric' : c.url ? 'url' : '') + (c.h ? `<p class="mu fsm">${esc(c.h)}</p>` : '') + G : ''}${cur && !['price_label'].includes(f) ? '<button type="button" class="link" id="feX" style="align-self:center;min-height:40px">Dejar sin dato</button>' : ''}`;
  openSheet(`<div class="grab"></div><h3>${esc(m2 ? 'Superficie' : lug ? 'Ubicación' : feL(o, f))}</h3><form id="fef" class="fef" novalidate>${h}</form>`); if (port) $('#sheet').dataset.sub = port;
  const F = $('#fef'); if (!os.length && !lug) setTimeout(() => { const e = m2 ? F[f] : F.v; e?.focus({ preventScroll: true }); if (e?.tagName === 'INPUT') e.select(); }, 320);
  const X = $('#feX'); if (X) X.onclick = () => guarda({ [f]: '' });
  F.querySelectorAll('.fck').forEach((b) => { b.onclick = () => { const v = b.dataset.v, pinta = (on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };
    if (sel) { sel.has(v) ? sel.delete(v) : sel.add(v); return pinta(sel.has(v)); }
    F.querySelectorAll('.fck.on').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); }); pinta(true); if (lug) { zona = v; return; } guarda({ [f]: v }); }; });
  F.onsubmit = (e) => { e.preventDefault(); let v = F.v ? F.v.value.trim() : '';
    if (m2) { const p = {}; for (const k of m2) { const x = F[k].value.replace(/\s*m²?\s*$/i, '').trim(); if (x && !/\d/.test(x)) return toast('Poné solo el número.', true); if (x !== feV(o, k).replace(/\s*m²$/, '')) p[k] = x; } return guarda(p); }
    if (sel) return guarda({ [f]: os.filter((x) => sel.has(x)).join(', ') });
    if (lug) return guarda(zona !== (o.d.zona || '') ? { zona } : {}, v !== o.loc ? { location: v } : {});
    if (f === 'nombre') return v ? guarda({}, { card_title: v }) : toast('El título no puede quedar vacío.', true);
    if (f === 'price_label') { if (o.op === 'Venta' && /^[\d.,\s]+$/.test(v)) return toast('Poné si es en USD o en $.', true); return guarda({}, { price_label: v ? money(v) : 'Consultar precio' }); }
    if (os.length && !v) return fin();
    guarda({ [f]: f === 'expensas' ? money(v) : c.num ? v.replace(/^(\d+)\s*años?$/i, '$1') : v }); };
}

// Datos de la propiedad para el mensaje. Cada tipo de dato va en su renglón; los vacíos no se muestran.
function offerBits(o) {
  const d = o.d, bits = [];
  if (d.dormitorios) bits.push(/^monoamb/i.test(d.dormitorios) ? 'Monoambiente' : (d.dormitorios === '6+' ? '6 o más' : d.dormitorios) + (d.dormitorios === '1' ? ' dormitorio' : ' dormitorios'));
  if (d.banos) bits.push((d.banos === '5+' ? '5 o más' : d.banos) + (d.banos === '1' ? ' baño' : ' baños'));
  if (d.sup_cubierta) bits.push(d.sup_cubierta + ' m² cubiertos');
  return bits;
}
// "Opcional: subterránea" → "Cochera opcional: subterránea"; "Sin cochera" no se muestra.
function cocheraText(v) {
  v = String(v ?? '').trim().replace(/[.:\s]+$/, '');
  if (!v || /^(sin cochera|no tiene|no)$/i.test(v)) return '';
  const m = v.match(/^opcional\s*:?\s*(.*)$/i);
  if (m) return m[1] ? 'Cochera opcional: ' + m[1] : 'Cochera opcional';
  return /^cochera\b/i.test(v) ? v : 'Cochera: ' + v;
}
const opText = (op) => op === 'Venta' ? 'en venta' : op === 'Temporal' ? 'en alquiler temporario' : 'en alquiler';
// Precio o expensas con signo $: si el dato viene solo con números ("1.100.000") se le agrega; "USD 48.000" o "Consultar" quedan igual.
const money = (v) => { v = String(v ?? '').trim(); if (/^\d{4,}$/.test(v)) return '$' + Number(v).toLocaleString('es-AR'); return /^\d[\d.,]*(\s|$)/.test(v) ? '$' + v : v; };
// Link a la ficha en la web. Si la propiedad tiene venta y alquiler, la web tiene una ficha por operación (id~venta / id~alquiler).
// Foto de portada achicada por la web (Netlify): se usa de fondo difuminado y arriba de la Ficha.
function fotoUrl(pid, w, h) {
  const u = S.foto?.get(pid)?.url; if (!u) return '';
  return `${WEB}/.netlify/images?url=${encodeURIComponent(u)}&w=${w}${h ? `&h=${h}&fit=cover` : ''}&q=${w < 400 && !h ? 45 : 70}`;
}
// Foto grande de la Ficha: más o menos media pantalla, pedida justa para que se vea nítida.
function heroSize() {
  const d = Math.min(window.devicePixelRatio || 1, 2), h = Math.round(Math.min(Math.max(window.innerHeight * 0.43, 230), 400));
  return [Math.round(Math.min(window.innerWidth, 900) * d), Math.round(h * d)];
}
function webLink(o) {
  const ops = Object.keys((o.p && o.p.commercial_offers) || {});
  const suf = ops.length > 1 ? '~' + o.op.toLowerCase() : '';
  return `${WEB}/propiedad/${encodeURIComponent(o.pid)}${suf}`;
}
// Bloques del mensaje (cada uno va separado por una línea en blanco).
function shareBlocks(o) {
  const d = o.d, bits = offerBits(o), lab = o.op === 'Venta' ? 'Venta' : o.op === 'Temporal' ? 'Alquiler temporario' : 'Alquiler';
  const pr = money(o.price), coch = cocheraText(d.cochera);
  const hasRooms = !!(d.dormitorios || d.banos);
  return {
    precio: [`*${lab}:* ${/\d/.test(pr) ? pr : 'consultar precio'}`, d.expensas ? `*Expensas:* ${money(d.expensas)}` : ''].filter(Boolean).join('\n'),
    lugar: o.loc ? `📍 ${o.loc}` : '',
    datos: [bits.length ? `${hasRooms ? '🛏' : '📐'} ${bits.join(' · ')}` : '', d.sup_terreno ? `📐 ${d.sup_terreno} m² de terreno` : '', coch ? `🚗 ${coch}` : ''].filter(Boolean).join('\n'),
    link: `Más fotos e info:\n${webLink(o)}`,
    firma: 'Braier Propiedades',
  };
}
function shareText(o) {
  const b = shareBlocks(o);
  return [`Hola, te paso la ficha de *${o.name}*.`, b.precio, b.lugar, b.datos, b.link, b.firma].filter(Boolean).join('\n\n');
}
/* ---------- Respuesta rápida de WhatsApp Business ---------- */
// Arma, con lo que ya está cargado en la Ficha, el texto para pegar como "respuesta rápida" (título y fecha arriba, datos, precios, requisitos).
// No inventa nada: lo que no está cargado no aparece. Si no entra en el límite de WhatsApp, lo va achicando por pasos. Se puede editar antes de copiar.
const QR_MAX = 1000; // tope real de WhatsApp Business en iPhone, visto por Uriel el 30/12/2026 (cada emoji cuenta como 1)
const qrLead = (s) => String(s).replace(/^[^\p{L}\p{N}$]+/u, '').trim();
function qrSections(text) {
  const secs = []; let cur = null;
  for (const raw of String(text || '').split('\n')) {
    const body = qrLead(raw.trim()); if (!body) continue;
    const head = body.length >= 4 && /^[A-ZÁÉÍÓÚÑ0-9 ,.\-–/|()º]+$/.test(body) && /[A-ZÁÉÍÓÚÑ]{3}/.test(body);
    if (head) { cur = { h: body, items: [] }; secs.push(cur); continue; }
    if (cur) { const it = body.replace(/\s+/g, ' '); cur.items.push(it); if (/^[•\-*]|^[^\p{L}\p{N}$\s]/u.test(raw.trim())) (cur.b = cur.b || new Set()).add(it); }
  }
  return secs;
}
const qrKind = (h) => /INGRESO/.test(h) ? 'ingr' : /REQUISITOS|GARANT/.test(h) ? 'reqs' : /^CONDICIONES|^CONTRATO/.test(h) ? 'cond' : /GASTOS MENSUALES|VALORES MENSUALES|SERVICIOS/.test(h) ? 'serv' : /UNIDADES|VALORES POR UNIDAD/.test(h) ? 'unid' : '';
function qrBuild(o, lvl) {
  const d = o.d, rent = o.op !== 'Venta';
  const cs = qrSections(d.condiciones_requisitos), ds = qrSections(o.desc);
  const sec = (k, arr = cs) => arr.filter((s) => qrKind(s.h) === k).flatMap((s) => s.items);
  const all = cs.flatMap((s) => s.items);
  const cut = (t) => { t = String(t).replace(/\.$/, ''); if (lvl >= 1) t = t.split(/(?<!\b(?:Bv|Av|Sr|Sra|Dr|Dra|Ing|Lic|Esc|Dpto|Nº|Art|Pje|Gral))\.\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/)[0]; if (lvl >= 2) t = t.replace(/\s*\((?![^)]*[\d$])[^)]*\)/g, ''); return t; };
  const dd = String(d.disponible_desde || '').trim();
  const disp = !dd ? '' : /inmediat/i.test(dd) ? 'Disponible de inmediato' : 'Disponible desde ' + (/^\d/.test(dd) ? 'el ' + dd : dd.charAt(0).toLowerCase() + dd.slice(1));
  const zona = String(d.zona || '').trim() || locParts(o).filter((x) => !/\d/.test(x) && !/^c[oó]rdoba( capital)?$/i.test(x)).slice(-1)[0] || '';
  const lugar = zona ? zona + (/c[oó]rdoba/i.test(zona) ? '' : ', Córdoba') : '';
  // La propiedad: viñetas de "Características" de la descripción (sin los subtítulos sueltos); si no hay, los datos principales.
  const car = ds.find((s) => /^CARACTER/.test(s.h));
  let props = ((car && (car.b && car.b.size ? car.items.filter((t) => car.b.has(t)) : car.items)) || []).filter((t) => !/^(mascotas?|disponible)\b/i.test(t)).map(cut);
  if (!props.length) props = [...offerBits(o), d.sup_terreno ? d.sup_terreno + ' m² de terreno' : '', cocheraText(d.cochera)].filter(Boolean);
  // Servicios: de las condiciones; si no hay, de "Gastos mensuales" de la descripción.
  const svc = [], notes = [];
  const isGas = (t) => /\bgas\b|el[eé]ctric/i.test(t) && !/epec|ecogas|^gastos/i.test(t);
  const gasIt = all.filter(isGas);
  let sv = sec('serv').filter((t) => !/^(alquiler|expensas|precio)/i.test(t));
  if (!sv.some((t) => /\$/.test(t))) sv = [...sv, ...sec('serv', ds).filter((t) => !/^(alquiler|expensas|precio)/i.test(t))];
  for (const t0 of sv) {
    const t = cut(t0);
    if (isGas(t0)) continue;
    if (/\$/.test(t)) svc.push(t.replace(/:\s*/, ' ').replace(/^./, (c) => c.toLowerCase()));
    else if (lvl < 3 && t.length <= 70) notes.push(t);
  }
  const sn = all.find((t) => /^servicios?\s*:/i.test(t));
  if (sn && lvl < 3) notes.push(cut(sn.replace(/^servicios?\s*:\s*/i, '')));
  if (lvl >= 2) props = props.filter((x) => !/consultar/i.test(x));
  const N = lvl >= 4 ? 3 : lvl >= 3 ? 5 : lvl >= 2 ? 7 : lvl >= 1 ? 9 : 12;
  if (props.length > N) { const key = [/cochera|garage/i, /ba[ñn]o/i, /terraza|patio|jard[ií]n|balc[oó]n|pileta|parrilla/i].map((re) => props.findIndex((t) => re.test(t))).filter((i, k, a) => i >= 0 && a.indexOf(i) === k); const keep = new Set([...key, ...props.map((_, i) => i).filter((i) => !key.includes(i)).slice(0, N - key.length)]); props = props.filter((_, i) => keep.has(i)); }
  if (rent && (isViv(o) || !gVacio(d.mascotas))) {
    const mi = all.find((t) => /^mascotas?\s*:/i.test(t));
    let m = mi ? mi.replace(/^mascotas?\s*:\s*/i, '') : String(d.mascotas || 'Consultar');
    m = cut(m); if (/^consultar/i.test(m)) m = m.charAt(0).toLowerCase() + m.slice(1);
    props.push('Mascotas: ' + m);
  }
  const expLine = all.find((t) => /^expensas/i.test(t)) || '';
  let exp = d.expensas ? money(d.expensas).replace(/\s*\(aprox\.?\)/i, ' aprox.') : '';
  if (exp && !/aprox/i.test(exp) && /aprox/i.test(expLine)) exp = 'aprox. ' + exp;
  const inc = /\((incluyen[^)]*)\)/i.exec(expLine); if (exp && inc && lvl < 2) exp += ' (' + inc[1] + ')';
  const lst = (a, max) => a.slice(0, max).map((t) => '• ' + t).join('\n');
  const lim = lvl >= 4 ? 3 : lvl >= 3 ? 4 : 99;
  let reqs = [...sec('reqs'), ...sec('cond')].filter((t) => !/^mascotas?\b/i.test(t) && !gasIt.includes(t)).map(cut);
  if (!reqs.length) reqs = [d.requisitos, [d.contrato && (/convenir/i.test(d.contrato) ? 'Contrato: plazo a convenir' : 'Contrato de ' + wrLow(d.contrato)), d.ajuste && (d.contrato ? 'ajuste ' : 'Ajuste ') + wrLow(d.ajuste)].filter(Boolean).join(', ')].filter(Boolean).map(cut);
  let ingr = sec('ingr').filter((t) => !/^mascotas?\b/i.test(t) && !gasIt.includes(t)).map(cut);
  if (!ingr.length && d.gastos_ingreso) ingr = [cut(d.gastos_ingreso)];
  // Varias unidades (ej. un edificio con deptos de distinto precio)
  const un = [...sec('unid'), ...(sec('unid').length ? [] : sec('unid', ds))].map((t) => String(t).replace(/\.$/, ''));
  const pr = money(o.price);
  const blocks = [
    [`🏢 *${String(o.name).replace(/\s+/g, ' ').trim()}*`, disp ? `📅 *${disp}*` : '', lugar ? `📍 ${lugar}` : ''].filter(Boolean).join('\n'),
    props.length ? '*La propiedad*\n' + lst(props, 99) : '',
    un.length ? '*Unidades disponibles*\n' + lst(un, 99) : '',
    [`💵 *${rent ? (o.op === 'Temporal' ? 'Alquiler temporario' : 'Alquiler') : 'Precio de venta'}:* ${/\d/.test(pr) ? pr : 'consultar'}`, exp ? `🧾 *Expensas:* ${exp}` : '',
      svc.length || notes.length ? `💧 *Servicios:* ${[svc.join('; '), ...notes].filter(Boolean).join('. ')}.` : '',
      gasIt.length ? `🔥 *Gas:* ${gasIt.map((t) => { if (lvl >= 2) t = t.replace(/\s*\((?![^)]*[\d$])[^)]*\)/g, ''); t = t.replace(/^gas\s+/i, '').replace(/^factibilidad de gas natural:\s*/i, '').replace(/\.$/, ''); return t.charAt(0).toUpperCase() + t.slice(1); }).join('. ')}.` : ''].filter(Boolean).join('\n'),
  ];
  if (rent) {
    if (reqs.length) blocks.push('📑 *Requisitos*\n' + lst(reqs, lim));
    if (ingr.length) blocks.push('💰 *Para ingresar*\n' + lst(ingr, lim));
  } else {
    const skip = /^(CARACTER|COCHERA|AMBIENTES|SUPERFICIE|UNIDADES)/;
    const oth = cs.filter((x) => !skip.test(x.h)).flatMap((x) => x.items).filter((t) => !/^(precio|expensas)/i.test(t) && !gasIt.includes(t)).map(cut).filter((t) => !props.some((q) => normTxt(q) === normTxt(t)));
    if (oth.length) blocks.push('📑 *Condiciones*\n' + lst(oth, lim));
  }
  blocks.push(rent ? 'Si cumplís con los requisitos, coordinamos una visita.' : 'Si te interesa, coordinamos una visita.');
  return blocks.filter(Boolean).join('\n\n');
}
function qrText(o) {
  let t = '';
  for (let lvl = 0; lvl <= 4; lvl++) { t = qrBuild(o, lvl); if (wrLen(t) <= QR_MAX) break; }
  return t;
}
/* ---------- Respuestas rápidas de WhatsApp Business: control de qué texto está completo, revisado y cargado en el celular ----------
   El texto es el mismo de la Ficha ("Respuesta para clientes"). Acá se guarda solo el atajo, si ya se revisó y qué texto exacto se cargó en WhatsApp:
   si después cambia el precio o lo que sea, la app avisa que hay que actualizarla allá. */
const WR_MAX = 50; // tope de respuestas rápidas de WhatsApp Business
const WR_Q = { falta: { n: 'Falta', c: 'r', e: '🔴' }, inc: { n: 'Incompleta', c: 'y', e: '🟡' }, ok: { n: 'Completa', c: 'v', e: '🟢' } };
const WR_P = { falta: { n: 'Sin texto' }, revisar: { n: 'Por revisar' }, lista: { n: 'Lista para copiar' }, cargada: { n: 'En WhatsApp' }, cambio: { n: 'Cambió: actualizar en WhatsApp' } };
const wrText = (o) => String(o.d.condiciones_requisitos || '').trim();
const wrLen = (t) => [...String(t)].length;
const wrRow = (o) => S.wr.get(o.key) || {};
// Qué le falta al texto para que un cliente no tenga que volver a preguntar. Cada cosa lleva su clave (k): con eso se busca o se arma la pregunta.
const WR_K = [[/requisit|garant/i, 'requisitos'], [/contrato/i, 'contrato'], [/ajuste|actualizaci/i, 'ajuste'], [/para ingresar|gastos de ingreso/i, 'ingreso'], [/escritura/i, 'escritura'], [/^expensas/i, 'expensas'], [/forma de pago/i, 'pago'], [/^servicios/i, 'serv']];
const wrRows = (o) => S.pregBy.get(o.key) || [];
const wrGapF = (k) => GAPS.find((g) => g.k === k);
const wrVacio = (o, k) => { const g = wrGapF(k); return g && g.f ? gVacio(g.w === 'o' ? o.price : o.d[g.f]) || (k === 'contrato' && /consultar/i.test(o.d.contrato || '')) : true; };
const WR_KEEP = 'Se deja en consultar';
const wrDejado = (o, preg) => wrRows(o).some((r) => r.pregunta === preg && r.estado !== 'pendiente' && /oculto a prop|no se publica|se deja en consultar|est[aá] bien as[ií]/i.test(r.respuesta || ''));
const wrLineaQ = (l) => `La respuesta de WhatsApp dice "${cap(l)}: consultar". ¿Qué le decimos al cliente?`;
const wrDiaQ = (o) => gVacio(o.d.disponible_desde) ? '¿Qué día exacto se puede entrar?' : `La respuesta de WhatsApp dice "${String(o.d.disponible_desde || '').toLowerCase()}, día exacto a confirmar". ¿Ya se sabe?`;
function wrAudit(o) {
  const t = wrText(o); if (t.length < 40) return { st: 'falta', l: [], note: '' };
  const l = [], add = (k, x, m) => { if (!l.some((y) => y.t === x)) l.push({ k, t: x, ...m }); }, has = (re) => re.test(t), rent = o.op === 'Alquiler', viv = isViv(o); let note = '';
  const pl = t.split('\n').find((x) => /^💵/.test(x)) || t.split('\n').find((x) => /precio|alquiler:/i.test(x)) || '';
  if (!/\d/.test(pl)) { if (gVacio(o.price) && wrDejado(o, wrGapF('precio').q(o))) note = 'El precio está en "consultar" a propósito.'; else add('precio', 'precio'); }
  if (o.op !== 'Temporal' && !has(/expensas/i)) add('expensas', 'expensas');
  if (!has(/^📍/m)) add('ubicacion', 'ubicación');
  if (rent) {
    if (o.status !== 'Reservada' && !has(/^📅|disponible/im)) add('fecha', 'desde cuándo se puede entrar');
    if (!has(/garant|requisito|condiciones/i)) add('requisitos', 'requisitos');
    if (!has(/contrato/i)) add('contrato', 'contrato');
    else if (!has(/ajust|actualizaci/i) && !has(/contrato[^\n]*consultar/i)) add('ajuste', 'cada cuánto se ajusta');
    if (!has(/gesti[oó]n|para ingresar/i)) add('ingreso', 'gastos de ingreso');
  }
  if (o.op === 'Venta' && !has(/escritura|boleto/i)) add('escritura', 'escritura');
  if (o.op === 'Temporal' && !has(/noches/i)) add('estadia', 'estadía mínima');
  // Renglones que quedaron en "consultar" o "a confirmar" (mascotas no cuenta: ahí "consultar" está bien).
  for (const raw of t.split('\n')) {
    const x = raw.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\*/g, '').trim(); if (!x || raw === pl || /^mascotas/i.test(x)) continue;
    if (!/a confirmar/i.test(x) && !/consultar/i.test(x.replace(/\([^)]*\)/g, ''))) continue;
    if (/^disponible/i.test(x)) { if (!wrDejado(o, wrDiaQ(o))) add('dia', 'día exacto de ingreso', { raw }); continue; }
    const m = /(?:^|[.;,]\s*)([^:.;(]{3,45}):\s*(?:a confirmar|consultar)/i.exec(x) || /^([^:]{3,55}):/.exec(x), pc = /\(([^)]*)\ba confirmar[^)]*\)/i.exec(x);
    let lab = (/garant/i.test(x) ? 'requisitos' : pc ? pc[1].replace(/[,\s]+$/, '') : m ? m[1] : short(x, 42)).trim(); lab = lab.charAt(0).toLowerCase() + lab.slice(1);
    if (wrDejado(o, wrLineaQ(lab))) continue;
    // Si ese dato tiene su lugar en la ficha y está vacío, se pregunta como siempre; si no, se pregunta por el renglón.
    const ks = WR_K.filter(([re, k]) => re.test(lab) && wrGapF(k).app(o) && (k === 'escritura' ? !/forma de pago,/i.test(lab) : wrVacio(o, k)));
    if (ks.length) for (const [, k] of ks) { if (!l.some((y) => y.k === k)) add(k, wrGapF(k).n, { raw }); } else add('linea', lab, { raw });
  }
  // Lo que tiene que decir según el tipo de propiedad (catálogo). Si el texto ya está casi en el límite de WhatsApp, solo lo básico.
  for (const g of GAPS) if (g.wa && g.app(o) && (g.pr === 1 || wrLen(t) < QR_MAX - 60) && !l.some((y) => y.k === g.k) && !txIn(g, t) && !gCerrado(o, g)) add(g.k, g.n);
  if (/^•\s*mascotas:\s*consultar\s*$/im.test(t) && !gVacio(o.d.mascotas)) add('mascotas', 'mascotas (ya está en la ficha)');
  for (const w of numCheck(o)) if (!wrDejado(o, w.q) && !S.preg.some((r) => r.estado !== 'pendiente' && wrMatch({ k: 'num', w }, r) && String(r.respuesta).includes(pqMiles(w.n[0])))) add('num', 'revisar: ' + w.s.charAt(0).toLowerCase() + w.s.slice(1), { w });
  if (wrLen(t) > QR_MAX) add('largo', 'es muy larga');
  for (const r of wrRows(o)) if (r.created_by !== 'app' && (r.estado === 'pendiente' || (r.estado === 'respondida' && r.respuesta !== 'No sé'))) { const te = pqTemas(r.pregunta);
    if (te.length && te.every((x) => ['dorm', 'banos', 'cochera', 'antig'].includes(x[0]))) continue; // datos generales: no frenan la respuesta
    if (r.estado === 'respondida' && wrYaEsta(t, r.respuesta)) continue; // ya quedó en el texto al contestar
    if (!l.some((i) => wrMatch(i, r))) add('duda', te.length === 1 && te[0][0] !== 'stock' ? 'confirmar ' + ({ fecha: 'fecha de ingreso', precio: /gesti[oó]n/i.test(r.pregunta) ? 'gestión' : 'precio' }[te[0][0]] || te[0][0]) : 'confirmar un dato', { r }); }
  return { st: l.length ? 'inc' : 'ok', l, note };
}
const wrYaEsta = (t, resp) => { const u = /^(?:(?:aprox(?:imadamente)?|unos|son)\.?\s*)?([\d.,]+)\s*(m²|m2|años|dormitorios?|baños?)\.?$/i.exec(String(resp || '').trim()); if (u) return new RegExp('(?<![\\d.,])' + u[1].replace(/[.,]/g, '\\$&') + '\\s*' + (/^m/i.test(u[2]) ? 'm[²2]' : u[2]), 'i').test(t);
  const m = /(?:USD\s?|\$)\s?([\d.]{3,})/.exec(resp || ''); return m ? t.includes(m[1]) : /^no paga/i.test(resp || '') && /expensas:\*?\s*no paga/i.test(t); };
const wrMiss = (o, k) => { const a = wrAudit(o); return a.st === 'falta' || a.l.some((i) => i.k === k); };
// ¿Esta pregunta de Claude habla de esto que falta? (por tema o por las palabras del renglón)
function wrMatch(i, r) {
  if (i.r) return i.r === r;
  if (i.k === 'num') return i.w.n.every((n) => String(r.pregunta).includes(pqMiles(n)));
  const te = pqTemas(r.pregunta).map((x) => x[0]); if (te.includes(i.k)) return i.k !== 'precio' || !/gesti[oó]n/i.test(r.pregunta);
  if (i.k === 'dia') return te.includes('fecha');
  if (i.k === 'linea' && /requisit|garant/i.test(i.t)) return te.includes('requisitos');
  if (i.k !== 'linea' && i.k !== 'escritura' && i.k !== 'ingreso') return false;
  const p = normTxt(r.pregunta), ws = normTxt(i.t === 'gastos de ingreso' ? 'gestion' : i.t).split(/[^a-z]+/).filter((w) => w.length > 4 && !/^(ingreso|actual|contrato|informes|impuestos)$/.test(w));
  return ws.some((w) => p.includes(w) || (w === 'servicios' && /rentas|municipal/.test(p)));
}
// Preguntas que no salen del catálogo: renglones sueltos en "consultar", día exacto y números que no cierran.
function wrExtras(o, todo) {
  if (!PUB_OK.includes(o.status) || o.p.catalog_archived) return [];
  const rows = wrRows(o), out = [], keep = { t: WR_KEEP, keep: true };
  const cl = S.preg.filter((r) => r.created_by !== 'app' && r.property_id === o.pid && (r.estado === 'pendiente' || (r.estado === 'respondida' && r.respuesta !== 'No sé')));
  const push = (k, pregunta, os, pr, patch, f) => {
    // Si el renglón sigue en "consultar" aunque la respuesta ya se haya aplicado ("Tengo que averiguar"), se vuelve a preguntar.
    if (rows.some((r) => r.pregunta === pregunta && r.estado !== 'pendiente' && (hVale(r) || !todo && Date.now() - new Date(r.respondida_at || r.created_at) < 7 * 864e5))) return;
    out.push({ id: 'gap~' + k + '~' + o.key, gap: { k, f, q: () => pregunta, patch, miss: (y) => wrExtras(y, true).some((z) => z.pregunta === pregunta) }, also: [], property_id: o.pid, operation: o.op, pregunta, os, pri: pqPri(o, pr), use: 'Para WhatsApp' }); };
  wrAudit(o).l.forEach((i) => {
    if (i.k === 'num') { if (S.preg.some((r) => r.created_by !== 'app' && (r.estado === 'pendiente' || hVale(r)) && wrMatch(i, r))) return;
      push('num-' + i.w.k, i.w.q, [{ t: 'Corregir a ' + fmtARS(i.w.n[1]), v: 'ok' }, { t: `${fmtARS(i.w.n[0])} está bien así` }], 1, (y) => { const w = numCheck(y).find((z) => z.q === i.w.q), L = wrText(y).split('\n'), j = w ? L.findIndex((x) => x === w.line) : -1; if (j < 0) return null; L[j] = L[j].replace(pqMiles(w.n[0]), pqMiles(w.n[1])); return L.join('\n'); }); return; }
    if (cl.some((r) => wrMatch(i, r))) return;
    if (i.k === 'dia') { const m = String(o.d.disponible_desde || '').toLowerCase(); if (!/^[a-z]+ \d{4}$/.test(m)) return;
      push('dia', wrDiaQ(o), [{ t: 'Ya, de inmediato', v: 'Inmediato' }, ...ops(`Principios de ${m}`, `Mediados de ${m}`, `Fines de ${m}`), { t: 'Otra fecha', txt: true, save: true }, { t: 'Todavía no: ' + WR_KEEP.toLowerCase(), keep: true }], 2, (y, v) => wrPatch(y, 'fecha', v), 'disponible_desde'); return; }
    if (i.k !== 'linea') return;
    const plata = /gesti[oó]n|renta|dep[oó]sito|expensas|escriban|sellado|importe/i.test(i.t);
    push('linea-' + normTxt(i.t).replace(/[^a-z0-9]+/g, '-'), wrLineaQ(i.t), [...(plata ? [{ t: 'Poner el monto', num: '$', fmt: (n) => '$' + pqMiles(n) }] : []), ...(/gas natural/i.test(i.t) ? ops('Sí tiene', 'No tiene') : []), { t: 'Contarlo', txt: true }, keep], plata ? 1 : 2, (y, v) => wrLinea(y, i.t, v.replace(/^Sí tiene$/, 'sí').replace(/^No tiene$/, 'no tiene')));
  });
  return out;
}
// Cada cosa que falta, con lo que la resuelve: una pregunta, un dato que ya está en la ficha, o una respuesta en camino.
function wrFalta(o) {
  const a = wrAudit(o), qs = pqOf(o, true), rows = wrRows(o);
  if (a.st === 'falta') return qs.filter(qWa).map((q) => ({ k: q.id, t: '', q, est: 'preg' }));
  return a.l.map((i) => {
    const cl = i.r || S.preg.find((r) => r.created_by !== 'app' && r.estado !== 'aplicada' && (r.property_id === o.pid || i.k === 'num') && wrMatch(i, r));
    if (cl) return { ...i, est: cl.estado === 'pendiente' ? 'preg' : cl.respuesta === 'No sé' ? 'nose' : 'resp', q: cl.estado === 'pendiente' ? pqDeco(cl, S.byKey.get(pqKey(cl)) || o) : null };
    const g = wrGapF(i.k), fr = g && g.re ? txVal(o, g) : ''; if (g && (g.f ? !wrVacio(o, i.k) : fr)) { const v = !g.f ? fr : g.w === 'o' ? o.price : o.d[g.f]; return { ...i, est: 'ficha', v, ok: !!wrPatch(o, i.k, g.f ? v : '', fr) }; }
    const id = i.k === 'num' ? 'num-' + i.w.k : i.k === 'linea' ? 'linea-' + normTxt(i.t).replace(/[^a-z0-9]+/g, '-') : i.k, q = qs.find((x) => x.gap && x.gap.k === id);
    if (q) return { ...i, est: 'preg', q };
    const preg = i.k === 'num' ? i.w.q : i.k === 'linea' ? wrLineaQ(i.t) : i.k === 'dia' ? wrDiaQ(o) : g ? g.q(o) : '', r = rows.find((x) => x.pregunta === preg && x.estado !== 'pendiente');
    return { ...i, est: r ? (r.respuesta === 'No sé' ? 'nose' : hVale(r) ? 'resp' : 'man') : 'man' };
  });
}
/* Pasa un dato al texto sin tocar el resto. Solo casos claros (completa un "consultar" o agrega el renglón que falta); si no, devuelve null y lo redacta Claude. */
const wrFin = (o, L) => { const t = (Array.isArray(L) ? L.join('\n') : L).trim(); return t !== wrText(o) && wrLen(t) <= QR_MAX ? t : null; };
const wrLow = (v) => { v = String(v).trim().replace(/\.$/, ''); return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v; };
function wrLinea(o, lab, v) {
  const L = wrText(o).split('\n'), e = lab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp('(' + e + ':\\*?\\s*)(?:a confirmar|consultar(?: importes?| medida)?)', 'i'), j = L.findIndex((x) => re.test(x));
  if (j < 0) return null; L[j] = L[j].replace(re, (_, p) => p + wrLow(v)); return wrFin(o, L);
}
function wrPatch(o, k, v, fr) {
  const t = wrText(o), g = wrGapF(k); v = String(v || '').trim(); if (fr == null) fr = g && g.fr && v ? g.fr(v, o) : ''; if (t.length < 40 || !(v || fr) || /consultar/i.test(v + fr) || v.length > 90 || fr.length > 90) return null;
  const L = t.split('\n'), idx = (re) => L.findIndex((x) => re.test(x)), CON = /:\*?\s*consultar/i, out = () => wrFin(o, L);
  const set = (j, x) => { L[j] = L[j].replace(/consultar/i, () => x); return out(); };
  // Un renglón suelto que pasa a ser bloque: queda separado del que sigue.
  const exp = (j, ...x) => { L.splice(j, 1, ...(j && L[j - 1].trim() ? [''] : []), ...x, ...(L[j + 1] && L[j + 1].trim() ? [''] : [])); return out(); };
  // Bloque con título (📑, 💰): si está, agrega la viñeta al final; si no, lo crea antes del cierre.
  const bullet = (re, head, txt) => { let j = idx(re); if (j >= 0) { while (L[j + 1] && L[j + 1].trim()) j++; L.splice(j + 1, 0, '• ' + txt); } else { const p = /^📑/u.test(head) ? idx(/^💰/u) : -1; L.splice(p >= 0 ? p : L.length - 1, 0, head, '• ' + txt, ''); } return out(); };
  // Viñeta en "La propiedad": dormitorios, baños y m² arriba; lo demás al final, antes de mascotas. Si el bloque no está, se crea.
  const prop = (txt) => {
    if (!txt) return null; let j = idx(/^\*(La propiedad|La casa|El terreno)\*/);
    if (j < 0) { const u = idx(/^📍/u), p = u >= 0 ? u + 1 : idx(/^💵/u); if (p < 0) return null; L.splice(p, 0, '', '*La propiedad*', '• ' + txt, ...(L[p] && L[p].trim() ? [''] : [])); return out(); }
    let e = j; while (L[e + 1] && L[e + 1].trim()) e++;
    const at = (re) => { const i = L.findIndex((x, n) => n > j && n <= e && re.test(x)); return i; }, d = at(/dormitorio|monoambiente/i), b = at(/ba[ñn]o/i);
    if (k === 'dorm') { if (/^• \d+ baños?$/.test(L[j + 1] || '')) L[j + 1] = '• ' + txt + ' y ' + L[j + 1].slice(2); else L.splice(j + 1, 0, '• ' + txt); }
    else if (k === 'banos') { if (d >= 0 && /^• (\d+ dormitorios?|monoambiente)$/i.test(L[d])) L[d] += ' y ' + txt; else L.splice(d >= 0 ? d + 1 : j + 1, 0, '• ' + txt); }
    else if (k === 'm2' || k === 'terreno') L.splice(Math.max(d, b, j) + 1, 0, '• ' + txt);
    else { const m = at(/^•\s*mascotas/i); L.splice(m >= 0 ? m : e + 1, 0, '• ' + txt); }
    return out();
  };
  const iP = idx(/^💵/);
  switch (k) {
    case 'precio': return iP >= 0 && !/\d/.test(L[iP]) && /consultar/i.test(L[iP]) ? set(iP, v) : null;
    case 'expensas': { const j = idx(/expensas/i), x = /^no paga/i.test(v) ? 'no paga' : money(v); if (j >= 0) return /^🧾/u.test(L[j]) && CON.test(L[j]) ? set(j, x) : null; if (iP < 0) return null; L.splice(iP + 1, 0, '🧾 *Expensas:* ' + x); return out(); }
    case 'fecha': { const x = '📅 *' + (/inmediat/i.test(v) ? 'Disponible de inmediato' : 'Disponible desde ' + (/^\d/.test(v) ? 'el ' + v : wrLow(v))) + '*', j = idx(/disponible/i); if (j >= 0 && !/^📅/u.test(L[j])) return null; if (j >= 0) L[j] = x; else L.splice(1, 0, x); return out(); }
    case 'mascotas': { const j = idx(/^•\s*mascotas:\s*consultar/i); return j >= 0 ? set(j, wrLow(v)) : null; }
    case 'requisitos': { let j = idx(/^📑 \*Requisitos[^*]*\*\s*consultar/iu); if (j >= 0) { const c = /contrato/i.test(L[j]); return exp(j, '📑 *Requisitos*', '• ' + v, ...(c ? ['• Contrato: consultar'] : [])); } j = idx(/^•\s*Requisitos:\s*consultar/i); if (j >= 0) { L[j] = '• ' + v; return out(); } return idx(/garant|requisito/i) >= 0 ? null : bullet(/^📑/u, '📑 *Requisitos*', v); }
    case 'contrato': { const aj = o.d.ajuste && !gVacio(o.d.ajuste) ? ', ajuste ' + wrLow(o.d.ajuste) : '', x = (/convenir/i.test(v) ? 'Contrato: plazo a convenir' : 'Contrato de ' + wrLow(v)) + aj, j = idx(/^•\s*(?:Duración del )?contrato(?: y (?:actualización|ajuste))?:\s*(consultar|a confirmar)/i); if (j >= 0) { L[j] = '• ' + x; return out(); } if (idx(/^📑 \*Requisitos[^*]*\*\s*consultar/iu) >= 0) { return exp(idx(/^📑/u), '📑 *Requisitos*', '• Requisitos: consultar', '• ' + x); } return idx(/contrato/i) >= 0 ? null : bullet(/^📑/u, '📑 *Requisitos*', x); }
    case 'ajuste': { const j = idx(/^•\s*Contrato de (?!.*ajust)/i); if (j < 0 || /ajust|actualiz/i.test(t)) return null; L[j] = L[j].replace(/\.?\s*$/, '') + ', ajuste ' + wrLow(v); return out(); }
    case 'ingreso': { const j = idx(/^💰[^\n]*consultar/u); if (j >= 0) return exp(j, '💰 *Para ingresar*', '• ' + v); return idx(/para ingresar|gesti[oó]n/i) >= 0 ? null : bullet(/^💰/u, '💰 *Para ingresar*', v); }
    case 'escritura': { v = fr || v; let j = idx(/^📑 \*Escritura y forma de pago:\*\s*consultar/iu); if (j >= 0) return exp(j, '📑 *Condiciones*', '• ' + v, '• Forma de pago: consultar');
      j = idx(/^•\s*Escritura(?: y (forma de pago|planos))?:\s*consultar/i); if (j >= 0) { const m = /y (forma de pago|planos)/i.exec(L[j]); L.splice(j, 1, '• ' + v, ...(m ? ['• ' + cap(m[1]) + ': consultar'] : [])); return out(); } return idx(/escritura|boleto/i) >= 0 ? null : bullet(/^📑/u, '📑 *Condiciones*', v); }
    case 'estadia': if (iP < 0) return null; L.splice(iP + 1, 0, '🗓️ *Estadía mínima:* ' + v); return out();
    case 'serv': { const j = idx(/^💧[^\n]*consultar/iu), x = '💧 *Servicios a cargo del inquilino:* ' + wrLow(fr) + '.'; if (j >= 0) { L[j] = x; return out(); } if (iP < 0) return null; const e = idx(/^🧾/u); L.splice((e >= 0 ? e : iP) + 1, 0, x); return out(); }
    case 'pago': { const x = /forma de pago/i.test(fr) ? fr : 'Forma de pago: ' + wrLow(fr); let j = idx(/^•\s*Forma de pago:\s*consultar/i); if (j >= 0) { L[j] = '• ' + x; return out(); }
      j = idx(/^•\s*Forma de pago, [^:]*:\s*consultar/i); if (j >= 0) { const r = L[j].replace(/^•\s*Forma de pago, /i, ''); L.splice(j, 1, '• ' + x, '• ' + cap(r)); return out(); }
      if (idx(/^📑 \*Escritura y forma de pago/iu) >= 0) return exp(idx(/^📑/u), '📑 *Condiciones*', '• Escritura: consultar', '• ' + x); return bullet(/^📑/u, '📑 *Condiciones*', x); }
    default: return g && g.re && !txIn(g, t) ? prop(fr) : null;
  }
}
// Respuesta de un toque a una pregunta de Claude: qué se puede guardar en el momento sin riesgo de interpretar mal.
function wrDeClaude(o, q, resp) {
  const i = wrAudit(o).l.find((x) => !x.r && wrMatch(x, q)); if (!i || i.t === undefined) return null;
  const m = /^(?:[^:$]*:\s*)?((?:USD\s?|\$)\s?[\d.]+)$/.exec(resp), monto = m ? m[1] : '', no = /^No paga expensas|^No paga$/i.test(resp);
  if (i.k === 'expensas' && gVacio(o.d.expensas) && (no || (/^Sí paga/i.test(resp) && monto))) { const v = no ? 'No paga' : monto, t = wrPatch(o, 'expensas', v); return { expensas: v, ...(t ? { condiciones_requisitos: t } : {}) }; }
  if (i.k === 'linea' && monto) { const t = wrLinea(o, i.t, monto); return t ? { condiciones_requisitos: t } : null; }
  return null;
}
function wrPaso(o) {
  const t = wrText(o), r = wrRow(o);
  if (r.cargada_at) return t === String(r.cargada_texto || '').trim() ? 'cargada' : 'cambio';
  if (t.length < 40) return 'falta';
  return r.revisada_at && t === String(r.revisada_texto || '').trim() ? 'lista' : 'revisar';
}
// Atajo para escribir en WhatsApp: "/tamar15". Hasta 25 letras, sin espacios.
function wrAtajo(o) {
  if (wrRow(o).atajo) return wrRow(o).atajo;
  const mk = (x) => {
    const w = normTxt(x.name).split('·').map((y) => y.trim()), head = w[0], place = w.slice(1).join(' ') || head;
    const out = place.replace(/\b(complejo|housing|parque|industrial|barrio|casa|de|del|la|las|los|el|av|bv|en)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, '');
    const u = w.length > 1 ? (/\bph\s?\d+/.exec(head) || /\b\d+\s?\.?º?\s?[a-z]?\b(?!\s*dormi)/.exec(head.replace(/\d+\s+dormitorios?/g, '').replace(/\(.*\)/, '')) || [''])[0].replace(/[^a-z0-9]/g, '') : '';
    const two = pubOffers().some((y) => y.pid === x.pid && y.op !== x.op), suf = two ? (x.op === 'Venta' ? 'venta' : x.op === 'Temporal' ? 'temp' : 'alq') : '';
    return (out + u).slice(0, 24 - suf.length) + suf;
  };
  const a = mk(o), same = pubOffers().filter((x) => mk(x) === a), i = same.indexOf(o);
  return '/' + (i > 0 ? a.slice(0, 23) + (i + 1) : a);
}
// Primero las propiedades por las que más preguntan.
const wrList = () => pubOffers().map((o) => ({ o, n: clientsOf(o).length })).sort((a, b) => (a.o.status === 'Reservada') - (b.o.status === 'Reservada') || b.n - a.n || a.o.name.localeCompare(b.o.name, 'es')).map((x) => x.o);
const wrHref = (o) => '#rapidas/' + encodeURIComponent(o.key);
const wrHtml = (t) => esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
const wrBadges = (o, a = wrAudit(o)) => { const p = wrPaso(o); return `<span class="wrq ${WR_Q[a.st].c}">${WR_Q[a.st].n}</span>${p === 'falta' ? '' : `<span class="wrp ${p}">${p === 'cargada' ? '✓ ' : ''}${WR_P[p].n}</span>`}`; };
// En la lista: qué falta, lo urgente primero y en rojo.
function wrResumen(o, a) {
  if (a.st !== 'inc') return a.note ? `<p class="mu wrnote">${esc(a.note)}</p>` : '';
  const l = wrFalta(o).sort((x, y) => (x.q?.pri || 4) - (y.q?.pri || 4)), en = l.filter((x) => x.est === 'resp'), f = l.filter((x) => x.est !== 'resp');
  return (f.length ? `<p class="wrf">Falta: ${f.map((x) => x.q?.pri === 1 ? `<b>${esc(x.t)}</b>` : esc(x.t)).join(', ')}</p>` : '') + (en.length ? `<p class="wrf ok">Ya contestada: ${esc(en.map((x) => x.t).join(', '))}. Se pasa al texto en la próxima pasada.</p>` : '');
}
// En el detalle: las mismas preguntas de Inicio, para contestarlas ahí con un toque.
function wrCompletar(o) {
  const l = wrFalta(o); if (!l.length) return '';
  const seen = new Set(), qs = l.filter((x) => x.q && !seen.has(x.q.id) && seen.add(x.q.id)).map((x) => x.q).sort((a, b) => a.pri - b.pri), all = S.pqOpen.has('w|' + o.key);
  const fi = l.filter((x) => x.est === 'ficha' && x.ok), ln = (c, t) => `<p class="wrf ${c}">${t}</p>`;
  const otros = l.filter((x) => !x.q && !fi.includes(x)).map((x) => x.est === 'resp' ? ln('ok', `✓ ${esc(cap(x.t))}: ya contestada, se pasa al texto en la próxima pasada.`) : x.est === 'nose' ? ln('', `${esc(cap(x.t))}: contestaron "No sé".`) : ln('', `${esc(cap(x.t))}: se completa con Editar o Pedir un cambio.`)).join('');
  return `<div class="g pregbox wrfal"><p class="lbl">Para completarla</p>
    ${fi.length ? `<div class="wrfi">${ln('ok', `Ya está cargado: ${esc(fi.map((x) => x.t).join(', '))}.`)}<button class="btn2" data-act="wrFill" data-k="${esc(o.key)}">Pasarlo a los textos</button></div>` : ''}
    ${(all ? qs : qs.slice(0, 3)).map((q) => pqCard(q, { name: false, pill: true })).join('')}${!all && qs.length > 3 ? `<button class="scall" data-act="pqOpen" data-v="w|${esc(o.key)}">Ver las ${qs.length} ›</button>` : ''}${otros}</div>`;
}
// Renglón en Inicio y en Preguntas: cómo vienen las respuestas de WhatsApp.
function wrInicio() {
  const l = pubOffers(); if (!l.length) return '';
  const ok = l.filter((o) => wrAudit(o).st === 'ok').length, ch = S.wrOk ? l.filter((o) => wrPaso(o) === 'cambio').length : 0;
  return `<a class="wrini" href="#rapidas">${ICON.wa}<span><b>${ok} de ${l.length}</b> respuestas de WhatsApp completas${ch ? `<em>${ch} para actualizar allá</em>` : ''}</span>${ICON.next}</a>`;
}
function vRapidas() {
  top('Respuestas rápidas', 'WhatsApp Business');
  if (!S.wrOk) { $('#main').innerHTML = `<div class="view"><div class="fpanel">${segProps('rapidas')}</div><p class="empty">No se pudieron cargar las respuestas rápidas. Probá de nuevo en un rato.</p></div>`; return; }
  const F = S.wrF, all = wrList().map((o) => ({ o, a: wrAudit(o), p: wrPaso(o) }));
  const nq = (k) => all.filter((x) => x.a.st === k).length, np = (k) => all.filter((x) => x.p === k).length;
  const viejas = [...S.wr.values()].filter((r) => r.cargada_at && !all.some((x) => x.o.key === r.property_id + '|' + r.operation));
  const enWa = np('cargada') + np('cambio') + viejas.length;
  const rows = all.filter((x) => (!F.q || x.a.st === F.q) && (!F.p || x.p === F.p) && (F.op === 'Todas' || x.o.op === F.op));
  const go = all.find((x) => x.p === 'cambio') || all.find((x) => x.p === 'revisar') || all.find((x) => x.p === 'lista');
  const cta = all.find((x) => x.p === 'cambio') ? 'Actualizar las que cambiaron' : np('revisar') ? 'Revisar una por una' : 'Cargar una por una';
  const step = (k, n) => `<button class="chip ${F.p === k ? 'on' : ''}" data-act="wrP" data-v="${k}">${n} · ${np(k)}</button>`;
  $('#main').innerHTML = `<div class="view">
    <div class="fpanel">${segProps('rapidas')}</div>
    <div class="wrsum">${['falta', 'inc', 'ok'].map((k) => `<button class="g wrs ${WR_Q[k].c} ${F.q === k ? 'on' : ''}" data-act="wrQ" data-v="${k}" aria-pressed="${F.q === k}"><b>${nq(k)}</b><span>${k === 'falta' ? 'Faltan' : k === 'inc' ? 'Incompletas' : 'Completas'}</span></button>`).join('')}</div>
    <div class="g wrprog"><p><b>${enWa} de ${all.length}</b> cargadas en WhatsApp</p><span class="pqbar"><i style="width:${all.length ? Math.round(enWa / all.length * 100) : 0}%"></i></span><small class="mu">WhatsApp Business permite hasta ${WR_MAX}. ${enWa > WR_MAX - 5 ? 'Estás cerca del tope.' : `Te quedan ${WR_MAX - enWa} lugares.`}</small>
      ${go ? `<a class="btn" href="${wrHref(go.o)}">${cta}</a>` : ''}</div>
    ${viejas.length ? `<div class="warnbox"><p class="t">Borralas de WhatsApp</p>${viejas.map((r) => `<div class="wrold"><p class="d">${esc(offerName(r.property_id, r.operation))} <b>${esc(r.atajo || '')}</b><br><small>Ya no está disponible</small></p><button class="wsend" data-act="wrDel" data-k="${esc(r.property_id + '|' + r.operation)}">Ya la borré</button></div>`).join('')}</div>` : ''}
    <div class="chips" style="flex-wrap:wrap">${step('revisar', 'Por revisar')}${step('lista', 'Para copiar')}${step('cargada', 'En WhatsApp')}${np('cambio') ? step('cambio', 'Para actualizar') : ''}
      <select class="chip pubsel" id="wrOp" aria-label="Operación">${OPS.map((x) => `<option value="${x}" ${F.op === x ? 'selected' : ''}>${x === 'Todas' ? 'Operación: todas' : x}</option>`).join('')}</select></div>
    <div class="list">${rows.map(({ o, a }) => `<div class="g wrc ${WR_Q[a.st].c}">
      <a class="wrh" href="${wrHref(o)}"><span class="wrn">${esc(o.name.replace(/\s+/g, ' '))}</span><span class="opk opk-${esc(o.op)}">${esc(o.op)}</span></a>
      <div class="wrb">${wrBadges(o, a)}${o.status === 'Reservada' ? '<span class="wrp">Reservada</span>' : ''}</div>
      ${wrResumen(o, a)}
      <div class="wrbt"><a class="btn2" href="${wrHref(o)}">${a.st === 'falta' ? 'Armarla' : 'Ver y revisar'}</a>${a.st === 'falta' ? '' : `<button class="btn2 cp" data-act="wrCopy" data-k="${esc(o.key)}">${ICON.copy}Copiar</button>`}</div></div>`).join('') || '<p class="empty">No hay respuestas con ese filtro.</p>'}</div>
    <p class="mu" style="margin:0;font-size:12px">Solo se listan las propiedades Disponibles o Reservadas, primero las más consultadas.</p></div>`;
  $('#wrOp').addEventListener('change', (e) => { F.op = e.target.value; render(); });
}
function vRapida(key) {
  const o = S.byKey.get(key), L = wrList(), i = L.indexOf(o);
  top('Respuesta rápida', i >= 0 ? `${i + 1} de ${L.length}` : '', { back: 'Lista' });
  if (!o || !S.wrOk) { $('#main').innerHTML = '<div class="view"><p class="empty">No se encontró esa respuesta.</p></div>'; return; }
  const a = wrAudit(o), p = wrPaso(o), t = wrText(o), r = wrRow(o), n = wrLen(t), at = wrAtajo(o), pend = infoPend(o).filter((x) => /^Respuesta rápida:/.test(x.texto)), K = `data-k="${esc(o.key)}"`;
  const nav = (x, l, c) => x ? `<a class="btn2 ${c}" href="${wrHref(x)}" aria-label="${l}: ${esc(x.name)}">${c === 'wrpv' ? ICON.back : ''}${l}${c === 'wrnx' ? ICON.next : ''}</a>` : `<span class="btn2 ${c} off">${l}</span>`;
  $('#main').innerHTML = `<div class="view wrv">
    <div class="g wrtop ${WR_Q[a.st].c}"><div class="wrh"><a class="wrn" href="#ficha/${encodeURIComponent(o.key)}">${esc(o.name.replace(/\s+/g, ' '))}</a><span class="opk opk-${esc(o.op)}">${esc(o.op)}</span></div>
      <div class="wrb">${wrBadges(o, a)}</div>
      ${a.st === 'ok' ? '<p class="wrf ok">Tiene todo lo que suele preguntar un cliente.</p>' : ''}${wrResumen(o, a)}</div>
    ${t.length >= 40 ? `<div class="wrbub">${wrHtml(t)}</div><p class="mu wrcount ${n > QR_MAX ? 'bad' : ''}">${n} de ${QR_MAX} caracteres</p>` : '<p class="empty">Todavía no hay texto para esta propiedad.</p>'}
    ${pend.map((x) => `<p class="wrpend">✏️ Cambio pedido: ${esc(short(x.texto.replace(/^Respuesta rápida:\s*/, ''), 160))} <button class="link" data-act="infoDrop" data-id="${esc(x.id)}">Quitar</button></p>`).join('')}
    ${wrCompletar(o)}
    <div class="grid2"><button class="btn2" data-act="wrEdit" ${K}>${ICON.pen}${t.length >= 40 ? 'Editar' : 'Armarla'}</button><button class="btn2" data-act="wrAsk" ${K}>Pedir un cambio</button></div>
    ${p === 'revisar' ? `<button class="btn wrok" data-act="wrOk" ${K}>Está lista, pasar a la siguiente</button>` : ''}
    ${p === 'falta' ? '' : `<div class="g wrsteps"><p class="lbl">Pasarla a WhatsApp Business</p>
      ${p === 'cambio' ? `<p class="wrf">El texto cambió después de cargarla (${esc(fmtDay(r.cargada_at))}). Buscala allá como <b>${esc(at)}</b> y pegá el nuevo.</p>` : p === 'cargada' ? `<p class="wrf ok">✓ Cargada el ${esc(fmtDay(r.cargada_at))}. Es el mismo texto que ves arriba.</p>` : ''}
      <button class="btn2" data-act="wrCopy" ${K}><i>1</i>Copiar texto</button>
      <div class="wrat"><button class="btn2" data-act="wrCopyAt" ${K}><i>2</i>Copiar atajo <b>${esc(at)}</b></button><button class="wrpen" data-act="wrAt" ${K} aria-label="Cambiar atajo">${ICON.pen}</button></div>
      ${p === 'cargada' ? `<button class="link" data-act="wrDel" ${K}>No está cargada, desmarcar</button>` : `<button class="btn wrdone" data-act="wrDone" ${K}><i>3</i>${p === 'cambio' ? 'Ya la actualicé' : 'Ya la cargué'}</button>`}</div>`}
    <div class="grid2">${nav(L[i - 1], 'Anterior', 'wrpv')}${nav(L[i + 1], 'Siguiente', 'wrnx')}</div></div>`;
}
async function wrSave(o, patch, msg) {
  const row = { property_id: o.pid, operation: o.op, atajo: wrAtajo(o), ...patch, updated_at: new Date().toISOString() };
  return run(async () => { const { error } = await sb.from('crm_respuestas_rapidas').upsert(row, { onConflict: 'property_id,operation' }); if (error) throw error; }, msg);
}
// Al terminar una, sigue sola con la próxima del mismo paso.
function wrNext(o, paso) {
  const L = wrList(), i = L.indexOf(S.byKey.get(o.key)), x = [...L.slice(i + 1), ...L.slice(0, Math.max(i, 0))].find((y) => wrPaso(y) === paso);
  location.hash = x ? wrHref(x) : '#rapidas';
}
const WR_CUT = `Respuesta rápida: acortala para que entre en los ${pqMiles(1000)} caracteres de WhatsApp, sin sacar ningún dato importante.`;
async function wrAct(act, key) {
  const o = S.byKey.get(key);
  if (act === 'wrDel') { const [pid, op] = key.split('|'); await run(async () => { const { error } = await sb.from('crm_respuestas_rapidas').update({ cargada_at: null, cargada_texto: null, updated_at: new Date().toISOString() }).eq('property_id', pid).eq('operation', op); if (error) throw error; }, 'Listo'); return; }
  if (!o) return;
  const t = wrText(o), now = new Date().toISOString();
  if (act === 'wrFill') return run(async () => { await loadAll(true); const y = S.byKey.get(key); if (y) await txSave(y, {}); }, 'Textos completados con lo que ya estaba cargado');
  if (act === 'wrCopy') return copyText(t);
  if (act === 'wrCopyAt') return copyText(wrAtajo(o));
  if (act === 'wrOk') { if (await wrSave(o, { revisada_at: now, revisada_por: viewer(), revisada_texto: t }, 'Lista para copiar')) wrNext(o, 'revisar'); return; }
  if (act === 'wrDone') { const p = wrPaso(o); if (await wrSave(o, { revisada_at: now, revisada_por: viewer(), revisada_texto: t, cargada_at: now, cargada_por: viewer(), cargada_texto: t }, 'Anotada como cargada')) wrNext(o, p); return; }
  if (act === 'wrEdit') return openEdit({ title: 'Respuesta de WhatsApp', value: t.length >= 40 ? t : qrText(o), multi: true, hint: t.length >= 40 ? 'Lo que va entre *asteriscos* sale en negrita en WhatsApp.' : 'Armada con lo que ya está cargado en la ficha. Revisala y tocá Guardar.', onSave: (v) => run(() => saveDetail(o, { condiciones_requisitos: v })) });
  if (act === 'wrCut') { if (!viewer()) return askViewer(() => wrAct(act, key)); if (infoPend(o).some((x) => x.texto === WR_CUT)) return; return run(async () => { const { error } = await sb.from('crm_info_nueva').insert({ property_id: o.pid, operation: o.op, texto: WR_CUT, autor: viewer(), created_by: S.user?.email || '' }); if (error) throw error; }, 'Pedido anotado'); }
  if (act === 'wrAsk') return openEdit({ title: '¿Qué le cambiamos?', multi: true, placeholder: 'Escribí o dictá, por ejemplo: sacá lo del gas y poné que acepta mascotas.', hint: 'Claude lo aplica en la próxima pasada (8:43, 11:43, 14:43, 17:43 o 19:43).', onSave: (v) => run(async () => { const { error } = await sb.from('crm_info_nueva').insert({ property_id: o.pid, operation: o.op, texto: 'Respuesta rápida: ' + v, autor: viewer(), created_by: S.user?.email || '' }); if (error) throw error; }, 'Anotado') });
  if (act === 'wrAt') return openEdit({ title: 'Atajo en WhatsApp', value: wrAtajo(o), hint: 'Hasta 25 caracteres, sin espacios. Es lo que escribís en el chat para que aparezca la respuesta.', onSave: (v) => { const x = '/' + normTxt(v).replace(/[^a-z0-9]/g, '').slice(0, 24); if (x.length < 2) { toast('Escribí un atajo.', true); return false; } if (pubOffers().some((y) => y !== o && wrAtajo(y) === x)) { toast('Ese atajo ya lo usa otra propiedad.', true); return false; } return wrSave(o, { atajo: x }, 'Atajo guardado'); } });
}
// Prepara la foto de portada que ve WhatsApp en la vista previa del link (la web la genera la primera vez que alguien la pide).
function warmShareImage(pid) {
  sb.from('braier_property_images').select('url').eq('property_id', pid).order('sort_order').limit(1).then(({ data }) => {
    const u = data && data[0] && data[0].url; if (!u) return;
    fetch(WEB + '/.netlify/images?url=' + encodeURIComponent(u) + '&w=1200&h=630&fit=cover&fm=jpg&q=70', { mode: 'no-cors' }).catch(() => {});
  }, () => {});
}
function openShare(o) {
  const text = shareText(o); warmShareImage(o.pid);
  openSheet(`<div class="grab"></div><h3>Compartir ficha</h3>
    <div id="shFoto"></div>
    <div style="padding:14px;border-radius:18px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);font-size:14px;line-height:1.5;white-space:pre-line;word-break:break-word">${esc(text)}</div>
    <div class="grid2"><button class="btn2" id="cpy">Copiar mensaje</button><a class="btn" id="shWa" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Enviar por WhatsApp</a></div>
    ${navigator.share ? '<button class="btn2" id="nsh">Más opciones</button>' : ''}
    <p class="mu" style="margin:0;font-size:12px;text-align:center">El cliente se elige dentro de WhatsApp. Nada se envía solo.</p>`);
  $('#cpy').onclick = async () => { try { await navigator.clipboard.writeText(text); $('#cpy').textContent = 'Copiado'; } catch { toast('No se pudo copiar. Mantené apretado el texto.', true); } };
  const n = $('#nsh'); if (n) n.onclick = () => navigator.share({ text }).catch(() => {});
  preloadShareFoto(o, text);
}
// Baja la foto de portada ANTES de que toquen el botón: iOS solo deja compartir archivos si el toque llega sin esperas.
async function preloadShareFoto(o, text) {
  try {
    if (!navigator.canShare || !navigator.share) return;
    const { data } = await sb.from('braier_property_images').select('url').eq('property_id', o.pid).order('sort_order').limit(1);
    const u = data && data[0] && data[0].url; if (!u) return;
    const r = await fetch(u, { mode: 'cors' }); if (!r.ok) return;
    const blob = await r.blob(); if (!blob.size || blob.size > 6e6) return;
    const file = new File([blob], 'ficha.jpg', { type: blob.type || 'image/jpeg' });
    if (!navigator.canShare({ files: [file] })) return;
    const box = $('#shFoto'); if (!box) return; // se cerró la hoja
    const url = URL.createObjectURL(blob);
    box.innerHTML = `<img src="${url}" alt="Foto de portada" style="width:100%;max-height:190px;object-fit:cover;border-radius:16px;display:block;margin-bottom:4px">`;
    // Un solo botón: con foto, reemplaza al de "solo texto"
    const wa = $('#shWa'); if (!wa) return;
    const pic = document.createElement('button'); pic.className = 'btn'; pic.id = 'shPic'; pic.textContent = 'Enviar por WhatsApp';
    wa.replaceWith(pic);
    const more = $('#nsh'); if (more) more.remove();
    $('#shPic').onclick = () => {
      try { navigator.clipboard.writeText(text).catch(() => {}); } catch {}
      toast('Mensaje copiado por si WhatsApp no trae el texto');
      navigator.share({ files: [file], text }).catch(() => {});
    };
  } catch (e) { console.warn('foto compartir', e); }
}

/* ---------- Personas ---------- */
// Etiquetas visibles. Las viejas (caliente, sinresp, sinpres) quedan guardadas en el dato pero no se muestran.
const TAGS = [
  { id: 'muyint', label: 'Muy interesado' },
  { id: 'norespondio', label: 'No respondió' },
  { id: 'paseo', label: 'Solo paseo' },
];
const TAG_LABEL = Object.fromEntries(TAGS.map((t) => [t.id, t.label]));
const shownTags = (p) => (p.etiquetas || []).filter((t) => TAG_LABEL[t]);
const WHO = {
  uriel: { label: 'Uriel', ini: 'U', cls: 'w-uriel' },
  papa: { label: 'Bernardo', ini: 'B', cls: 'w-papa' },
  ambos: { label: 'Ambos', ini: 'UB', cls: 'w-ambos' },
  '': { label: 'Sin asignar', ini: '?', cls: 'w-none' },
  registro: { label: 'Registro', ini: '•', cls: 'w-reg' },
};
// Notas viejas guardadas con "Papá" se muestran como "Bernardo" (no se toca la base).
const noteText = (t) => String(t || '').replace(/^Papá (le escribió|lo llamó)/, 'Bernardo $1').replace(/^(\S+) le escribió por WhatsApp\.$/, '$1 abrió el WhatsApp.');
const who = (k) => WHO[k] || { label: k || 'Alguien', ini: initials(k), cls: 'w-reg' };
// Quién tocó WhatsApp o llamó: las notas automáticas se guardan como "registro", pero el nombre está en el texto.
const noteWho = (n) => {
  if (n.autor === 'registro' && (n.tipo === 'whatsapp' || n.tipo === 'llamada')) {
    const m = /^(Uriel|Bernardo|Papá)\b/.exec(String(n.texto || ''));
    if (m) return { ...who(m[1] === 'Uriel' ? 'uriel' : 'papa'), ev: n.tipo };
  }
  return { ...who(n.autor), ev: '' };
};
const LEVELS = ['', 'Tibio', 'Interesado', 'Muy interesado'];
const QUICK = ['Lo llamé, no atendió', 'Coordinamos visita', 'Le mandé fotos y precio', 'Vino a ver la propiedad'];
const viewer = () => S.viewer || '';
const setViewer = (v) => { S.viewer = v; store.set('crm-viewer', v); syncPushViewer(); };
const origenName = (o) => (o === 'ZonaProp' ? 'Zona Prop' : (o || 'Sin dato'));
const origenKey = (o) => String(o || 'sindato').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
function origenLabel(p, long = false) {
  const o = origenName(p.origen);
  const m = /^script:([^@]+)@/.exec(p.created_by || '');
  return long && m ? `${o} (cuenta ${m[1]})` : o;
}
function fmtAgo(iso) {
  if (!iso) return '';
  const d = new Date(iso), min = Math.round((Date.now() - d) / 60000);
  if (min < 2) return 'recién';
  if (min < 60) return `hace ${min} min`;
  if (min < 60 * 12) return `hace ${Math.round(min / 60)} h`;
  const days = Math.round((today0() - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (days <= 0) return 'hoy ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (days === 1) return 'ayer';
  if (days < 7) return `hace ${days} días`;
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
}
const notesOf = (p) => S.notesBy.get(p.id) || [];
function lastMove(p) {
  const n = notesOf(p)[0];
  if (n) return { who: n.autor, label: who(n.autor).label, text: noteText(n.texto), at: n.created_at };
  return { who: 'registro', label: 'Registro', text: `Entró por ${origenLabel(p)}.`, at: p.created_at };
}
async function addNote(p, texto, tipo = 'nota', autor = viewer()) {
  const { error } = await sb.from('crm_person_notes').insert({ person_id: p.id, autor: autor || 'registro', tipo, texto, created_by: S.user?.email || '' });
  if (error) throw error;
}
// Une responsables: si ya era de uno y llega del otro, queda "ambos".
const mergeOwner = (a, b) => (!a ? (b || '') : (!b || a === b || a === 'ambos') ? a : 'ambos');
const AMBOS_PEND = 'La opción "Ambos" todavía no está activada en la base. Se activa en unos días.';
// Guarda cambios de una persona. Si la base todavía no acepta "ambos", guarda lo demás igual.
async function savePerson(id, patch) {
  let { error } = await sb.from('crm_people').update(patch).eq('id', id);
  if (error && error.code === '23514' && patch.responsable === 'ambos') {
    const { responsable, ...rest } = patch;
    if (!Object.keys(rest).length) throw new Error(AMBOS_PEND);
    ({ error } = await sb.from('crm_people').update(rest).eq('id', id));
  }
  if (error) throw error;
}
async function patchPerson(p, patch) { await savePerson(p.id, patch); }
function askViewer(then) {
  openSheet(`<div class="grab"></div><h3>¿Quién usa este dispositivo?</h3>
    <p class="mu" style="margin:-4px 0 0;font-size:14px">Así las notas y los mensajes quedan a tu nombre. Se recuerda en este celular y lo podés cambiar arriba, en Personas.</p>
    <div class="opts c2"><button class="opt" data-vw="uriel">Uriel</button><button class="opt" data-vw="papa">Bernardo</button></div>`);
  document.querySelectorAll('[data-vw]').forEach((b) => b.onclick = () => { setViewer(b.dataset.vw); closeSheet(); render(); if (then) setTimeout(then, 320); });
}
function viewerToggle() {
  return `<div class="vt" role="group" aria-label="Usando como">${['uriel', 'papa'].map((v) => `<button class="${viewer() === v ? 'on ' + WHO[v].cls : ''}" data-act="viewer" data-v="${v}">${WHO[v].label}</button>`).join('')}</div>`;
}
function vPersonas() {
  const offer = S.personOffer ? S.byKey.get(S.personOffer) : null;
  top('Personas', offer ? 'Interesados en ' + offer.name : `${hLeads().filter(hSin).length} leads sin contestar`, offer ? { back: 'Volver', right: viewerToggle() } : { right: viewerToggle() });
  const base = S.people;
  const ofResp = (p, k) => k === 'todos' || (p.responsable || '') === k || ((k === 'uriel' || k === 'papa') && p.responsable === 'ambos');
  const nResp = (k) => base.filter((p) => ofResp(p, k)).length;
  $('#main').innerHTML = `<div class="view"><div class="fpanel">
    <label class="search g">${ICON.search}<input id="peq" placeholder="Buscar por nombre o teléfono" value="${esc(S.pq)}" aria-label="Buscar persona"></label>
    ${(() => {
      const ofOrig = (p, k) => !k || (p.origen || '__sin') === k;
      const origs = [...new Set([...ORIGENES, ...base.map((p) => p.origen || '__sin')])].filter((o) => base.some((p) => ofOrig(p, o)) || S.fOrig === o);
      const pool = base.filter((p) => ofInt(p, S.fInt)), ts = TIPOS.map((t) => [t, pool.filter((p) => ofTipo(p, t)).length]).filter(([t, n]) => n || S.fTipo === t);
      const offerName = (o) => o.name + (o.op ? ' · ' + o.op : '');
      const cnt = new Map(S.offers.map((o) => [o.key, leadsOf(o).length]));
      const withL = S.offers.filter((o) => cnt.get(o.key)).sort((a, b) => cnt.get(b.key) - cnt.get(a.key) || offerName(a).localeCompare(offerName(b), 'es'));
      const noL = S.offers.filter((o) => !cnt.get(o.key)).sort((a, b) => offerName(a).localeCompare(offerName(b), 'es'));
      const propOpts = [['', 'Todas', null], ['__sin', 'Sin propiedad asociada', base.filter((p) => !offersOf(p).length).length],
        ...withL.map((o) => [o.key, offerName(o), cnt.get(o.key), 'Con consultas']), ...noL.map((o) => [o.key, offerName(o), 0, 'Sin consultas'])];
      const cells = [
        ['prop', 'Propiedad', S.fProp || '', propOpts, !!S.fProp],
        ['cuando', 'Fecha de ingreso', S.fWhen, [['', 'Todas', base.length], ...Object.entries(WHEN_L).map(([k, l]) => [k, l, base.filter((p) => ofWhen(p, k)).length])], !!S.fWhen],
        ['resp', 'De quién', S.fResp, [['todos', 'Todos', base.length], ['uriel', 'Uriel', nResp('uriel')], ['papa', 'Bernardo', nResp('papa')], ['ambos', 'Ambos', nResp('ambos')], ['', 'Sin asignar', nResp('')]], S.fResp !== 'todos'],
        ['int', '¿Qué busca?', S.fInt, INT_F.map(([k, l]) => [k, l, base.filter((p) => ofInt(p, k)).length]), S.fInt !== 'Todas'],
        ['est', 'Situación', S.pf, ['Todos', ...ESTADOS].map((e) => [e, e === 'Todos' ? 'Todos' : cap(e), e === 'Todos' ? base.length : base.filter((p) => p.estado === e).length]), S.pf !== 'Todos'],
        ['orig', 'Origen', S.fOrig || '', [['', 'Todos', base.length], ...origs.map((o) => [o, origenName(o === '__sin' ? '' : o), base.filter((p) => ofOrig(p, o)).length])], !!S.fOrig],
      ];
      cells.push(['inmo', 'Lead o inmobiliaria', S.fInmo, [['', 'Todos', base.length], ['cli', 'Leads', base.filter((p) => !isInmo(p)).length], ['inmo', 'Inmobiliarias', base.filter(isInmo).length]], !!S.fInmo]);
      const waF = [['escribio', 'Te escribieron', waEscribio], ...Object.entries(WA_AV).map(([k, v]) => [k, v[0], (p) => waAvance(p) === k])].map(([k, l, f]) => [k, l, base.filter(f).length]).filter(([k, , n]) => n || S.fWa === k);
      if (waF.length) cells.push(['wa', 'WhatsApp', S.fWa, [['', 'Todos', null], ...waF], !!S.fWa]);
      if (ts.length) cells.push(['tipo', 'Tipo', S.fTipo || '', [['', 'Todos', null], ...ts.map(([t, n]) => [t, t, n])], !!S.fTipo]);
      const optHtml = (opts, val) => { let g = null, h = '';
        for (const [k, l, n, grp] of opts) {
          if (grp !== g) { if (g) h += '</optgroup>'; if (grp) h += `<optgroup label="${esc(grp)}">`; g = grp; }
          h += `<option value="${esc(k)}" ${k === val ? 'selected' : ''}>${esc(l)}${n == null ? '' : ' · ' + n}</option>`;
        }
        return h + (g ? '</optgroup>' : ''); };
      // Los de nombre largo ocupan el renglón entero; si queda uno solo suelto al final, también.
      const ORD = ['prop', 'cuando', 'inmo', 'wa', 'int', 'resp', 'est', 'orig', 'tipo']; cells.sort((x, y) => ORD.indexOf(x[0]) - ORD.indexOf(y[0]));
      let col = 0; const wideOf = cells.map(([id], i) => { if (['prop', 'cuando', 'inmo'].includes(id)) { col = 0; return true; } col ^= 1; return i === cells.length - 1 && col === 1; });
      return `<div class="fgrid">${cells.map(([id, lb, val, opts, on], i) => {
        const cur = opts.find(([k]) => k === val) || opts[0];
        return `<label class="fsel ${on ? 'on' : ''} ${id === 'prop' ? 'kf' : ''} ${wideOf[i] ? 'wide' : ''}"><span class="fk">${lb}</span><span class="fv">${esc(cur[1])}</span><span class="fch" aria-hidden="true"></span>
          <select data-fsel="${id}" aria-label="${lb}">${optHtml(opts, val)}</select></label>`;
      }).join('')}</div>`; })()}</div>
    <div class="row" style="margin:0"><p class="mu" id="pcount" style="margin:0;font-size:13px"></p><button class="lvb" data-act="laVoz">⬆ Importar La Voz</button></div>
    <div class="list" id="perlist"></div>
    <div style="height:60px"></div></div>`;
  const inp = $('#peq');
  inp.addEventListener('input', debounce(() => { S.pq = inp.value; listPeople(); }, 150));
  document.querySelectorAll('[data-fsel]').forEach((sel) => sel.addEventListener('change', () => {
    const v = sel.value;
    switch (sel.dataset.fsel) {
      case 'prop': S.fProp = v || null; S.personOffer = null; break;
      case 'cuando': S.fWhen = v; break;
      case 'resp': S.fResp = v; break;
      case 'int': S.fInt = v; S.fTipo = null; break;
      case 'wa': S.fWa = v; break;
      case 'tag': S.fTag = v || null; break;
      case 'est': S.pf = v; break;
      case 'orig': S.fOrig = v || null; break;
      case 'inmo': S.fInmo = v; break;
      case 'tipo': S.fTipo = v || null; break;
    }
    render();
  }));
  listPeople();
  $('#shareBar').innerHTML = `<button class="fab fab-lead" data-act="newLead" aria-label="Nuevo lead">${ICON.plus}</button>`;
  if (!viewer() && !$('#sheet').classList.contains('show')) askViewer();
}
function listPeople() {
  const q = S.pq.trim().toLowerCase();
  let rows = S.people;
  const ofProp = (p) => !S.fProp || (S.fProp === '__sin' ? !offersOf(p).length : offersOf(p).some((o) => o.key === S.fProp));
  rows = rows.filter((p) => (S.pf === 'Todos' || p.estado === S.pf)
    && (S.fResp === 'todos' || (p.responsable || '') === S.fResp || ((S.fResp === 'uriel' || S.fResp === 'papa') && p.responsable === 'ambos'))
    && (!S.fWa || (S.fWa === 'escribio' ? waEscribio(p) : waAvance(p) === S.fWa))
    && (!S.fTag || (p.etiquetas || []).includes(S.fTag))
    && (!S.fOrig || (p.origen || '__sin') === S.fOrig) && ofProp(p) && ofWhen(p, S.fWhen)
    && ofInt(p, S.fInt) && ofTipo(p, S.fTipo)
    && (!S.fInmo || (S.fInmo === 'inmo') === isInmo(p))
    && (!q || (p.nombre + ' ' + p.telefono + (isInmo(p) ? ' inmobiliaria' : '') + ' ' + searchSummary(p) + ' ' + p.busca + ' ' + consultoPor(p)).toLowerCase().includes(q)));
  const withMove = rows.map((p) => ({ p, lm: lastMove(p) })).sort((a, b) => new Date(b.lm.at) - new Date(a.lm.at));
  const hay = S.pf !== 'Todos' || S.fResp !== 'todos' || S.fTag || S.fOrig || S.fInt !== 'Todas' || S.fTipo || S.fProp || S.fInmo || S.fWa || S.fWhen;
  $('#pcount').innerHTML = esc(rows.length === 1 ? '1 persona' : rows.length + ' personas') + (hay ? ' · <button class="fclr" data-act="fclear">Quitar filtros</button>' : '');
  $('#perlist').innerHTML = withMove.length ? withMove.map(({ p, lm }) => {
    const r = who(p.responsable || ''), tags = shownTags(p);
    const late = p.proxima_fecha && new Date(p.proxima_fecha) < today0() && !['cerrado', 'descartado'].includes(p.estado) && !isProb(p);
    const wa = waNumber(p.telefono).length >= 10, inmo = isInmo(p), prob = isProb(p);
    const cp = consultoPor(p), hum = notesOf(p).find((n) => n.autor !== 'registro'), msg = !hum ? mensajeDe(p) : '', falta = !inmo && !prob && !['cerrado', 'descartado'].includes(p.estado) && (!hum || hum.created_at < (waDe(p)?.resumen_at || '')) ? waFalta(p) : '';
    const owner = p.responsable === 'ambos' ? 'Uriel y Bernardo' : r.label;
    const band = p.responsable ? 'Cliente de ' + owner : 'Sin responsable';
    return `<div class="card pcard ${inmo ? 'inmo' : ''} ${prob ? 'prob' : ''}">
      <div class="pband ${({ papa: 'b', uriel: 'u', ambos: 'a' })[p.responsable] || 'n'}"><span>${prob ? '⛔ No seguir la conversación' : esc(band)}</span><span class="pagot">${esc(fmtAgo(lm.at))}</span></div>
      <div class="prow">
      <button class="pmain" data-act="person" data-id="${esc(p.id)}"><i class="pwsp" aria-hidden="true"></i>
        <span class="ph"><span class="pn">${esc(p.nombre)}</span>${p.telefono?.trim() ? `<span class="ptel">${esc(telLegible(p.telefono))}</span>` : ''}</span>
        ${inmo ? '<span class="inmob">Inmobiliaria · no contestar</span>' : ''}${prob ? `<span class="probb">Problemático${probWhy(p) ? ': ' + esc(probWhy(p)) : ''}</span>` : ''}
        <span class="pchips"><span class="porig o-${origenKey(p.origen)}">${esc(origenLabel(p))}</span>${waEscribio(p) && !/^WhatsApp/.test(p.origen || '') ? `<span class="porig o-whatsapp pwaq">${ICON.waLogo}Te escribió</span>` : ''}<span class="ipill" ${p.interes ? '' : 'style="opacity:.6"'}>${esc(p.interes || 'Sin definir')}</span><span class="badge e-${esc(p.estado)}">${esc(cap(p.estado))}</span>${waChip(p)}${late && !waDe(p) ? `<span class="pnext">${esc(p.proxima_accion || 'Seguimiento')}</span>` : ''}${tags.map((t) => `<span class="tag t-${esc(t)}">${esc(TAG_LABEL[t])}</span>`).join('')}</span>
        <span class="pcons ${cp ? '' : 'none'}"><span class="plb">Consultó por</span><span class="pct">${esc(short(cp || 'sin propiedad asociada', 90))}</span></span>
        ${falta ? `<span class="pnote"><b>Falta:</b> ${esc(short(falta, 150))}</span>` : hum ? `<span class="pnote"><b>${esc(who(hum.autor).label)}:</b> ${esc(short(noteText(hum.texto), 150))}</span>` : msg ? `<span class="pnote"><b>Mensaje:</b> ${esc(short(msg, 150))}</span>` : ''}
      </button>
      ${wa ? `<button class="pwab ${inmo ? 'off' : ''}" data-act="pwa" data-id="${esc(p.id)}" aria-label="WhatsApp a ${esc(firstName(p.nombre))}${inmo ? ' (es inmobiliaria)' : ''}"><span class="pwi">${ICON.waLogo}</span></button>` : '<span class="pnowa">Sin WhatsApp</span>'}
      </div></div>`;
  }).join('') : `<p class="empty">${S.people.length ? 'Nadie con ese filtro.' : 'Todavía no hay personas cargadas. Tocá + para cargar el primer lead.'}</p>`;
}
const offerOptions = (sel = '') => `<option value="">Sin propiedad</option>` + S.offers.map((o) => `<option value="${esc(o.key)}" ${o.key === sel ? 'selected' : ''}>${esc(o.name)} · ${esc(o.op)}</option>`).join('');
// Nueva propiedad: se crea en el CRM y queda OCULTA en la web hasta que se publique desde su ficha.
const TIPO_WEB = { Departamento: 'Departamentos', Loft: 'Departamentos', 'Dúplex': 'Casas', PH: 'Casas', Casa: 'Casas', 'Local comercial': 'Locales', Oficina: 'Locales', 'Galpón': 'Galpones', 'Predio comercial': 'Predios', 'Predio industrial': 'Predios', Terreno: 'Terrenos' };
const slugify = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
function openNewProp() {
  openSheet(`<div class="grab"></div><h3>Nueva propiedad</h3>
    <form id="np" style="display:flex;flex-direction:column;gap:12px" novalidate>
      <label class="fl">Contame de la propiedad (dictá o pegá todo lo que sepas)
        <textarea class="f" name="raw" id="npRaw" style="min-height:130px;font-size:17px" placeholder="Ej: Departamento de 2 dormitorios en alquiler en Nueva Córdoba, Obispo Trejo 450, $650.000 más expensas, con cochera y balcón, acepta mascotas"></textarea></label>
      <button class="btn2" type="button" id="npParse">Interpretar y completar los campos</button>
      <p class="mu" id="npHint" style="margin:-4px 0 0;font-size:12px">Tocá el micrófono del teclado para dictar. Completo nombre, operación, tipo, barrio, dirección y precio. Lo demás (dormitorios, expensas, condiciones, comodidades) queda anotado como Info nueva en la ficha y lo ordeno yo.</p>
      <label class="fl">Nombre (como la llamamos)<input class="f" name="nombre" autocomplete="off" placeholder="Ej: Dúplex Soles 2 · Valle Escondido" style="font-size:17px"></label>
      <div class="fl">Operación<div class="opts c3" id="npOp">${['Alquiler', 'Venta', 'Temporal'].map((x, i) => `<button type="button" class="opt ${i ? '' : 'on'}" data-v="${x}">${x}</button>`).join('')}</div></div>
      <div class="grid2"><label class="fl">Tipo<select class="f" name="tipo">${TIPOS.map((t) => `<option>${t}</option>`).join('')}</select></label>
      <label class="fl">Barrio<select class="f" name="zona"><option value="">Elegir…</option>${ZONAS.map((z) => `<option>${esc(z)}</option>`).join('')}</select></label></div>
      <label class="fl">Dirección / ubicación<input class="f" name="loc" autocomplete="off" placeholder="Ej: Sarmiento 334 · Centro · Córdoba"></label>
      <label class="fl">Precio<input class="f" name="precio" autocomplete="off" placeholder="Ej: $650.000 o USD 120.000 (vacío = Consultar precio)"></label>
      <p class="mu" style="margin:-2px 0 0;font-size:12px">Queda cargada como <b>Disponible</b> y <b>oculta en la web</b>. Fotos, descripción y condiciones se completan después en su ficha.</p>
      <div class="grid2"><button type="button" class="btn2" id="npX">Cancelar</button><button class="btn" type="submit">Crear</button></div></form>`);
  const f = $('#np'); let op = 'Alquiler';
  document.querySelectorAll('#npOp .opt').forEach((b) => b.onclick = () => { op = b.dataset.v; document.querySelectorAll('#npOp .opt').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#npX').onclick = () => closeSheet();
  setTimeout(() => $('#npRaw').focus(), 320);
  $('#npParse').onclick = () => {
    const raw = $('#npRaw').value;
    if (!raw.trim()) { $('#npHint').textContent = 'Primero dictá o pegá algo en el cuadro de arriba.'; return; }
    const r = parseProp(raw, { zonas: ZONAS, tipos: TIPOS });
    if (r.nombre) f.nombre.value = r.nombre;
    if (r.op) { op = r.op; document.querySelectorAll('#npOp .opt').forEach((x) => x.classList.toggle('on', x.dataset.v === op)); }
    if (r.tipo) f.tipo.value = r.tipo;
    if (r.zona) f.zona.value = r.zona;
    if (r.loc) f.loc.value = r.loc;
    if (r.precio) f.precio.value = r.precio;
    const falta = [!r.op && 'operación', !r.tipo && 'tipo', !r.zona && 'barrio', !r.loc && 'dirección', !r.precio && 'precio'].filter(Boolean);
    $('#npHint').textContent = 'Listo. Revisá cada campo y corregí lo que haga falta.' + (falta.length ? ' No pude sacar: ' + falta.join(', ') + '.' : '') + ' El texto completo queda guardado como Info nueva para ordenarlo.';
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const name = f.nombre.value.trim(); if (!name) { toast('Poné un nombre.', true); return; }
    const loc = f.loc.value.trim(), price = f.precio.value.trim() || 'Consultar precio', type = TIPO_WEB[f.tipo.value] || 'Departamentos';
    let id = slugify(name + ' ' + op.toLowerCase()) || 'propiedad'; while (S.props.has(id)) id += '-2';
    const offer = { title: name + ' · ' + op, card_title: name, location: loc, price_label: price, property_type: type, commercial_status: 'Disponible', description: '', note: '', contract: '', meta: [], badges: [], features: [] };
    f.querySelector('[type=submit]').disabled = true;
    const ok = await run(async () => {
      const r1 = await sb.from('braier_properties').insert({ id, card_title: name, title: offer.title, location: loc, price_label: price, operation: op, property_type: type, published: false, commercial_status: 'Disponible', commercial_offers: { [op]: offer } });
      if (r1.error) throw r1.error;
      const r2 = await sb.from('crm_offer_details').insert({ property_id: id, operation: op, tipo: f.tipo.value, zona: f.zona.value, updated_by: S.user?.email || '' });
      if (r2.error) throw r2.error;
      // Lo dictado queda como Info nueva de la ficha: Claude lo ordena (dormitorios, expensas, condiciones, comodidades…).
      const raw = f.raw.value.trim();
      if (raw) {
        const quien = viewer() || (S.user?.email === 'braieruriel@gmail.com' ? 'uriel' : 'papa'), email = S.user?.email || '';
        const r3 = await sb.from('crm_info_nueva').insert({ property_id: id, operation: op, texto: raw, autor: quien, created_by: email });
        if (!r3.error && quien === 'papa') await sb.from('crm_changes').insert({ property_id: id, operation: op, bp_offer_id: '', categoria: 'Info nueva', concepto: 'Info nueva para ordenar', valor_anterior: '', valor_nuevo: short(raw, 80), observaciones: raw.slice(0, 1500), created_by: email });
      }
      await loadAll();
    }, 'Propiedad creada');
    if (ok) { closeSheet(true); location.hash = 'ficha/' + encodeURIComponent(id + '|' + op); } else f.querySelector('[type=submit]').disabled = false;
  };
}
function openNewLead(preKey = '') {
  openSheet(`<div class="grab"></div><h3>Nuevo lead</h3>
    <form id="nl" style="display:flex;flex-direction:column;gap:12px" novalidate>
      <label class="fl">Contame del cliente (dictá o pegá el chat)
        <textarea class="f" name="raw" id="nlRaw" style="min-height:130px;font-size:17px" placeholder="Ej: Juan Pérez, 351 555 1234, busca alquilar depto de 2 dormitorios en Nueva Córdoba hasta $400.000, con cochera"></textarea></label>
      <button class="btn2" type="button" id="nlParse">Interpretar y completar los campos</button>
      <p class="mu" id="nlHint" style="margin:-4px 0 0;font-size:12px">Tocá el micrófono del teclado para dictar. Después revisá los campos de abajo: nada se guarda hasta que toques Guardar.</p>
      <div id="nlDup"></div>
      <label class="fl">Nombre<input class="f" name="nombre" autocomplete="off" placeholder="Juan Pérez" required style="font-size:17px"></label>
      <label class="fl">Teléfono<input class="f" name="telefono" inputmode="tel" placeholder="351 555 1234" style="font-size:17px"></label>
      <label class="fl">Fuente<select class="f" name="origen">${ORIGENES.map((o) => `<option>${o}</option>`).join('')}</select></label>
      <label class="fl">Interés<select class="f" name="interes">${INTERES.map((t) => `<option value="${t}">${t || 'Sin definir'}</option>`).join('')}</select></label>
      ${searchFields({})}
      <label class="fl">Notas<textarea class="f" name="notas" style="min-height:80px" placeholder="Lo que te contó en el primer mensaje"></textarea></label>
      <label class="fl">Propiedad de interés<select class="f" name="offer">${offerOptions(preKey)}</select></label>
      <p class="err hide" id="nlErr"></p>
      <button class="btn" type="submit">Guardar lead</button></form>`);
  const f = $('#nl');
  wireSearch(f);
  $('#nlRaw').focus();
  const setChips = (attr, vals) => f.querySelectorAll(`[${attr}]`).forEach((b) => { const on = vals.includes(b.getAttribute(attr)); b.classList.toggle('x-on', on); b.classList.toggle('x-off', !on); });
  const guessOrigen = (t) => { t = t.toLowerCase(); return /zona\s?prop/.test(t) ? 'ZonaProp' : /la voz|clasificados/.test(t) ? 'La Voz' : /marketplace/.test(t) ? 'Marketplace' : /instagram/.test(t) ? 'Instagram' : /facebook/.test(t) ? 'Facebook' : ''; };
  let nlDupPick = null;
  const checkDup = () => {
    const found = findDuplicates(S.people, { nombre: f.nombre.value.trim(), telefono: f.telefono.value });
    const box = $('#nlDup');
    if (!found.length || nlDupPick === 'distinto') { box.innerHTML = ''; return; }
    const top = found[0], p = top.p;
    box.innerHTML = `<div class="g" style="padding:14px 16px;border:1px solid ${top.nivel === 'seguro' ? '#FFB4B4' : 'var(--pe2)'}">
      <p style="margin:0;font-weight:650">${top.nivel === 'seguro' ? 'Ya existe: mismo teléfono' : 'Posible duplicado'}</p>
      <p class="mu" style="margin:4px 0 10px;font-size:13px">${esc(p.nombre)} · ${esc([p.origen, p.telefono, cap(p.estado)].filter(Boolean).join(' · '))}${found.length > 1 ? ` · y ${found.length - 1} más` : ''}</p>
      <div class="grid2"><button type="button" class="btn" id="dupJoin">Sumar a ${esc(firstName(p.nombre))}</button><button type="button" class="btn2" id="dupNo">Es otra persona</button></div></div>`;
    $('#dupNo').onclick = () => { nlDupPick = 'distinto'; box.innerHTML = ''; };
    $('#dupJoin').onclick = async () => {
      const nota = f.notas.value.trim() || $('#nlRaw').value.trim();
      const fecha = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
      const patch = { notas: [p.notas, `[${fecha}] Nueva consulta por ${f.origen.value}${nota ? ': ' + nota : ''}`].filter(Boolean).join('\n') };
      if (!p.telefono && f.telefono.value.trim()) patch.telefono = f.telefono.value.trim();
      if (!p.interes && f.interes.value) patch.interes = f.interes.value;
      const own = mergeOwner(p.responsable || '', viewer()); if (own !== (p.responsable || '')) patch.responsable = own;
      if (await run(async () => {
        await savePerson(p.id, patch);
        if (f.offer.value) { const [pid, op] = f.offer.value.split('|'); const r = await sb.from('crm_person_offers').upsert({ person_id: p.id, property_id: pid, operation: op }); if (r.error) throw r.error; }
      }, 'Consulta sumada a ' + firstName(p.nombre))) { closeSheet(); setTimeout(() => openPerson(p.id), 380); }
    };
  };
  f.nombre.addEventListener('input', debounce(checkDup, 250));
  f.telefono.addEventListener('input', debounce(checkDup, 250));
  $('#nlParse').onclick = () => {
    const raw = $('#nlRaw').value;
    if (!raw.trim()) { $('#nlHint').textContent = 'Primero dictá o pegá algo en el cuadro de arriba.'; return; }
    const r = parseLead(raw, { zonas: ZONAS, tipos: TIPOS });
    if (r.nombre) f.nombre.value = r.nombre;
    if (r.telefono) f.telefono.value = r.telefono;
    const og = guessOrigen(raw); if (og) f.origen.value = og;
    if (r.interes) { f.interes.value = r.interes; f.interes.dispatchEvent(new Event('change')); }
    setChips('data-zs', r.zonas); setChips('data-ts', r.tipos);
    if (r.dorm) f.dmin.value = String(Math.min(r.dorm, 5));
    if (r.banos) f.bmin.value = String(Math.min(r.banos, 4));
    if (r.pmax) { f.pmax.value = r.pmax.toLocaleString('es-AR'); f.pmon.value = r.pmon; }
    f.querySelector('[data-tg="coch"]').classList.toggle('x-on', r.cochera); f.querySelector('[data-tg="coch"]').classList.toggle('x-off', !r.cochera);
    f.querySelector('[data-tg="masc"]').classList.toggle('x-on', r.mascotas); f.querySelector('[data-tg="masc"]').classList.toggle('x-off', !r.mascotas);
    if (!f.notas.value) f.notas.value = raw.trim().slice(-1500);
    $('#nlHint').textContent = 'Listo. Revisá cada campo y corregí lo que haga falta antes de guardar.';
    nlDupPick = null; checkDup();
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const nombre = f.nombre.value.trim();
    if (!nombre) { $('#nlErr').textContent = 'Escribí el nombre.'; $('#nlErr').classList.remove('hide'); return; }
    f.querySelector('button[type=submit]').disabled = true;
    const intr = f.interes.value; let newId = null;
    const ok = await run(async () => {
      const { data, error } = await sb.from('crm_people').insert({ nombre, telefono: f.telefono.value.trim(), origen: f.origen.value, interes: intr, notas: f.notas.value.trim(), created_by: S.user?.email || '', responsable: viewer(), etiquetas: [], ...readSearch(f) }).select('id').single();
      if (error) throw error;
      newId = data.id;
      if (f.offer.value) { const [pid, op] = f.offer.value.split('|'); const r = await sb.from('crm_person_offers').insert({ person_id: data.id, property_id: pid, operation: op }); if (r.error) throw r.error; }
    }, 'Lead guardado');
    if (ok) closeSheet(); else f.querySelector('button[type=submit]').disabled = false;
  };
}
/* ---------- Importar La Voz ---------- */
function openLaVoz() {
  const st = { I: [], C: [], cands: [] };
  openSheet(`<div class="grab"></div><h3>Importar La Voz</h3>
    <p class="mu" style="margin:-6px 0 0;font-size:13px">Elegí los dos archivos que bajás de La Voz: "interesados" y "consultas recibidas". Podés subir uno solo. Antes de guardar vas a ver todo y decidís vos.</p>
    <input type="file" id="lvFile" accept=".csv,text/csv" multiple class="f" style="padding:14px">
    <div id="lvOut"></div>`);
  const render = () => {
    const cs = st.cands;
    if (!cs.length) { $('#lvOut').innerHTML = '<p class="empty">No encontré consultas en los archivos.</p>'; return; }
    const personas = cs.filter((c) => c.tipo === 'persona');
    $('#lvOut').innerHTML = `<p class="mu" style="font-size:13px">${cs.length} contactos. Revisá la acción de cada uno.</p>` + cs.map((c, i) => {
      const opts = [];
      if (c.dups[0]) opts.push(['sumar', `Sumar a ${c.dups[0].p.nombre}`]);
      opts.push(['nuevo', 'Crear lead nuevo']);
      if (c.tipo === 'telefono') personas.forEach((p) => opts.push(['unir:' + p.mail, `Es ${p.nombre} (usar este teléfono)`]));
      opts.push(['omitir', 'No importar']);
      const hint = c.dups[0] ? `<p style="margin:6px 0 0;font-size:13px;color:${c.dups[0].nivel === 'seguro' ? '#FFB4B4' : 'var(--pe2)'}">${c.dups[0].nivel === 'seguro' ? 'Ya cargado' : 'Posible duplicado'}: ${esc(c.dups[0].p.nombre)}${c.tipo === 'persona' && !c.nuevas.length ? ' (sin consultas nuevas)' : ''}</p>` : '';
      const pos = c.posibles?.length ? `<p style="margin:6px 0 0;font-size:13px;color:var(--pe2)">Posible: ${esc(personas.find((p) => p.mail === c.posibles[0].mail)?.nombre || '')} (mismo aviso, ${c.posibles[0].horas} h de diferencia). Confirmalo vos.</p>` : '';
      return `<div class="g" style="padding:12px 14px;margin-top:10px"><p style="margin:0;font-weight:650">${esc(c.nombreFinal)}</p>
        <p class="mu" style="margin:2px 0 0;font-size:13px">${esc([c.telefono, c.mail].filter(Boolean).join(' · '))} · ${c.consultas.length} consulta${c.consultas.length > 1 ? 's' : ''}</p>
        <p class="mu" style="margin:2px 0 0;font-size:12px">${esc(c.consultas[0].titulo.slice(0, 70))}${c.consultas.length > 1 ? ' y más' : ''}</p>${hint}${pos}
        <select class="f" data-lv="${i}" style="margin-top:8px">${opts.map(([v, l]) => `<option value="${esc(v)}" ${(c.accion || c.accionInicial) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
    }).join('') + `<p class="err hide" id="lvErr"></p><button class="btn" id="lvGo" style="margin-top:14px">Guardar lo elegido</button>`;
    document.querySelectorAll('[data-lv]').forEach((sel) => sel.onchange = () => { cs[+sel.dataset.lv].accion = sel.value; });
    $('#lvGo').onclick = save;
  };
  const save = async () => {
    const cs = st.cands, by = new Map(cs.filter((c) => c.tipo === 'persona').map((c) => [c.mail, c]));
    const ops = []; const phoneFor = new Map();
    for (const c of cs) { const a = c.accion || c.accionInicial; if (a.startsWith('unir:')) { const t = by.get(a.slice(5)); if (t) { phoneFor.set(t.mail, c); } } }
    for (const c of cs) {
      const a = c.accion || c.accionInicial; if (a === 'omitir' || a.startsWith('unir:')) continue;
      let lineas = c.nuevas, tel = c.telefono, extra = [];
      if (a === 'nuevo') lineas = c.lineas;
      const joined = c.tipo === 'persona' ? phoneFor.get(c.mail) : null;
      if (joined) { tel = tel || joined.telefono; lineas = [...lineas, ...(a === 'nuevo' ? joined.lineas : joined.lineas.filter((l) => !(c.dups[0]?.p.notas || '').includes(l)))]; }
      ops.push({ c, a, lineas, tel });
    }
    if (!ops.length) { toast('No hay nada para guardar.', true); return; }
    $('#lvGo').disabled = true;
    let n = 0, m = 0;
    const ok = await run(async () => {
      for (const { c, a, lineas, tel } of ops) {
        if (a === 'sumar') {
          const p = c.dups[0].p; if (!lineas.length) continue;
          const patch = { notas: [p.notas, ...(c.mail && !(p.notas || '').toLowerCase().includes(c.mail) ? ['Mail: ' + c.mail] : []), ...lineas].filter(Boolean).join('\n') };
          if (!p.telefono && tel) patch.telefono = tel; if (!p.interes && c.interes) patch.interes = c.interes;
          const own = mergeOwner(p.responsable || '', 'uriel'); if (own !== (p.responsable || '')) patch.responsable = own;
          await savePerson(p.id, patch); m++;
        } else {
          const notas = [c.mail ? 'Mail: ' + c.mail : '', ...lineas].filter(Boolean).join('\n');
          const { error } = await sb.from('crm_people').insert({ nombre: c.nombreFinal, telefono: tel || '', origen: 'La Voz', interes: c.interes, notas, created_by: S.user?.email || '', responsable: 'uriel' }); if (error) throw error; n++;
        }
      }
    }, 'Listo');
    if (ok) { toast(`${n} leads nuevos, ${m} actualizados`); closeSheet(); } else $('#lvGo').disabled = false;
  };
  $('#lvFile').onchange = async (e) => {
    for (const f of e.target.files) {
      const rows = parseCsv(await f.text()), k = csvKind(rows);
      if (k === 'interesados') st.I = rows; else if (k === 'consultas') st.C = rows; else toast('No reconozco el archivo ' + f.name, true);
    }
    st.cands = buildLaVozCandidates(st.I, st.C, S.people);
    render();
  };
}

function searchFields(p) {
  const zs = new Set(p.busca_zonas || []), ts = new Set(p.busca_tipos || []);
  const chip = (attr, v, on) => `<button type="button" class="chip ${on ? 'x-on' : 'x-off'}" ${attr}="${esc(v)}">${esc(v)}</button>`;
  const sel = (name, opts, cur) => `<select class="f" name="${name}">${opts.map(([v, l]) => `<option value="${v}" ${String(cur ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  return `<div id="sf" class="${SEARCH_INTS.includes(p.interes) ? '' : 'hide'}" style="display:flex;flex-direction:column;gap:12px">
    <p class="lbl">Qué busca (activa los matches)</p>
    <p class="mu" style="margin:-6px 0 0;font-size:12px">Marcá lo que le sirve. Lo que dejes sin marcar no se tiene en cuenta.</p>
    <p class="sm" style="margin:0">Barrios</p>
    <div class="chips" style="flex-wrap:wrap">${Object.keys(ZONA_GRUPOS).map((g) => `<button type="button" class="chip x-off" data-zg="${esc(g)}">Atajo: ${esc(g)}</button>`).join('')}</div>
    <div class="chips" style="flex-wrap:wrap">${ZONAS.map((z) => chip('data-zs', z, zs.has(z))).join('')}</div>
    <p class="sm" style="margin:0">Tipo de propiedad</p>
    <div class="chips" style="flex-wrap:wrap">${TIPOS.map((t) => chip('data-ts', t, ts.has(t))).join('')}</div>
    <div class="grid2"><label class="fl">Dormitorios${sel('dmin', DORM_MIN, p.busca_dorm_min)}</label><label class="fl">Baños${sel('bmin', BANOS_MIN, p.busca_banos_min)}</label></div>
    <div class="grid2"><label class="fl">Presupuesto máximo<input class="f" name="pmax" inputmode="numeric" placeholder="Ej: 80.000" value="${p.presupuesto_max ? esc(Number(p.presupuesto_max).toLocaleString('es-AR')) : ''}"></label>
      <label class="fl">Moneda${sel('pmon', [['ARS', 'Pesos ($)'], ['USD', 'Dólares (USD)']], p.presupuesto_moneda || 'ARS')}</label></div>
    <div class="chips" style="flex-wrap:wrap"><button type="button" class="chip ${p.busca_cochera ? 'x-on' : 'x-off'}" data-tg="coch">Necesita cochera</button><button type="button" class="chip ${p.busca_mascotas ? 'x-on' : 'x-off'}" data-tg="masc">Con mascotas</button></div>
  </div>`;
}
function wireSearch(f) {
  f.querySelectorAll('[data-zs],[data-ts],[data-tg]').forEach((b) => { b.onclick = () => { b.classList.toggle('x-on'); b.classList.toggle('x-off'); }; });
  f.querySelectorAll('[data-zg]').forEach((g) => { g.onclick = () => {
    const bs = [...f.querySelectorAll('[data-zs]')].filter((b) => ZONA_GRUPOS[g.dataset.zg].includes(b.dataset.zs));
    const on = !bs.every((b) => b.classList.contains('x-on'));
    bs.forEach((b) => { b.classList.toggle('x-on', on); b.classList.toggle('x-off', !on); });
  }; });
  f.interes.addEventListener('change', () => $('#sf').classList.toggle('hide', !SEARCH_INTS.includes(f.interes.value)));
}
function readSearch(f) {
  return {
    busca_zonas: [...f.querySelectorAll('[data-zs].x-on')].map((b) => b.dataset.zs),
    busca_tipos: [...f.querySelectorAll('[data-ts].x-on')].map((b) => b.dataset.ts),
    busca_dorm_min: numOf(f.dmin.value), busca_banos_min: numOf(f.bmin.value),
    presupuesto_max: numOf(f.pmax.value), presupuesto_moneda: f.pmon.value,
    busca_cochera: f.querySelector('[data-tg="coch"]').classList.contains('x-on'),
    busca_mascotas: f.querySelector('[data-tg="masc"]').classList.contains('x-on'),
  };
}
function waDraft(p) {
  const of = offersOf(p)[0];
  return `Hola ${firstName(p.nombre)}, ¿cómo estás? Te escribo de Braier Propiedades por tu consulta${of ? ' del ' + of.name : ''}. ¿Te queda bien coordinar una visita?`;
}
// Marca / desmarca a un contacto como inmobiliaria (se comparte con Bernardo: queda en la base).
const probWhy = (p) => { const n = notesOf(p).find((x) => /marcó como problemático/.test(x.texto || '')); return n ? (n.texto.split('Motivo: ')[1] || '') : ''; };
async function setProb(p, on) {
  const v = viewer(), name = v ? who(v).label : 'Alguien';
  let why = '';
  if (on) { why = prompt('Motivo (opcional, podés dejarlo vacío)') ; if (why === null) return; why = why.trim(); }
  const et = (p.etiquetas || []).filter((t) => t !== 'problema');
  return run(async () => {
    await patchPerson(p, on ? { etiquetas: [...et, 'problema'], proxima_accion: '', proxima_fecha: null, proxima_auto: false } : { etiquetas: et });
    await addNote(p, on ? `${name} lo marcó como problemático: no seguir la conversación.${why ? ' Motivo: ' + why : ''}` : `${name} sacó la marca de problemático.`, 'registro', 'registro');
  }, on ? 'Marcado: no seguir la conversación' : 'Listo: se sacó la marca');
}
async function setInmo(p, on) {
  const v = viewer(), name = v ? who(v).label : 'Alguien';
  return run(async () => {
    await patchPerson(p, { tipo: on ? 'Colega' : 'Interesado' });
    await addNote(p, on ? `${name} lo marcó como inmobiliaria: no contestarle.` : `${name} sacó la marca de inmobiliaria: es un cliente.`, 'registro', 'registro');
  }, on ? 'Marcado como inmobiliaria' : 'Listo: ya no figura como inmobiliaria');
}
function openWaSheet(p, fromList = false) {
  const tel = waNumber(p.telefono), inmo = isInmo(p);
  // Abre WhatsApp con el chat vacío (sin texto precargado) y anota el contacto.
  const abrir = async () => {
    openWa('https://wa.me/' + (tel.length >= 10 ? tel : ''));
    const v = viewer(), patch = { etiquetas: (p.etiquetas || []).filter((t) => t !== 'sinresp') };
    if (p.estado === 'nuevo') patch.estado = 'contactado';
    if (!p.responsable && v) patch.responsable = v;
    if (await run(async () => { await addNote(p, `${who(v || 'registro').label === 'Registro' ? 'Alguien' : who(v).label} abrió el WhatsApp.`, 'whatsapp', 'registro'); await patchPerson(p, patch); }, 'Se abrió el chat de WhatsApp')) { if (fromList) closeSheet(); else openPerson(p.id); }
  };
  if (!inmo) return abrir();
  openSheet(`<div class="grab"></div><h3>Es una inmobiliaria</h3>
    <div class="inmowarn"><b>Es una inmobiliaria.</b> Acordate: a estos contactos no se les contesta. Si igual querés escribirle, seguí.</div>
    <div class="grid2"><button class="btn2" id="waNo">Cancelar</button><button class="btn" id="waGo" style="background:#7F1D1D">Escribir igual</button></div>`);
  $('#waNo').onclick = () => fromList ? closeSheet() : openPerson(p.id);
  $('#waGo').onclick = abrir;
}
/* Cómo viene el lead según la charla: quién escribió último y cuándo (al instante) más lo que leyó la rutina (avance). Una sola burbuja. */
const waDe = (p) => { const c = S.wa?.get(p.id); return c && (c.ultimo_in || c.ultimo_out) ? c : null; };
const waEscribio = (p) => !!waDe(p)?.ultimo_in;
const WA_AV = { toca: ['Te toca contestar', 'am'], interesado: ['Muestra interés', 've'], pensando: ['Lo está pensando', 'ce'], espera: ['Esperando que conteste', 'gr'], nocontesto: ['No contestó', 'gr'], frio: ['Se enfrió', 'az'], no_interesa: ['No le interesa', 'gr'], complicado: ['Ojo, complicado', 'ro'] };
function waAvance(p) {
  const c = waDe(p); if (!c || isInmo(p) || p.tipo === 'Propietario' || ['cerrado', 'descartado'].includes(p.estado)) return '';
  const te = c.ultimo_in && (!c.ultimo_out || c.ultimo_in > c.ultimo_out), dias = (Date.now() - new Date(te ? c.ultimo_in : c.ultimo_out)) / 864e5;
  const vale = c.avance && (!c.ultimo_in || c.avance_at >= c.ultimo_in);  // si después escribió otra vez, lo leído quedó viejo
  if (c.avance === 'complicado' || isProb(p)) return 'complicado';
  if (vale && (c.avance === 'no_interesa' || c.avance === 'frio')) return c.avance;
  if (te) return 'toca';
  return dias >= 10 ? 'frio' : c.avance === 'pensando' ? 'pensando' : dias >= 3 ? 'nocontesto' : c.avance === 'interesado' ? 'interesado' : 'espera';
}
const waChip = (p) => { const k = waAvance(p); return k ? `<span class="wav2 ${WA_AV[k][1]}">${WA_AV[k][0]}</span>` : ''; };
const waFalta = (p) => /^Falta: (.+)$/m.exec(waDe(p)?.resumen || '')?.[1] || '';
/* WhatsApp (solo lectura): resumen de la charla y los últimos mensajes. La app no puede mandar nada desde acá. */
function waBox(p) {
  const c = S.wa?.get(p.id); if (!c || !(c.ultimo_in || c.ultimo_out)) return '';
  const espera = c.ultimo_in && (!c.ultimo_out || c.ultimo_in > c.ultimo_out);
  return `<div class="g wabox"><div class="row"><p class="lbl" style="margin:0">WhatsApp</p><span class="wast ${espera ? 'esp' : ''}">${espera ? 'Espera tu respuesta' : 'Le contestaste'} · ${esc(fmtAgo(espera ? c.ultimo_in : c.ultimo_out))}</span></div>
    ${(() => { const k = waAvance(p) === 'toca' ? c.avance : waAvance(p); return WA_AV[k] ? `<div class="wavr"><span class="wav2 ${WA_AV[k][1]}">${WA_AV[k][0]}</span>${c.avance_motivo && k === c.avance ? `<span>${esc(c.avance_motivo)}</span>` : ''}</div>` : ''; })()}
    ${c.resumen ? `<p class="wares">${esc(c.resumen)}</p>` : '<p class="mu" style="margin:0;font-size:13px">Todavía sin resumen: se arma en la próxima revisión.</p>'}
    <details id="waDet"><summary>Ver últimos mensajes</summary><div class="wamsgs" id="waMsgs"><p class="mu" style="margin:0;font-size:13px">Cargando…</p></div></details></div>`;
}
function wireWaBox(p) {
  const d = $('#waDet'); if (!d) return;
  d.ontoggle = async () => {
    if (!d.open || d.dataset.ok) return; d.dataset.ok = 1;
    const { data, error } = await sb.from('crm_wa_mensajes').select('id,direccion,texto,fecha,borrado').eq('tel_key', S.wa.get(p.id).tel_key).order('fecha', { ascending: false }).limit(40);
    const box = $('#waMsgs'); if (!box) return;
    if (error) { delete d.dataset.ok; box.innerHTML = '<p class="mu" style="margin:0;font-size:13px">No se pudieron cargar. Cerrá y volvé a abrir.</p>'; return; }
    box.innerHTML = [...data].reverse().map((m) => `<div class="wam ${m.direccion}"><span>${m.borrado ? '<i>Mensaje borrado</i>' : esc(m.texto)}</span><small>${esc(fmtAgo(m.fecha))}</small></div>`).join('') || '<p class="mu" style="margin:0;font-size:13px">Sin mensajes.</p>';
    box.scrollTop = box.scrollHeight;
  };
}
function openPerson(id, keep = false) {
  const p = S.people.find((x) => x.id === id); if (!p) return;
  if (!viewer()) { askViewer(() => openPerson(id)); return; }
  const ofs = offersOf(p), lm = lastMove(p), tags = p.etiquetas || [], notes = notesOf(p), resp = p.responsable || '';
  const lvl = (o) => S.links.find((l) => l.person_id === p.id && l.property_id === o.pid && l.operation === o.op)?.interes_nivel || 0;
  const summary = searchSummary(p) || p.busca || '';
  const cs = consultasDe(p), inmo = isInmo(p), prob = isProb(p);
  openSheet(`<div class="grab"></div>
    <div class="row" id="pnameRow"><button class="pname" id="pNameEdit" aria-label="Editar nombre"><h3 style="min-width:0;font-size:22px;margin:0">${esc(p.nombre)}</h3><span class="pen">${ICON.pen}</span></button><span class="badge e-${esc(p.estado)}">${esc(cap(p.estado))}</span></div>
    <form id="pNameF" class="pnamef" hidden><input class="f" name="n" value="${esc(p.nombre)}" aria-label="Nombre" autocomplete="off"><button class="btn" type="submit" style="width:auto;padding:0 16px">Guardar</button><button class="btn2" type="button" id="pNameX" style="width:auto;padding:0 14px">✕</button></form>
    ${prob ? `<div class="probbox"><p class="t">⛔ PROBLEMÁTICO · NO SEGUIR</p><p class="d">${probWhy(p) ? '<b>Motivo:</b> ' + esc(probWhy(p)) + '<br>' : ''}Ojo con lo que se le dice: cualquier respuesta, pensarla bien o consultarla antes entre Uriel y Bernardo. No le llegan recordatorios ni aparece en "Para hoy".</p><button class="btn2" id="probOff">Sacar la marca</button></div>` : ''}
    ${inmo ? `<div class="inmobox"><p class="t">INMOBILIARIA · NO CONTESTAR</p><p class="d">Esta persona es de otra inmobiliaria, no es un cliente. Se ve en rojo en toda la lista.</p><button class="btn2" id="inmoOff">Es un cliente: sacar la marca</button></div>` : ''}
    <p class="mu" style="margin:-6px 0 0;font-size:13px">Llegó por <b style="color:var(--tx)">${esc(origenLabel(p, true))}</b> · ${esc(fmtAgo(p.created_at))}${p.telefono ? ' · ' + esc(p.telefono) : ''}</p>
    <div class="pcon"><p class="lbl" style="margin:0">Consultó por</p>
      ${ofs.length ? ofs.map((o) => `<a class="pconp" href="#ficha/${encodeURIComponent(o.key)}"><span><b>${esc(o.name)}</b> <span class="mu">· ${esc(o.op)}</span></span><i>›</i></a>`).join('') : cs.length ? cs.map((c) => `<p style="margin:0;font-size:15px;font-weight:600">${esc(c.titulo)}</p>`).join('') : '<p class="mu" style="margin:0;font-size:14px">Sin propiedad asociada</p>'}
      ${summary ? `<p class="mu" style="margin:2px 0 0;font-size:13px">Busca: ${esc(summary)}</p>` : ''}</div>
    ${p.telefono ? `<div class="grid2"><button class="btn wa ${inmo ? 'dim' : ''}" id="pWa">WhatsApp</button><a class="btn2 ${inmo ? 'dim' : ''}" id="pCall" href="tel:${esc(p.telefono.replace(/[^\d+]/g, ''))}">Llamar</a></div>`
      : '<p class="mu" style="margin:0;font-size:13px">Sin teléfono cargado. Agregalo en "Editar datos" para poder escribirle.</p>'}
    ${waBox(p)}
    ${S.visOk ? `<div class="g pvis" style="padding:10px 14px;display:flex;flex-direction:column;gap:8px"><div class="row"><p class="lbl" style="margin:0">Visitas</p>${visPend().some((v) => v.person_id === p.id) ? '' : '<button class="vbtn" id="vAgendar">📅 Agendar visita</button>'}</div>
      ${visPend().filter((v) => v.person_id === p.id).map((v) => `<div class="vrow p"><span class="vtx"><b>${esc(visLabel(v))}</b>${visProp(v) ? ' · ' + esc(visProp(v)) : ''}<small>Va ${esc(WHO[v.quien]?.label || '')}</small></span><span class="vact"><button class="vtag ${v.confirmada ? 'ok' : ''}" data-vconf="${esc(v.id)}">${v.confirmada ? 'Confirmó ✓' : 'Sin confirmar'}</button><button class="link" data-vcancel="${esc(v.id)}">Cancelar</button></span></div>`).join('')}
      ${visPend().some((v) => v.person_id === p.id) ? '<button class="btn2" id="vAgendar">📅 Agendar visita</button>' : ''}</div>` : ''}
    <div class="chips pest" role="group" aria-label="Estado">${ESTADOS.map((e) => `<button class="chip ${p.estado === e ? 'on' : ''}" data-pest="${e}">${cap(e)}</button>`).join('')}</div>
    <div class="g pnotes" style="padding:10px 14px;display:flex;flex-direction:column;gap:8px">
      <p class="lbl" style="margin:0">Notas</p>
      <div class="pnin"><textarea class="f" id="pNote" rows="2" placeholder="Ej: lo llamé, viene el sábado a ver el dúplex" aria-label="Nueva nota"></textarea><button class="btn" id="pNoteGo" aria-label="Guardar nota">Guardar</button></div>
      <div class="notes">${notes.map((n) => { const w = noteWho(n); return `<div class="note ${w.ev ? 'nev nev-' + w.ev : ''}"><span class="wav sm ${w.cls}">${esc(w.ini)}</span><div style="flex:1;min-width:0"><p class="mu" style="margin:0;font-size:12px"><b style="color:var(--tx)">${esc(w.label)}</b> · ${esc(fmtAgo(n.created_at))}</p><p class="${n.autor === 'registro' && !w.ev ? 'auto' : ''}" style="margin:2px 0 0;font-size:14px;line-height:1.45;white-space:pre-line;word-break:break-word">${esc(noteText(n.texto))}</p></div></div>`; }).join('')}
      ${p.notas ? `<div class="note"><span class="wav sm w-reg">•</span><div style="flex:1;min-width:0"><p class="mu" style="margin:0;font-size:12px"><b style="color:var(--tx)">Primera consulta</b> · ${esc(fmtAgo(p.created_at))}</p><p style="margin:2px 0 0;font-size:14px;line-height:1.45;white-space:pre-line;word-break:break-word">${esc(p.notas)}</p></div></div>` : ''}
      ${!notes.length && !p.notas ? '<p class="mu" style="margin:0;font-size:13px">Todavía no hay notas.</p>' : ''}</div>
    </div>
    <div class="grid2">${inmo ? '<span></span>' : `<button class="btn2 inmobtn" id="inmoOn">${ICON.inmo}Inmobiliaria</button>`}${prob ? '<span></span>' : `<button class="btn2 probbtn" id="probOn">${ICON.stop}Problemático</button>`}</div>
    <details class="g" style="padding:14px 16px"><summary style="font-weight:650;cursor:pointer">Editar datos, búsqueda y propiedad</summary>
    <form id="pf" style="display:flex;flex-direction:column;gap:12px;margin-top:12px" novalidate>
      <div class="grid2"><label class="fl">Próxima acción<input class="f" name="proxima_accion" value="${esc(p.proxima_accion)}" placeholder="Llamar"></label>
      <label class="fl">Cuándo<input class="f" type="datetime-local" name="proxima_fecha" value="${esc(toLocalInput(p.proxima_fecha))}"></label></div>
      <div class="grid2"><label class="fl">Tipo<select class="f" name="tipo">${TIPOS_P.map((t) => `<option value="${t}" ${p.tipo === t ? 'selected' : ''}>${TIPO_P_LBL[t] || t}</option>`).join('')}</select></label>
      <label class="fl">Interés<select class="f" name="interes">${INTERES.map((t) => `<option value="${t}" ${p.interes === t ? 'selected' : ''}>${t || 'Sin definir'}</option>`).join('')}</select></label></div>
      ${searchFields(p)}
      <label class="fl">Origen<select class="f" name="origen">${(ORIGENES.includes(p.origen) ? ORIGENES : [p.origen, ...ORIGENES]).map((o) => `<option value="${esc(o)}" ${p.origen === o ? 'selected' : ''}>${esc(o === 'ZonaProp' ? 'Zona Prop' : o)}</option>`).join('')}</select></label>
      <label class="fl">Nombre<input class="f" name="nombre" value="${esc(p.nombre)}"></label>
      <label class="fl">Teléfono<input class="f" name="telefono" inputmode="tel" value="${esc(p.telefono)}"></label>
      <label class="fl">Primera consulta<textarea class="f" name="notas" style="min-height:96px">${esc(p.notas)}</textarea></label>
      <div class="fl">Propiedad (se vincula sola con el aviso; solo si hay que corregirla)
        ${ofs.map((o) => `<div class="row" style="margin-top:6px"><span style="min-width:0">${esc(o.name)} <span class="mu">· ${esc(o.op)}</span></span><button type="button" class="link" data-unlink="${esc(o.key)}">Quitar</button></div>`).join('')}
        <div class="row" style="gap:8px;margin-top:6px"><select class="f" id="addOf" style="flex:1">${offerOptions()}</select><button type="button" class="btn2" id="addOfBtn" style="width:auto;padding:0 16px">Vincular</button></div></div>
      <button class="btn" type="submit">Guardar cambios</button></form></details>
    <button class="btn2" id="deact" style="color:#FFC9C9">Archivar persona</button>`, { keep });
  $('#sheet').dataset.person = p.id; delete $('#sheet').dataset.lead; history.replaceState({ sheet: 1, person: p.id }, '');
  wireWaBox(p);
  const again = () => openPerson(p.id, true);
  const wa = $('#pWa'); if (wa) wa.onclick = () => openWaSheet(p);
  const qOn = $('#probOn'); if (qOn) qOn.onclick = async () => { if (await setProb(p, true)) again(); };
  const qOff = $('#probOff'); if (qOff) qOff.onclick = async () => { if (await setProb(p, false)) again(); };
  const iOn = $('#inmoOn'); if (iOn) iOn.onclick = async () => { if (await setInmo(p, true)) again(); };
  const iOff = $('#inmoOff'); if (iOff) iOff.onclick = async () => { if (await setInmo(p, false)) again(); };
  const nf = $('#pNameF'), nr = $('#pnameRow');
  $('#pNameEdit').onclick = () => { nr.hidden = true; nf.hidden = false; nf.n.focus(); nf.n.select(); };
  $('#pNameX').onclick = () => { nf.hidden = true; nr.hidden = false; };
  nf.onsubmit = async (e) => { e.preventDefault(); const v = nf.n.value.trim(); if (!v) { toast('El nombre no puede quedar vacío.', true); return; } if (v === p.nombre) { $('#pNameX').click(); return; } if (await run(() => patchPerson(p, { nombre: v }), 'Nombre guardado')) again(); };
  const call = $('#pCall'); if (call) call.addEventListener('click', () => { addNote(p, `${WHO[viewer()].label} lo llamó por teléfono.`, 'llamada', 'registro').then(reloadSoon).catch(() => {}); });
  document.querySelectorAll('[data-presp]').forEach((b) => b.onclick = async () => {
    const k = b.dataset.presp; if (k === resp) return;
    if (await run(() => patchPerson(p, { responsable: k }), k ? 'Ahora lo sigue ' + WHO[k].label : 'Quedó sin asignar')) again();
  });
  const vag = $('#vAgendar'); if (vag) vag.onclick = () => openAgendar(p);
  document.querySelectorAll('[data-vconf]').forEach((b) => b.onclick = async () => { const v = S.visitas.find((x) => x.id === b.dataset.vconf); if (v && await visSet(v.id, { confirmada: !v.confirmada }, v.confirmada ? 'Quedó sin confirmar' : 'Confirmada')) again(); });
  document.querySelectorAll('[data-vcancel]').forEach((b) => b.onclick = async () => { if (confirm('¿Cancelar esta visita?') && await visSet(b.dataset.vcancel, { estado: 'cancelada' }, 'Visita cancelada')) again(); });
  document.querySelectorAll('[data-pest]').forEach((b) => b.onclick = async () => {
    if (b.dataset.pest === p.estado) return;
    if (await run(() => patchPerson(p, { estado: b.dataset.pest }), 'Estado actualizado')) again();
  });
  document.querySelectorAll('[data-ptag]').forEach((b) => b.onclick = async () => {
    const t = b.dataset.ptag, next = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t];
    if (await run(() => patchPerson(p, { etiquetas: next }), tags.includes(t) ? 'Etiqueta sacada' : 'Etiqueta puesta')) again();
  });
  document.querySelectorAll('[data-plvl]').forEach((b) => b.onclick = async () => {
    const [pid, op, k] = b.dataset.plvl.split('|'), n = Number(k);
    const cur = S.links.find((l) => l.person_id === p.id && l.property_id === pid && l.operation === op)?.interes_nivel;
    if (await run(async () => { const { error } = await sb.from('crm_person_offers').update({ interes_nivel: cur === n ? null : n }).match({ person_id: p.id, property_id: pid, operation: op }); if (error) throw error; }, 'Interés guardado')) again();
  });
  document.querySelectorAll('[data-pquick]').forEach((b) => b.onclick = () => { const t = $('#pNote'); t.value = t.value.trim() ? t.value.trim() + '. ' + b.dataset.pquick : b.dataset.pquick; t.focus(); });
  $('#pNoteGo').onclick = async () => {
    const t = $('#pNote').value.trim(); if (!t) { toast('Escribí algo primero.', true); return; }
    $('#pNoteGo').disabled = true;
    if (await run(() => addNote(p, t), `Nota guardada. ${viewer() === 'papa' ? 'Uriel' : 'Bernardo'} ya la puede ver.`)) again(); else $('#pNoteGo').disabled = false;
  };
  const f = $('#pf');
  wireSearch(f);
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!f.nombre.value.trim()) { toast('El nombre no puede quedar vacío.', true); return; }
    const patch = { nombre: f.nombre.value.trim(), telefono: f.telefono.value.trim(), notas: f.notas.value, tipo: f.tipo.value,
      interes: f.interes.value, origen: f.origen.value, proxima_accion: f.proxima_accion.value.trim(),
      proxima_fecha: f.proxima_fecha.value ? new Date(f.proxima_fecha.value).toISOString() : null, ...readSearch(f) };
    if (await run(() => patchPerson(p, patch))) again();
  };
  document.querySelectorAll('[data-unlink]').forEach((b) => b.onclick = async () => {
    const [pid, op] = b.dataset.unlink.split('|');
    if (await run(async () => { const { error } = await sb.from('crm_person_offers').delete().match({ person_id: p.id, property_id: pid, operation: op }); if (error) throw error; }, 'Propiedad quitada')) again();
  });
  $('#addOfBtn').onclick = async () => {
    const v = $('#addOf').value; if (!v) return;
    const [pid, op] = v.split('|');
    if (await run(async () => { const { error } = await sb.from('crm_person_offers').upsert({ person_id: p.id, property_id: pid, operation: op }); if (error) throw error; }, 'Propiedad vinculada')) again();
  };
  const de = $('#deact'); let armed = false;
  de.onclick = async () => {
    if (!armed) { armed = true; de.textContent = 'Tocá de nuevo para archivar'; return; }
    if (await run(() => patchPerson(p, { activo: false }), 'Persona archivada')) closeSheet();
  };
}

/* ---------- Captaciones externas ---------- */
const extPrice = (e) => e.precio ? fmtMoney(e.precio, e.moneda) : '';
function vExternas() {
  const act = S.externals.filter((e) => e.activa).length;
  top('Propiedades', `Captaciones externas · ${act} ${act === 1 ? 'activa' : 'activas'}`);
  const f = ['Todas', 'Venta', 'Alquiler', 'Temporal', 'Archivadas'];
  $('#main').innerHTML = `<div class="view">
    <div class="fpanel">${segProps('externas')}
    <label class="search g">${ICON.search}<input id="eq" placeholder="Buscar por barrio o contacto" value="${esc(S.eq)}" aria-label="Buscar captación"></label>
    <div class="chips opc">${f.map((o) => `<button class="chip ${S.eop === o ? 'on' : ''}" data-act="eop" data-v="${o}">${o}<span class="cnt" data-c="${o}"></span></button>`).join('')}</div></div>
    <div class="list" id="elist"></div><div style="height:60px"></div></div>`;
  const inp = $('#eq');
  inp.addEventListener('input', debounce(() => { S.eq = inp.value; listExternas(); }, 150));
  listExternas();
  $('#shareBar').innerHTML = `<button class="fab" data-act="newExt" aria-label="Nueva captación externa">${ICON.plus}</button>`;
}
function listExternas() {
  const q = S.eq.trim().toLowerCase(), arch = S.eop === 'Archivadas';
  const hit = S.externals.filter((e) => !q || [e.propiedad, e.zona, e.tipo, e.contacto].join(' ').toLowerCase().includes(q));
  setCounts((o) => o === 'Archivadas' ? hit.filter((e) => !e.activa).length : hit.filter((e) => e.activa && (o === 'Todas' || e.operation === o)).length);
  const rows = hit.filter((e) => (arch ? !e.activa : e.activa) && (arch || S.eop === 'Todas' || e.operation === S.eop));
  $('#elist').innerHTML = rows.length ? rows.map((e) => `<button class="item card" data-act="ext" data-id="${esc(e.id)}">
      <div class="row" style="margin-bottom:8px"><span class="opk opk-${esc(e.operation)}">${esc(e.operation)}</span><span class="badge">${esc(e.contacto_tipo)}</span></div>
      <p class="t">${esc(e.propiedad)}</p>
      <p class="s">${esc([e.tipo, e.zona, e.dormitorios === 0 ? 'Monoambiente' : e.dormitorios ? e.dormitorios + (e.dormitorios === 1 ? ' dorm.' : ' dorms.') : ''].filter(Boolean).join(' · ') || 'Sin datos de la propiedad')}</p>
      <div class="row" style="margin-top:10px"><p style="margin:0;font-size:17px;font-weight:650">${esc(extPrice(e) || 'Precio a confirmar')}</p>
      <p class="mu" style="margin:0;font-size:13px;text-align:right">${esc([e.contacto, e.comision ? 'Comisión ' + e.comision : ''].filter(Boolean).join(' · '))}</p></div></button>`).join('')
    : `<p class="empty">${S.externals.length ? 'No hay captaciones con ese filtro.' : 'Todavía no cargaste captaciones externas. Tocá + para agregar una propiedad de otra inmobiliaria, un colega o un dueño.'}</p>`;
}
function openExternal(id = '') {
  const e = id ? S.externals.find((x) => x.id === id) : null; if (id && !e) return;
  const v = (k) => esc(e && e[k] != null ? e[k] : '');
  const sel = (name, opts, cur) => `<select class="f" name="${name}">${opts.map(([val, l]) => `<option value="${esc(val)}" ${String(cur ?? '') === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const wa = e && e.telefono ? waNumber(e.telefono) : '';
  openSheet(`<div class="grab"></div><h3>${e ? 'Captación externa' : 'Nueva captación externa'}</h3>
    ${e && (wa.length >= 10 || e.link) ? `<div class="grid2">${wa.length >= 10 ? `<a class="btn2" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : '<span></span>'}${e.link ? `<a class="btn2" href="${esc(e.link)}" target="_blank" rel="noopener">Ver aviso</a>` : '<span></span>'}</div>` : ''}
    <form id="xf" style="display:flex;flex-direction:column;gap:12px" novalidate>
      <div class="grid2"><label class="fl">De quién es${sel('contacto_tipo', CONTACTOS.map((c) => [c, c]), e?.contacto_tipo || 'Inmobiliaria')}</label>
        <label class="fl">Operación${sel('operation', ['Venta', 'Alquiler', 'Temporal'].map((c) => [c, c]), e?.operation || 'Venta')}</label></div>
      <label class="fl">Nombre del contacto<input class="f" name="contacto" autocomplete="off" placeholder="Inmobiliaria, colega o dueño" value="${v('contacto')}"></label>
      <label class="fl">Teléfono<input class="f" name="telefono" inputmode="tel" placeholder="351 555 1234" value="${v('telefono')}"></label>
      <label class="fl">Propiedad<input class="f" name="propiedad" autocomplete="off" placeholder="Depto 2 dorm. en Nueva Córdoba" value="${v('propiedad')}"></label>
      <div class="grid2"><label class="fl">Tipo${sel('tipo', [['', 'Sin definir'], ...TIPOS.map((t) => [t, t])], e?.tipo)}</label>
        <label class="fl">Barrio${sel('zona', [['', 'Sin definir'], ...ZONAS.map((z) => [z, z])], e?.zona)}</label></div>
      <div class="grid2"><label class="fl">Dormitorios${sel('dormitorios', [['', 'Sin dato'], ['0', 'Monoambiente'], ...[1, 2, 3, 4, 5, 6].map((n) => [String(n), String(n)])], e?.dormitorios)}</label>
        <label class="fl">Baños${sel('banos', [['', 'Sin dato'], ...[1, 2, 3, 4, 5].map((n) => [String(n), String(n)])], e?.banos)}</label></div>
      <div class="grid2"><label class="fl">Precio<input class="f" name="precio" inputmode="numeric" placeholder="Ej: 85.000" value="${e?.precio ? esc(Number(e.precio).toLocaleString('es-AR')) : ''}"></label>
        <label class="fl">Moneda${sel('moneda', [['USD', 'Dólares (USD)'], ['ARS', 'Pesos ($)']], e?.moneda || 'USD')}</label></div>
      <label class="fl">Comisión<input class="f" name="comision" placeholder="Ej: 50/50, 3% o A convenir" value="${v('comision')}"></label>
      <label class="fl">Enlace del aviso<input class="f" name="link" inputmode="url" placeholder="https://…" value="${v('link')}"></label>
      <label class="fl">Notas<textarea class="f" name="notas" style="min-height:80px">${v('notas')}</textarea></label>
      <p class="mu" style="margin:-4px 0 0;font-size:12px">Los matches con tus leads se calculan solos. Al contacto nunca se le mandan datos del lead.</p>
      <p class="err hide" id="xErr"></p>
      <button class="btn" type="submit">Guardar</button></form>
    ${e ? `<button class="btn2" id="xarch" style="${e.activa ? 'color:#FFC9C9' : ''}">${e.activa ? 'Archivar captación' : 'Reactivar captación'}</button>` : ''}`);
  const f = $('#xf');
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f)), err = $('#xErr');
    if (!d.contacto.trim() || !d.propiedad.trim()) { err.textContent = 'Completá el nombre del contacto y la propiedad.'; err.classList.remove('hide'); return; }
    const intOrNull = (x) => x === '' ? null : parseInt(x, 10);
    const row = { contacto_tipo: d.contacto_tipo, operation: d.operation, contacto: d.contacto.trim(), telefono: d.telefono.trim(), propiedad: d.propiedad.trim(),
      tipo: d.tipo, zona: d.zona || null, dormitorios: intOrNull(d.dormitorios), banos: intOrNull(d.banos), precio: numOf(d.precio), moneda: d.moneda,
      comision: d.comision.trim(), link: d.link.trim(), notas: d.notas.trim() };
    f.querySelector('button[type=submit]').disabled = true;
    const ok = await run(async () => {
      const r = e ? await sb.from('crm_external_listings').update(row).eq('id', e.id) : await sb.from('crm_external_listings').insert({ ...row, created_by: S.user?.email || '' });
      if (r.error) throw r.error;
    }, 'Captación guardada. Se revisan los matches solos.');
    if (ok) closeSheet(); else f.querySelector('button[type=submit]').disabled = false;
  };
  const ar = $('#xarch');
  if (ar) { let armed = !e.activa ? true : false; ar.onclick = async () => {
    if (!armed) { armed = true; ar.textContent = 'Tocá de nuevo para archivar'; return; }
    if (await run(async () => { const r = await sb.from('crm_external_listings').update({ activa: !e.activa }).eq('id', e.id); if (r.error) throw r.error; }, e.activa ? 'Captación archivada' : 'Captación reactivada')) closeSheet();
  }; }
}

/* ---------- Matches ---------- */
const MF = [['nuevo', 'Para revisar'], ['preparado', 'Preparados'], ['enviado', 'Enviados'], ['descartado', 'Descartados']];
function matchParts(m) {
  const p = S.people.find((x) => x.id === m.person_id); if (!p) return null;
  const ext = m.external_id ? S.externals.find((e) => e.id === m.external_id) : null;
  const o = ext ? null : S.byKey.get(m.property_id + '|' + m.operation);
  if (!ext && !o) return null;
  return { p, ext, o };
}
function vMatches() {
  top('Matches', 'Leads que coinciden con propiedades', { back: 'Inicio', right: '<button class="link" data-act="mrefresh" style="padding:8px 4px;color:#0A1619">Actualizar</button>' });
  const rows = S.matches.filter(matchParts);
  const cnt = (k) => rows.filter((m) => m.estado === k).length;
  const cur = rows.filter((m) => m.estado === S.mf);
  $('#main').innerHTML = `<div class="view">
    <div class="chips">${MF.map(([k, l]) => `<button class="chip ${S.mf === k ? 'on' : ''}" data-act="mf" data-v="${k}">${l} · ${cnt(k)}</button>`).join('')}</div>
    <div class="list">${cur.length ? cur.map(matchCard).join('') : `<p class="empty">${S.mf === 'nuevo' ? (S.people.some(hasSearch) ? 'No hay matches para revisar por ahora. Se actualizan solos cuando cambia un lead, una propiedad o una captación.' : 'Todavía no hay matches. Cargá qué busca cada lead (zonas, tipo, presupuesto) y aparecen acá.') : 'Nada en esta lista.'}</p>`}</div>
    <div style="height:40px"></div></div>`;
}
function matchCard(m) {
  const { p, ext, o } = matchParts(m);
  const name = ext ? ext.propiedad : o.name, op = ext ? ext.operation : o.op;
  const price = ext ? extPrice(ext) : o.price, zona = ext ? ext.zona : o.d.zona;
  const when = m.prepared_at ? fmtWhen(m.prepared_at) : '';
  let btns = '';
  if (m.estado === 'nuevo') btns = ext
    ? `<div class="grid2"><button class="btn" style="height:46px;font-size:14px" data-act="mprep" data-id="${esc(m.id)}" data-to="lead">Mensaje al lead</button><button class="btn2" style="height:46px;font-size:14px" data-act="mprep" data-id="${esc(m.id)}" data-to="ext">Mensaje al externo</button></div>`
    : `<button class="btn" style="height:46px;font-size:15px" data-act="mprep" data-id="${esc(m.id)}" data-to="lead">Preparar mensaje</button>`;
  else if (m.estado === 'preparado') btns = `<div class="grid2"><button class="btn2" style="height:46px;font-size:14px" data-act="mprep" data-id="${esc(m.id)}" data-to="lead">Abrir WhatsApp</button><button class="btn" style="height:46px;font-size:14px" data-act="mdone" data-id="${esc(m.id)}">Marcar enviado</button></div>${ext ? `<button class="btn2" style="height:42px;font-size:13px" data-act="mprep" data-id="${esc(m.id)}" data-to="ext">Mensaje al externo</button>` : ''}`;
  else if (m.estado === 'descartado') btns = `<button class="btn2" style="height:44px;font-size:14px" data-act="mrec" data-id="${esc(m.id)}">Recuperar</button>`;
  return `<div class="card" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">
    <div class="row"><span style="display:flex;gap:8px;align-items:center"><span class="opk opk-${esc(op)}">${esc(op)}</span>${ext ? `<span class="badge">Externa · ${esc(ext.contacto_tipo)}</span>` : ''}</span>${m.estado === 'enviado' || m.estado === 'preparado' ? `<span class="mu" style="font-size:12px">${esc(m.estado === 'enviado' ? 'Enviado' : 'Preparado')}${when ? ' · ' + esc(when) : ''}</span>` : ''}</div>
    <div style="min-width:0"><p class="t" style="margin:0;font-size:16px;font-weight:650">${esc(p.nombre)}</p>
      <p class="s" style="margin:3px 0 0">${esc(name)}</p>
      <p class="s" style="margin:3px 0 0">${esc([zona, price].filter(Boolean).join(' · '))}</p></div>
    ${m.motivo ? `<p style="margin:0;font-size:13px;color:var(--pe2)">Coincide: ${esc(m.motivo)}</p>` : ''}
    ${m.revisar ? `<p class="mwarn" style="margin:0;font-size:13px">A confirmar antes de ofrecer: ${esc(m.revisar)}</p>` : ''}
    ${btns}
    ${m.estado === 'nuevo' || m.estado === 'preparado' ? `<button class="link" style="align-self:flex-start;color:rgba(237,244,246,.7)" data-act="mdisc" data-id="${esc(m.id)}">Descartar</button>` : ''}
  </div>`;
}
function msgLead(p, o) {
  const b = shareBlocks(o); warmShareImage(o.pid);
  return [`Hola ${firstName(p.nombre)}, ¿cómo estás? Te escribo de Braier Propiedades. Tengo *${o.name}*, ${opText(o.op)}, y creo que encaja con lo que estás buscando.`, b.precio, b.lugar, b.datos, b.link, '¿Querés que coordinemos una visita?', b.firma].filter(Boolean).join('\n\n');
}
function msgLeadExternal(p, e) {
  const bits = [e.tipo, e.zona, e.dormitorios === 0 ? 'Monoambiente' : e.dormitorios ? e.dormitorios + (e.dormitorios === 1 ? ' dormitorio' : ' dormitorios') : '', e.banos ? e.banos + (e.banos === 1 ? ' baño' : ' baños') : ''].filter(Boolean);
  return `Hola ${firstName(p.nombre)}, ¿cómo estás? Te escribo de Braier Propiedades. Tengo una opción que puede interesarte: ${e.propiedad}, ${opText(e.operation)}${extPrice(e) ? ' por ' + extPrice(e) : ''}.` +
    (bits.length ? `\n${bits.join(' · ')}` : '') + `\n\n¿Querés que te pase más información?\nBraier Propiedades · WhatsApp +54 9 351 719 1888`;
}
// Mensaje a la inmobiliaria, colega o dueño: nunca recibe datos del lead.
function msgToExternal(e) {
  const donde = [opText(e.operation), e.zona ? 'en ' + e.zona : ''].filter(Boolean).join(' ');
  const comis = e.contacto_tipo === 'Inmobiliaria' || e.contacto_tipo === 'Colega' ? ' Si sigue disponible, ¿trabajás con comisión compartida?' : '';
  return `Hola ${firstName(e.contacto)}, ¿cómo estás? Te escribo de Braier Propiedades. Vi tu propiedad "${e.propiedad}" (${donde}) y tengo un cliente interesado en algo así. ¿Sigue disponible?${comis}\n\nQuedo atento, ¡gracias!`;
}
async function setMatch(id, estado) {
  const patch = { estado }; if (estado === 'preparado') patch.prepared_at = new Date().toISOString();
  const { error } = await sb.from('crm_matches').update(patch).eq('id', id);
  if (error) throw error;
}
function prepMatch(id, to) {
  const m = S.matches.find((x) => x.id === id), parts = m && matchParts(m); if (!parts) return;
  const { p, ext, o } = parts;
  const toExt = to === 'ext' && ext;
  const tel = toExt ? ext.telefono : p.telefono;
  const text = toExt ? msgToExternal(ext) : ext ? msgLeadExternal(p, ext) : msgLead(p, o);
  const hasTel = waNumber(tel).length >= 10;
  openWa(waLink(tel, text));
  const msg = hasTel ? 'WhatsApp abierto con el mensaje listo. Nada se envía solo.' : 'Falta el teléfono: elegí el contacto dentro de WhatsApp.';
  if (m.estado === 'nuevo') run(() => setMatch(m.id, 'preparado'), msg); else toast(msg);
}

/* ---------- Cambios ---------- */
const byLabel = (c) => c.viewer && WHO[c.viewer] ? WHO[c.viewer].label : (c.created_by && !['importado', 'carga inicial'].includes(c.created_by) && c.created_by.includes('@') ? c.created_by.split('@')[0] : '');
// Cambios hechos por una persona desde la app y que el otro todavía no vio
// Quién hizo el cambio: Uriel, Bernardo o Claude y lo automático (importaciones, sincronización, web).
const chWho = (c) => c.viewer === 'uriel' ? 'uriel' : c.viewer === 'papa' ? 'papa' : /claude/i.test(c.created_by || '') ? 'auto' : c.created_by === 'braieruriel@gmail.com' ? 'uriel' : 'auto';
const CH_F = [['todos', 'Todos'], ['uriel', 'Uriel'], ['papa', 'Bernardo'], ['auto', 'Claude y automático']];
const isNewChange = (c, since) => !!since && c.fecha_registro > since && String(c.created_by || '').includes('@') && c.viewer !== viewer();
const unseenChanges = () => { const since = store.get('crm-ch-seen') || ''; return S.changes.filter((c) => isNewChange(c, since)).length; };
function vCambios() {
  top('Cambios', 'Qué cambió y cuándo');
  const since = S.chSince ?? (S.chSince = store.get('crm-ch-seen') || '');
  const groups = new Map(), f = S.chWho || 'todos', cnt = (k) => k === 'todos' ? S.changes.length : S.changes.filter((c) => chWho(c) === k).length;
  const lista = S.changes.filter((c) => f === 'todos' || chWho(c) === f), max = S.chMax || 60;
  for (const c of lista.slice(0, max)) { const k = new Date(c.fecha_registro).toDateString(); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
  const fbar = `<div class="fpanel"><div class="chips opc opfit chfil">${CH_F.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="chWho" data-v="${k}">${l}<span class="cnt">${cnt(k)}</span></button>`).join('')}</div></div>`;
  $('#main').innerHTML = `<div class="view">${fbar}${groups.size ? [...groups.values()].map((list) => `<p class="lbl">${esc(fmtDay(list[0].fecha_registro))}</p>
    <div class="list">${list.map((c) => `<a class="item card chc" ${c.property_id ? `href="#ficha/${encodeURIComponent(c.property_id + '|' + c.operation)}"` : ''}>
      <div class="row" style="align-items:flex-start"><p class="t">${esc(c.property_id ? offerName(c.property_id, c.operation) : 'General')}</p><span class="badge" style="font-size:11px">${esc(c.categoria)}</span></div>
      <p class="s">${isNewChange(c, since) ? '<span class="new">Nuevo</span> ' : ''}${esc(c.concepto)}${byLabel(c) ? ' · ' + esc(byLabel(c)) : ''}</p>
      ${c.valor_nuevo ? `<p style="margin:8px 0 0;font-size:14px;line-height:1.45;word-break:break-word">${c.valor_anterior ? `<span style="color:rgba(237,244,246,.6);text-decoration:line-through">${esc(c.valor_anterior.slice(0, 140))}</span>  →  ` : ''}<span style="font-weight:650;color:var(--pe2)">${esc(c.valor_nuevo.slice(0, 220))}</span></p>` : ''}
    </a>`).join('')}</div>`).join('') : `<p class="empty">${f === 'todos' ? 'Sin cambios registrados.' : 'No hay cambios de esta persona en los últimos registros.'}</p>`}${lista.length > max ? `<button class="btn2" data-act="chMas">Ver más cambios (${lista.length - max})</button>` : ''}<div style="height:40px"></div></div>`;
  if (S.changes[0]) store.set('crm-ch-seen', S.changes[0].fecha_registro);
}

/* ---------- hojas emergentes ---------- */
function openSheet(html, { keep = false } = {}) {
  clearTimeout(shT);
  const ov = $('#ov'), sh = $('#sheet'), y = sh.scrollTop, abierta = sh.classList.contains('show'), lead = abierta && (sh.dataset.person || sh.dataset.lead);
  delete sh.dataset.person; delete sh.dataset.lead; delete sh.dataset.port; delete sh.dataset.sub; if (lead) sh.dataset.lead = lead; // abierta desde un lead: "Volver" lleva de nuevo al lead
  if (!(history.state && history.state.sheet)) { history.replaceState({ v: 1, base: 1 }, ''); history.pushState({ sheet: 1 }, ''); } else if (history.state.person) history.replaceState({ sheet: 1 }, '');
  sh.innerHTML = html.replace('<div class="grab"></div>', `<div class="shb"><button type="button" class="back" data-act="sheetBack">${ICON.back}Volver</button><span class="grab"></span></div>`); ov.classList.remove('hide'); sh.classList.remove('hide'); sh.scrollTop = keep ? y : 0;
  requestAnimationFrame(() => { ov.classList.add('show'); sh.classList.add('show'); });
}
let shT; // cierre pendiente: si se abre otra hoja antes, no la borra
function closeSheet(instant = false) {
  const ov = $('#ov'), sh = $('#sheet'); clearTimeout(shT);
  ov.classList.remove('show'); sh.classList.remove('show');
  const done = () => { if (sh.classList.contains('show')) return; ov.classList.add('hide'); sh.classList.add('hide'); sh.innerHTML = ''; };
  if (instant) done(); else shT = setTimeout(done, 300);
}
function sheetVolver() { const { lead: l, sub } = $('#sheet').dataset; if (sub && S.byKey.has(sub)) { openFiTxt(S.byKey.get(sub), 'po'); return; } if (l && S.people.some((p) => p.id === l)) openPerson(l); else closeSheet(); }
$('#ov').addEventListener('click', () => closeSheet());
function openEdit({ title, value = '', multi = false, hint = '', placeholder = '', mode = '', onSave }) {
  openSheet(`<div class="grab"></div><h3>${esc(title)}</h3>
    <form id="ef" style="display:flex;flex-direction:column;gap:12px" novalidate>
      ${multi ? `<textarea class="f" name="v" rows="8" aria-label="${esc(title)}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>` : `<input class="f" name="v" value="${esc(value)}" aria-label="${esc(title)}" placeholder="${esc(placeholder)}"${mode ? ` inputmode="${mode}"` : ''}>`}
      ${hint ? `<p class="mu" style="margin:-4px 0 0;font-size:12px">${esc(hint)}</p>` : ''}
      <div class="grid2"><button type="button" class="btn2" id="efc">Cancelar</button><button class="btn" type="submit">Guardar</button></div></form>`);
  const f = $('#ef'); const inp = f.v;
  setTimeout(() => { inp.focus(); if (!multi) inp.select(); }, 320);
  $('#efc').onclick = () => closeSheet();
  f.onsubmit = async (e) => { e.preventDefault(); const v = inp.value.trim(); if (v === String(value).trim()) { closeSheet(); return; } f.querySelector('button[type=submit]').disabled = true; if (await onSave(v)) closeSheet(); else f.querySelector('button[type=submit]').disabled = false; };
}

/* ---------- Agenda de visitas (1.49.0) ---------- */
const VIS_RES = { gusto: 'Le gustó', piensa: 'Lo piensa', no_interesa: 'No le interesó', no_fue: 'No fue' };
const visDia = (d) => { const t = today0(), x = new Date(d); x.setHours(0, 0, 0, 0); const n = Math.round((x - t) / 864e5);
  return n === 0 ? 'hoy' : n === 1 ? 'mañana' : n === -1 ? 'ayer' : cap(x.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' }).replace('.', '').replace(/-/g, '/')); };
const visHora = (d) => new Date(d).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
const visLabel = (v) => `${visDia(v.fecha_hora)} ${visHora(v.fecha_hora)}`;
const visProp = (v) => (v.property_id && v.operation ? offerName(v.property_id, v.operation) : '');
const visPend = () => (S.visitas || []).filter((v) => v.estado === 'agendada');
function visitaMsg(p, v, pedir) {
  const pr = visProp(v), d = new Date(v.fecha_hora);
  const dia = d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `Hola ${firstName(p.nombre)}, ${pedir ? 'te escribo para confirmar' : 'te confirmo'} la visita${pr ? ' a ' + pr : ''} el ${dia} a las ${visHora(d)}. ¿Me confirmás que podés? ¡Gracias!`;
}
function visitasInicio() {
  if (!S.visOk) return '';
  const t0 = today0().getTime(), fin = t0 + 2 * 864e5, now = Date.now(), me = viewer();
  const prox = visPend().filter((v) => { const t = new Date(v.fecha_hora).getTime(); return t >= t0 && t < fin && t > now - 36e5; });
  const pend = visPend().filter((v) => new Date(v.fecha_hora).getTime() <= now - 36e5 && (!me || v.quien === me)).slice(0, 5);
  const row = (v) => { const p = S.people.find((x) => x.id === v.person_id); if (!p) return '';
    const dup = prox.some((w) => w.id !== v.id && w.quien === v.quien && Math.abs(new Date(w.fecha_hora) - new Date(v.fecha_hora)) < 36e5);
    return `<div class="vrow"><button class="vmain" data-act="visOpen" data-p="${esc(p.id)}"><span class="vh">${visHora(v.fecha_hora)}</span><span class="vtx"><b>${esc(firstName(p.nombre))}</b>${visProp(v) ? ' · ' + esc(visProp(v)) : ''}<small>Va ${esc(WHO[v.quien]?.label || '')} · ${esc(visDia(v.fecha_hora))}${dup ? ' · <i class="vwarn">⚠ misma hora que otra</i>' : ''}</small></span></button>
      <span class="vact"><button class="vtag ${v.confirmada ? 'ok' : ''}" data-act="visConf" data-id="${esc(v.id)}">${v.confirmada ? 'Confirmó ✓' : 'Sin confirmar'}</button>${!v.confirmada && p.telefono ? `<button class="vwa" data-act="visPedir" data-id="${esc(v.id)}">Pedir confirmación</button>` : ''}</span></div>`; };
  let h = '';
  if (prox.length) h += `<div class="g visbox"><p class="lbl">📅 Visitas · hoy y mañana</p>${prox.map(row).join('')}</div>`;
  if (pend.length) h += `<div class="g visbox"><p class="lbl">¿Cómo le fue? (${pend.length})</p>${pend.map((v) => { const p = S.people.find((x) => x.id === v.person_id); if (!p) return '';
    return `<div class="vq"><p class="vqn"><b>${esc(p.nombre)}</b>${visProp(v) ? ' · ' + esc(visProp(v)) : ''}<small>Visita ${esc(visLabel(v))}</small></p><div class="vqb">${Object.entries(VIS_RES).map(([k, l]) => `<button class="chip" data-act="visRes" data-id="${esc(v.id)}" data-r="${k}">${l}</button>`).join('')}</div></div>`; }).join('')}</div>`;
  return h;
}
function openAgendar(p) {
  if (!S.visOk) { toast('La agenda de visitas todavía no está lista en la base.', true); return; }
  const ofs = offersOf(p), now = new Date();
  const dias = Array.from({ length: 7 }, (_, i) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; });
  const horas = ['09:00', '10:00', '11:00', '12:00', '15:00', '16:00', '17:00', '18:00'];
  let dia = dias[0], hora = '', quien = viewer() || 'uriel';
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  openSheet(`<div class="grab"></div><h3>Agendar visita</h3><p class="mu" style="margin:-6px 0 0;font-size:13px">${esc(p.nombre)}</p>
    <p class="lbl" style="margin:0">Día</p><div class="opts c4" id="vDia">${dias.map((d, i) => `<button class="opt ${i === 0 ? 'on' : ''}" data-i="${i}">${esc(i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : cap(d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')) + ' ' + d.getDate())}</button>`).join('')}</div>
    <label class="fl">Otro día<input class="f" type="date" id="vDiaOtro" min="${ymd(now)}"></label>
    <p class="lbl" style="margin:0">Hora</p><div class="opts c4" id="vHora">${horas.map((h) => `<button class="opt" data-h="${h}">${h}</button>`).join('')}</div>
    <label class="fl">Otra hora<input class="f" type="time" id="vHoraOtra"></label>
    <p class="lbl" style="margin:0">Quién va</p><div class="opts c2" id="vQuien">${['uriel', 'papa'].map((k) => `<button class="opt ${k === quien ? 'on' : ''}" data-q="${k}">${WHO[k].label}</button>`).join('')}</div>
    <label class="fl">Propiedad<select class="f" id="vProp">${ofs.length ? ofs.map((o, i) => `<option value="${esc(o.key)}" ${i === 0 ? 'selected' : ''}>${esc(o.name)} · ${esc(o.op)}</option>`).join('') : offerOptions()}</select></label>
    <div class="grid2"><button class="btn2" id="vX">Cancelar</button><button class="btn wa" id="vOk">Guardar</button></div>`);
  const sh = $('#sheet'), pick = (sel, attr, fn) => sh.querySelectorAll(sel + ' .opt').forEach((b) => { b.onclick = () => { sh.querySelectorAll(sel + ' .opt').forEach((x) => x.classList.toggle('on', x === b)); fn(b.dataset[attr]); }; });
  pick('#vDia', 'i', (i) => { dia = dias[+i]; $('#vDiaOtro').value = ''; });
  pick('#vHora', 'h', (h) => { hora = h; $('#vHoraOtra').value = ''; });
  pick('#vQuien', 'q', (q) => { quien = q; });
  $('#vDiaOtro').onchange = (e) => { if (!e.target.value) return; const [y, m, d] = e.target.value.split('-').map(Number); dia = new Date(y, m - 1, d); sh.querySelectorAll('#vDia .opt').forEach((x) => x.classList.remove('on')); };
  $('#vHoraOtra').onchange = (e) => { hora = e.target.value; sh.querySelectorAll('#vHora .opt').forEach((x) => x.classList.remove('on')); };
  $('#vX').onclick = () => closeSheet();
  $('#vOk').onclick = async () => {
    if (!hora) { toast('Elegí la hora.', true); return; }
    const [hh, mm] = hora.split(':').map(Number), when = new Date(dia); when.setHours(hh, mm, 0, 0);
    if (when.getTime() < Date.now() - 5 * 60000) { toast('Esa hora ya pasó. Elegí otra.', true); return; }
    const pr = $('#vProp').value, [pid, op] = pr ? pr.split('|') : [null, null];
    const choque = visPend().find((v) => v.quien === quien && Math.abs(new Date(v.fecha_hora) - when) < 36e5);
    if (choque && !confirm(`${WHO[quien].label} ya tiene una visita a las ${visHora(choque.fecha_hora)}. ¿Agendar igual?`)) return;
    $('#vOk').disabled = true;
    const v = { person_id: p.id, property_id: pid, operation: op, fecha_hora: when.toISOString(), quien, created_by: S.user?.email || '' };
    const ok = await run(async () => {
      const { error } = await sb.from('crm_visitas').insert(v); if (error) throw error;
      if (p.estado !== 'visita') await patchPerson(p, { estado: 'visita' });
      await addNote(p, `Visita agendada: ${visLabel(v)} con ${WHO[quien].label}${pid ? ' (' + offerName(pid, op) + ')' : ''}.`, 'registro', 'registro');
    }, 'Visita agendada');
    if (!ok) { $('#vOk').disabled = false; return; }
    if (!p.telefono) { closeSheet(); return; }
    openSheet(`<div class="grab"></div><h3>Visita agendada ✓</h3><p class="mu" style="margin:-6px 0 0;font-size:14px">${esc(visLabel(v))} · va ${esc(WHO[quien].label)}. Te voy a avisar antes de ir.</p>
      <button class="btn wa" id="vWa">Mandarle la confirmación por WhatsApp</button><button class="btn2" id="vDone">Listo</button>`);
    $('#vWa').onclick = () => { openWa(waLink(p.telefono, visitaMsg(p, v, false))); closeSheet(); };
    $('#vDone').onclick = () => closeSheet();
  };
}
async function visSet(id, patch, okMsg) {
  return run(async () => { const { error } = await sb.from('crm_visitas').update(patch).eq('id', id); if (error) throw error; }, okMsg);
}
async function visResultado(v, res) {
  const p = S.people.find((x) => x.id === v.person_id); if (!p) return;
  if (res === 'no_interesa' && !confirm(`¿Descartar a ${p.nombre}? Podés volver a activarlo después.`)) return;
  const txt = { gusto: 'Le gustó la visita.', piensa: 'Quedó en pensarlo después de la visita.', no_interesa: 'No le interesó después de la visita.', no_fue: 'No fue a la visita.' }[res];
  const en = (d) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(10, 0, 0, 0); return x.toISOString(); };
  const ok = await run(async () => {
    const { error } = await sb.from('crm_visitas').update({ estado: res === 'no_fue' ? 'cancelada' : 'hecha', resultado: res }).eq('id', v.id); if (error) throw error;
    await addNote(p, `${txt} (${visLabel(v)})`, 'registro', 'registro');
    if (res === 'gusto') await patchPerson(p, { proxima_accion: 'Avanzar: le gustó la visita', proxima_fecha: en(2) });
    else if (res === 'piensa') await patchPerson(p, { proxima_accion: 'Seguimiento: lo está pensando', proxima_fecha: en(3) });
    else if (res === 'no_interesa') await patchPerson(p, { estado: 'descartado' });
  }, 'Anotado');
  if (ok && res === 'no_fue') openAgendar(p);
}

// Se cuentan solo clientes: las inmobiliarias no son leads.
const clientes = () => S.people.filter((p) => !isInmo(p));

/* ---------- copiar texto ---------- */
async function copyText(t) {
  if (!t) { toast('No hay texto para copiar.', true); return; }
  try { await navigator.clipboard.writeText(t); }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove();
    if (!ok) { toast('No se pudo copiar. Mantené apretado el texto.', true); return; }
  }
  toast('Copiado. Listo para pegar.');
}

/* ---------- selectores ---------- */
/* Salud del sistema: muestra si cada conexión automática está viva. Solo lee datos ya cargados. */
function minsAgo(iso) { return iso ? Math.round((Date.now() - new Date(iso)) / 60000) : null; }
function agoText(m) {
  if (m == null) return 'nunca';
  if (m < 1) return 'hace menos de 1 minuto';
  if (m < 60) return 'hace ' + m + (m === 1 ? ' minuto' : ' minutos');
  const h = Math.round(m / 60); if (h < 48) return 'hace ' + h + (h === 1 ? ' hora' : ' horas');
  return 'hace ' + Math.round(h / 24) + ' días';
}
function healthAlert() {
  const sy = S.sync; if (!sy || !sy.lastPull) return '';
  const m = minsAgo(sy.lastPull); if (m <= 60) return '';
  return `<button class="g" data-act="settings" style="display:block;width:100%;text-align:left;padding:12px 16px;font-size:13px;line-height:1.45;border-color:rgba(255,120,120,.55)">
    <b>🔴 La copia a planilla y Docs no responde</b><br><span class="mu">Última señal ${esc(agoText(m))}. Si sigue así, la base puede pausarse a los 7 días y la web quedaría sin propiedades. Avisale a Claude.</span></button>`;
}
function syncSummary() {
  const row = (dot, title, sub) => `<div style="display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid rgba(255,255,255,.08)"><span>${dot}</span><span style="min-width:0"><b style="font-weight:600">${title}</b><span class="mu" style="display:block;font-size:12px">${sub}</span></span></div>`;
  const out = [];
  const sy = S.sync;
  if (!sy || !sy.lastPull) out.push(row('🟡', 'Copia a planilla y Docs', 'Todavía no está conectada.'));
  else {
    const items = [...sy.byKey.values()], m = minsAgo(sy.lastPull);
    const err = items.filter((x) => x.estado === 'error').length, pend = items.filter((x) => x.estado !== 'ok' && x.estado !== 'error').length;
    out.push(row(m <= 20 ? '🟢' : m <= 60 ? '🟡' : '🔴', 'Copia a planilla y Docs',
      `${m <= 20 ? 'Funcionando' : 'Sin señal'} · última revisión ${esc(agoText(m))}<br>${items.length - err - pend} al día${pend ? ' · ' + pend + ' copiándose' : ''}${err ? ' · ' + err + ' con error' : ''}`));
  }
  // Zona Prop: el script corre una vez por día y solo avisa cuando trae consultas
  const last = new Map();
  for (const p of S.people) { const mm = /^script:([^@]+)@/.exec(p.created_by || ''); if (mm && (!last.has(mm[1]) || p.created_at > last.get(mm[1]))) last.set(mm[1], p.created_at); }
  if (last.size) {
    const lines = [...last.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([c, t]) => `${esc(c)}: última consulta ${esc(agoText(minsAgo(t)))}`);
    const oldest = Math.max(...[...last.values()].map(minsAgo));
    out.push(row(oldest > 4 * 1440 ? '🟡' : '🟢', 'Consultas de Zona Prop (1 vez por día, 8 h)', lines.join('<br>') + (oldest > 4 * 1440 ? '<br>Alguna cuenta lleva más de 4 días sin consultas: puede ser normal o que el script se frenó.' : '')));
  }
  const tas = S.people.filter((p) => p.created_by === 'web:tasacion');
  out.push(tas.length ? row('🟢', 'Pedidos de tasación de la web', `${tas.length} recibido${tas.length === 1 ? '' : 's'} · el último ${esc(agoText(minsAgo(tas[0].created_at)))}`)
    : row('🟡', 'Pedidos de tasación de la web', 'Pendiente: todavía no entran solos al CRM. Se conectan cuando esté la compu con Chrome; mientras, se ven en el Panel de la web.'));
  out.push(row('🟡', 'Copia de seguridad diaria de leads y notas', 'Pendiente: se arma cuando esté la compu con Chrome.'));
  return `<div class="g" style="padding:6px 16px 4px;font-size:13px;line-height:1.45"><b style="display:block;padding:6px 0 2px">Salud del sistema</b>${out.join('')}</div>`;
}

/* ---------- avisos de cambios (notificaciones silenciosas) ---------- */
// La clave pública del aviso la genera y guarda el servidor (función crm-push); la app se la pide.
async function pushKey() { const r = await fetch(`${SUPABASE_URL}/functions/v1/crm-push?pubkey=1`); if (!r.ok) throw new Error('No se pudo preparar el aviso.'); return (await r.json()).key; }
const urlB64 = (b64) => { const raw = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function pushSub() { try { const reg = await navigator.serviceWorker.ready; return await reg.pushManager.getSubscription(); } catch { return null; } }
// 'nosupport' | 'install' | 'denied' | 'off' | 'on'
async function pushState() {
  if (!pushSupported()) return /iPhone|iPad|iPod/i.test(navigator.userAgent) && !isStandalone() ? 'install' : 'nosupport';
  if (Notification.permission === 'denied') return 'denied';
  return (await pushSub()) ? 'on' : 'off';
}
async function pushOn() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Los avisos quedaron bloqueados. Activalos en los Ajustes del celular.');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(await pushKey()) });
  const j = sub.toJSON();
  const { error } = await sb.from('crm_push_subs').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, viewer: viewer(), user_email: S.user?.email || '', ua: navigator.userAgent.slice(0, 200) }, { onConflict: 'endpoint' });
  if (error) { await sub.unsubscribe().catch(() => {}); throw error; }
}
async function pushOff() {
  const sub = await pushSub(); if (!sub) return;
  await sb.from('crm_push_subs').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}
// Si cambia "quién usa este dispositivo", el aviso se actualiza para no avisarte de tus propios cambios.
async function syncPushViewer() {
  try { if (!pushSupported() || !S.user) return; const sub = await pushSub(); if (sub) await sb.from('crm_push_subs').update({ viewer: viewer() }).eq('endpoint', sub.endpoint); } catch {}
}
const pushText = {
  install: 'En iPhone o iPad: tocá Compartir → "Agregar a inicio" y abrí el CRM desde ese ícono. Después activalos acá.',
  nosupport: 'Este navegador no permite avisos. Probá desde el ícono del CRM instalado en el celular.',
  denied: /Android/i.test(navigator.userAgent) ? 'Están bloqueados. Tocá el candado junto a la dirección → Permisos → Notificaciones → Permitir.' : 'Están bloqueados. Activalos en Ajustes del celular → Notificaciones → CRM Braier.',
};
const pushSubtitle = (st) => pushText[st] || (st === 'on' ? `Activados en este dispositivo. Te avisan cuando ${viewer() === 'papa' ? 'Uriel' : 'Bernardo'} cambia algo, sin sonido.` : `Te avisa sin sonido cuando ${viewer() === 'papa' ? 'Uriel' : 'Bernardo'} cambia algo.`);
async function togglePush() {
  const row = $('#push'); if (!row) return;
  const st = await pushState();
  if (st !== 'on' && st !== 'off') { toast(pushText[st] || 'No disponible en este dispositivo.', true); return; }
  if (st === 'off' && !viewer()) { askViewer(() => openSettings()); return; }
  row.disabled = true;
  try { st === 'on' ? await pushOff() : await pushOn(); toast(st === 'on' ? 'Avisos desactivados en este dispositivo.' : 'Avisos activados. Te llegan sin sonido.'); }
  catch (e) { console.warn(e); toast(e?.message || 'No se pudieron activar los avisos.', true); }
  row.disabled = false;
  const now = await pushState(); $('#push .sw')?.classList.toggle('on', now === 'on'); const sub = $('#pushSub'); if (sub) sub.textContent = pushSubtitle(now);
}
function openSettings() {
  const lite = litePref();
  openSheet(`<div class="grab"></div><h3>Ajustes</h3>
    <p class="mu" style="margin:-6px 0 0;font-size:13px">${esc(S.user?.email || '')}</p>
    <div class="g" style="padding:2px 16px"><button class="lrow" id="lite"><span>Modo liviano<span class="mu" style="display:block;font-size:12px">Sin desenfoque, más fluidez</span></span><span class="sw ${lite ? 'on' : ''}"></span></button>
    <button class="lrow" id="push"><span>Avisos de cambios<span class="mu" id="pushSub" style="display:block;font-size:12px;padding-right:10px">Revisando…</span></span><span class="sw"></span></button>
    <button class="lrow" id="pw"><span>Cambiar contraseña</span><span class="mu">Cambiar</span></button>
    <a class="lrow" href="${WEB}/admin/" target="_blank" rel="noopener"><span>Panel de la web</span><span class="mu">Abrir</span></a></div>
    ${syncSummary()}
    <button class="btn2" id="out">Cerrar sesión</button>
    <p class="mu" style="margin:0;font-size:12px;text-align:center">CRM Braier · versión ${VERSION}</p>`);
  $('#lite').onclick = () => { const on = !litePref(); store.set('crm-lite', on ? '1' : '0'); applyTheme(); $('#lite .sw').classList.toggle('on', on); };
  $('#out').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
  $('#pw').onclick = () => openPassword();
  $('#push').onclick = togglePush;
  pushState().then((st) => { $('#push .sw')?.classList.toggle('on', st === 'on'); const sub = $('#pushSub'); if (sub) sub.textContent = pushSubtitle(st); });
}

function openPassword() {
  openSheet(`<div class="grab"></div><h3>Cambiar contraseña</h3><form id="pf2" style="display:flex;flex-direction:column;gap:12px" novalidate>
    <label class="fl">Contraseña nueva<input class="f" name="a" type="password" autocomplete="new-password" placeholder="Mínimo 8 caracteres"></label>
    <label class="fl">Repetila<input class="f" name="b" type="password" autocomplete="new-password"></label>
    <p class="mu" style="margin:-4px 0 0;font-size:12px">También cambia la clave del panel de la web. Si tu papá usa tu mismo usuario, avisale la nueva.</p>
    <div class="grid2"><button type="button" class="btn2" id="pfc">Cancelar</button><button class="btn" type="submit">Guardar</button></div></form>`);
  const f = $('#pf2');
  $('#pfc').onclick = () => closeSheet();
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const a = f.a.value, b = f.b.value;
    if (a.length < 8) { toast('Usá al menos 8 caracteres.', true); return; }
    if (a !== b) { toast('Las dos contraseñas no coinciden.', true); return; }
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) { toast(/different from the old/i.test(error.message) ? 'La nueva tiene que ser distinta de la actual.' : 'No se pudo cambiar. Probá de nuevo.', true); return; }
    toast('Contraseña cambiada.'); closeSheet();
  };
}

/* ---------- acciones ---------- */
// Recuerda qué secciones de la ficha están abiertas y el borrador de "Info nueva" (la pantalla se vuelve a dibujar al guardar).
document.addEventListener('toggle', (e) => { const t = e.target; if (t.matches?.('details[data-d]')) S.fOpen[t.dataset.d] = t.open; }, true);
document.addEventListener('input', (e) => { if (e.target.id === 'infoTxt') S.infoDraft[e.target.dataset.k] = e.target.value; });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, { view, arg } = route(), o = view === 'ficha' ? S.byKey.get(arg) : view === 'completar' && arg ? S.byKey.get(arg) : null;
  switch (act) {
    case 'sheetBack': sheetVolver(); break;
    case 'back': if (view === 'completar') { volver = true; location.hash = 'completar'; } else if (view === 'rapidas') { volver = true; location.hash = 'rapidas'; } else if (view === 'personas') { S.personOffer = null; S.fProp = null; render(); } else history.length > 1 ? history.back() : (location.hash = view === 'matches' ? 'inicio' : 'propiedades'); break;
    case 'settings': openSettings(); break;
    case 'op': S.op = b.dataset.v; render(); break;
    case 'pf': S.pf = b.dataset.v; S.personOffer = null; S.fProp = null; break;
    case 'fclear': S.pf = 'Todos'; S.fResp = 'todos'; S.fInt = 'Todas'; S.fTipo = null; S.fTag = null; S.fOrig = null; S.fProp = null; S.fInmo = ''; S.fWa = ''; S.fWhen = ''; S.personOffer = null; render(); break;
    case 'pwa': { const p = S.people.find((x) => x.id === b.dataset.id); if (!p) break; if (!viewer()) askViewer(() => openWaSheet(p, true)); else openWaSheet(p, true); break; }
    case 'viewer': setViewer(b.dataset.v); render(); toast('Usando como ' + WHO[b.dataset.v].label); break;
    case 'laVoz': openLaVoz(); break;
    case 'newLead': openNewLead(view === 'ficha' ? arg : (S.personOffer || '')); break;
    case 'person': openPerson(b.dataset.id); break;
    case 'newProp': openNewProp(); break;
    case 'hLf': H.lf = b.dataset.v; H.set = null; H.yo.clear(); H.mas = {}; hRe(); break;
    case 'hVi': H.vi = b.dataset.v; H.yo.clear(); hRe(); break;
    case 'hAb': H.ab = H.ab === b.dataset.v ? null : b.dataset.v; hRe(); break;
    case 'hMas': H.mas[b.dataset.v] = (H.mas[b.dataset.v] || 10) + 30; hRe(); break;
    case 'hWa': { const p = S.people.find((x) => x.id === b.dataset.id); if (!p) break; if (!viewer()) askViewer(() => hWa(p)); else hWa(p); break; }
    case 'hUndo': { const u = H.undo; if (!u) break; H.undo = null; H.yo.delete(u.id); run(() => savePerson(u.id, u.patch), 'Vuelve a sin contestar'); break; }
    case 'hCf': H.cf = b.dataset.v; hRe(); break;
    case 'hOrdC': H.ord = b.dataset.v; store.set('crm-cord', H.ord); hRe(); break;
    case 'hTx': H.tx = b.dataset.v; hRe(); break;
    case 'hQ': { const r = document.querySelector(`.hqr[data-q="${CSS.escape(b.dataset.v)}"]`); if (!r) break; r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.remove('mira'); void r.offsetWidth; r.classList.add('mira'); r.querySelector('input')?.focus({ preventScroll: true }); break; }
    case 'hA': hTap(b); break;
    case 'hGu': hGuardar(S.byKey.get(b.dataset.k)); break;
    case 'hCarg': { const x = S.byKey.get(b.dataset.k); if (x) { const t = wrText(x), now = new Date().toISOString(), v = viewer(); wrSave(x, { revisada_at: now, revisada_por: v, revisada_texto: t, cargada_at: now, cargada_por: v, cargada_texto: t }, 'Anotada como cargada'); } break; }
    case 'hNs': H.ns = b.dataset.v; H.det = null; hRe(); break;
    case 'hPer': H.per = +b.dataset.v; H.det = null; hRe(); break;
    case 'hDet': H.det = H.det === b.dataset.v ? null : b.dataset.v; hRe(); break;
    case 'hVer': { const x = hD[b.dataset.v]; if (x) { H.set = { t: x.t, ids: new Set(x.ids) }; H.yo.clear(); H.vi = 'todos'; H.mas = {}; location.hash = 'inicio'; } break; }
    case 'visOpen': openPerson(b.dataset.p); break;
    case 'visConf': { const v = S.visitas.find((x) => x.id === b.dataset.id); if (v) visSet(v.id, { confirmada: !v.confirmada }, v.confirmada ? 'Quedó sin confirmar' : 'Confirmada'); break; }
    case 'visPedir': { const v = S.visitas.find((x) => x.id === b.dataset.id), p = v && S.people.find((x) => x.id === v.person_id); if (p?.telefono) openWa(waLink(p.telefono, visitaMsg(p, v, true))); break; }
    case 'visRes': { const v = S.visitas.find((x) => x.id === b.dataset.id); if (v) visResultado(v, b.dataset.r); break; }
    case 'chWho': S.chWho = b.dataset.v; S.chMax = 60; render(); break;
    case 'chMas': S.chMax = (S.chMax || 60) + 60; hRe(); break;
    case 'cardPc': e.preventDefault(); e.stopPropagation(); location.hash = hIr(b.dataset.k); break;
    case 'cardLeads': case 'cardPubs': case 'cardOwner': case 'cardDrive': {
      e.preventDefault(); e.stopPropagation();
      const co = S.byKey.get(b.dataset.k); if (!co) break;
      if (act === 'cardDrive') { if (co.d.drive_url) window.open(co.d.drive_url, '_blank', 'noopener'); else location.hash = 'ficha/' + encodeURIComponent(co.key); break; }
      if (act === 'cardLeads') { S.personOffer = co.key; S.fProp = co.key; S.pf = 'Todos'; S.fResp = 'todos'; S.fInt = 'Todas'; S.fTipo = null; S.fTag = null; S.fOrig = null; S.fInmo = ''; S.fWa = ''; S.fWhen = ''; S.pq = ''; location.hash = 'personas'; }
      else if (act === 'cardPubs') { Object.assign(S.pubF, { miss: false, old: false, op: 'Todas', zona: 'Todas', vista: 'tabla' }); S.pubFocus = { k: co.key, l: e.target.closest('.prport i')?.className.match(/pp-(\w+)/)?.[1] || '' }; location.hash = 'publicaciones'; }
      else if (co.d.owner_id) { S.ownFocus = co.d.owner_id; location.hash = 'propietarios'; }
      else openPickOwner(co);
      break;
    }
    case 'leadsOf': S.personOffer = arg; S.fProp = arg; S.pf = 'Todos'; S.fResp = 'todos'; S.fInt = 'Todas'; S.fTipo = null; S.fTag = null; S.fOrig = null; S.fInmo = ''; S.fWa = ''; S.fWhen = ''; S.pq = ''; location.hash = 'personas'; break;
    case 'share': if (o) openShare(o); break;
    case 'status': if (o && b.dataset.v !== o.status) run(() => saveOffer(o, { commercial_status: b.dataset.v }), 'Estado guardado. Se ve en la web.'); break;
    case 'editDT': if (o) { const k = b.dataset.k; openEdit({ title: b.dataset.l, value: o.d[k] || '', multi: true, onSave: (v) => run(() => saveDetail(o, { [k]: v })) }); } break;
    case 'editWeb': if (o) { const k = b.dataset.k; openEdit({ title: b.dataset.l, value: k === 'description' ? o.desc : o.contract, multi: true, hint: 'Este texto se publica en la web.', onSave: (v) => run(() => saveOffer(o, { [k]: v }), 'Guardado. Se ve en la web.') }); } break;
    case 'matches': location.hash = 'matches'; break;
    case 'mf': S.mf = b.dataset.v; vMatches(); break;
    case 'mprep': prepMatch(b.dataset.id, b.dataset.to); break;
    case 'mdone': run(() => setMatch(b.dataset.id, 'enviado'), 'Marcado como enviado'); break;
    case 'mdisc': run(() => setMatch(b.dataset.id, 'descartado'), 'Match descartado'); break;
    case 'mrec': run(() => setMatch(b.dataset.id, 'nuevo'), 'Match recuperado'); break;
    case 'mrefresh': run(async () => { const { error } = await sb.rpc('crm_match_refresh'); ensuciar('crm_matches'); if (error) throw error; }, 'Matches actualizados'); break;
    case 'seg': location.hash = b.dataset.v; break;
    case 'ownf': openOwnerFilter(); break;
    case 'pord': { S.pOrd = S.pOrd === 'nuevas' ? 'leads' : 'nuevas'; try { localStorage.setItem('crm-pord', S.pOrd); } catch {} toast(S.pOrd === 'nuevas' ? 'Ordenadas por últimas adquisiciones' : 'Ordenadas por más interesados'); render(); break; }
    case 'ownNew': openOwnerForm(null); break;
    case 'own': openOwner(b.dataset.id); break;
    case 'pickOwner': if (o) openPickOwner(o); break;
    case 'pubf': S.pubF[b.dataset.v] = !S.pubF[b.dataset.v]; vPubs(); break;
    case 'falf': S.falF[b.dataset.v] = !S.falF[b.dataset.v]; vFalt(); break;
    case 'falCol': S.falF.col = S.falF.col === b.dataset.v ? null : b.dataset.v; vFalt(); break;
    case 'pubVista': S.pubF.vista = b.dataset.v; vPubs(); break;
    case 'zpCta': S.pubF.cta = b.dataset.v; pubRefresh(); break;
    case 'zpEdit': { const zo = S.byKey.get(b.dataset.key); if (zo) zpEdit(zo); break; }
    case 'zpFin': { const zo = S.byKey.get(b.dataset.key); if (zo) zpFin(zo, b.dataset.c); break; }
    case 'zpUndo': zpDeshacer(); break;
    case 'zpAdd': zpAdd(b.dataset.c); break;
    case 'zpNew': { const c = zpPide(); if (c) zpAdd(c); break; }
    case 'pubTap': pubTap(b.dataset.key, b.dataset.l); break;
    case 'eop': S.eop = b.dataset.v; render(); break;
    case 'newExt': openExternal(); break;
    case 'ext': openExternal(b.dataset.id); break;
    case 'fe': if (o) openFe(o, b.dataset.k); break;
    case 'fiTxt': if (o) openFiTxt(o, b.dataset.k); break;
    case 'fiCp': if (o) fiCopia(o, b.dataset.k, b); break;
    case 'statusPick': if (o) openStatusPick(o); break;
    case 'pregAns': { const q = pqFind(b.dataset.id); if (q) pregTap(q, +b.dataset.i); break; }
    case 'pregNum': { const q = pqFind(b.dataset.id); if (q) pregNumOk(q, +b.dataset.i); break; }
    case 'pregMul': { const q = pqFind(b.dataset.id); if (q) pregMulOk(q); break; }
    case 'pqEstado': { const o = S.byKey.get(b.dataset.k); if (o) openStatusPick(o); break; }
    case 'pregOtra': { const q = pqFind(b.dataset.id); if (!q) break; S.pqNum = null; const go = () => pregWrite(q); if (!viewer()) askViewer(go); else go(); break; }
    case 'goPreg': location.hash = '#preguntas'; break;
    case 'wrQ': S.wrF.q = S.wrF.q === b.dataset.v ? null : b.dataset.v; render(); break;
    case 'wrP': S.wrF.p = S.wrF.p === b.dataset.v ? null : b.dataset.v; render(); break;
    case 'wrCopy': case 'wrCopyAt': case 'wrOk': case 'wrDone': case 'wrDel': case 'wrFill': case 'wrCut': case 'wrEdit': case 'wrAsk': case 'wrAt': wrAct(act, b.dataset.k); break;
    case 'pqTab': S.pqF.tab = b.dataset.v; render(); window.scrollTo(0, 0); break;
    case 'pqModo': S.pqF.modo = b.dataset.v; render(); window.scrollTo(0, 0); break;
    case 'pqSec': { const p = b.dataset.v; S.pqF.sec[p] = b.getAttribute('aria-expanded') !== 'true'; const y = window.scrollY; render(); window.scrollTo(0, y); break; }
    case 'pqOpen': { const k = b.dataset.v; S.pqOpen.has(k) ? S.pqOpen.delete(k) : S.pqOpen.add(k); const y = window.scrollY; render(); window.scrollTo(0, y); break; }
    case 'infoSend': if (o) { if (!viewer()) askViewer(() => sendInfo(o)); else sendInfo(o); } break;
    case 'infoMore': S.infoSent = ''; render(); setTimeout(() => $('#infoTxt')?.focus(), 50); break;
    case 'infoDrop': dropInfo(b.dataset.id); break;
    case 'avisar': if (o) { if (!viewer()) askViewer(() => avisarRevisar(o)); else avisarRevisar(o); } break;
    case 'condTpl': if (o) openEdit({ title: 'Respuesta de WhatsApp', value: qrText(o), multi: true, hint: 'Armada con lo que ya está cargado en la ficha. Revisala, corregí lo que haga falta y tocá Guardar. Lo que no está cargado no aparece.', onSave: (v) => run(() => saveDetail(o, { condiciones_requisitos: v })) }); break;
    case 'copyTxt': if (o) copyText(b.dataset.k === 'description' ? o.desc : (o.d[b.dataset.k] || '')); break;
    case 'amen': if (o) { const set = new Set(o.d.comodidades || []); set.has(b.dataset.v) ? set.delete(b.dataset.v) : set.add(b.dataset.v); b.classList.toggle('x-on'); b.classList.toggle('x-off'); run(() => saveDetail(o, { comodidades: [...set] })); } break;
    case 'pub': if (o) {
      const both = o.p.operation === 'Venta Alquiler';
      run(async () => {
        const next = !o.p.published;
        const { error } = await sb.from('braier_properties').update({ published: next }).eq('id', o.pid); if (error) throw error;
        await sb.from('crm_changes').insert({ property_id: o.pid, operation: o.op, bp_offer_id: o.d.bp_offer_id, categoria: 'Estado comercial', concepto: next ? 'Publicada en la web' : 'Oculta de la web', valor_anterior: next ? 'Oculta' : 'Publicada', valor_nuevo: next ? 'Publicada' : 'Oculta', created_by: S.user?.email || '' });
      }, (o.p.published ? 'Oculta de la web' : 'Publicada en la web') + (both ? ' (venta y alquiler)' : ''));
    } break;
  }
});

/* ---------- inicio de sesión ---------- */
async function start(session) {
  S.user = session?.user || null;
  if (!S.user) { $('#appView').classList.add('hide'); $('#loginView').classList.remove('hide'); return; }
  $('#loginView').classList.add('hide'); $('#appView').classList.remove('hide');
  const { data: isAdmin, error } = await sb.rpc('is_braier_admin');
  if (error || !isAdmin) {
    top('Sin acceso', S.user.email);
    $('#main').innerHTML = `<div class="g" style="padding:20px"><p style="margin:0 0 14px">Esta cuenta no tiene permiso para usar el CRM.</p><button class="btn2" id="so">Cerrar sesión</button></div>`;
    $('#so').onclick = async () => { await sb.auth.signOut(); location.reload(); };
    return;
  }
  try { await loadAll(); } catch (e) { console.warn(e); $('#main').innerHTML = '<p class="empty">No se pudieron cargar los datos. Revisá la conexión y recargá.</p>'; return; }
  render();
  // La base avisa qué tabla cambió: se marca y se baja solo eso.
  const aviso = (e) => { ensuciar(e.table, e.eventType === 'DELETE' || (e.table === 'crm_person_offers' && e.eventType === 'UPDATE')); reloadSoon(); };
  const canal = sb.channel('crm-live');
  for (const [event, table] of [['*', 'crm_people'], ['*', 'crm_person_offers'], ['INSERT', 'crm_person_notes'], ['*', 'crm_offer_details'], ['*', 'crm_matches'], ['*', 'crm_external_listings'], ['INSERT', 'crm_changes'], ['UPDATE', 'braier_properties']])
    canal.on('postgres_changes', { event, schema: 'public', table }, aviso);
  // Si el aviso en vivo se cortó, al reconectar se mira todo por si se perdió algo.
  canal.subscribe((st) => { const ok = st === 'SUBSCRIBED'; if (ok && !enVivo) { mirarAlVolver = true; reloadSoon(); } enVivo = ok; });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { mirarAlVolver = true; reloadSoon(); } });
}
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = $('#loginError'), btn = $('#loginBtn');
  const email = f.email.value.trim(), password = f.password.value;
  if (!email || !password) { err.textContent = 'Completá email y contraseña.'; err.classList.remove('hide'); return; }
  btn.disabled = true; btn.textContent = 'Entrando…'; err.classList.add('hide');
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  btn.disabled = false; btn.textContent = 'Entrar';
  if (error) { err.textContent = /Invalid login/i.test(error.message) ? 'Email o contraseña incorrectos.' : 'No se pudo entrar. Revisá la conexión.'; err.classList.remove('hide'); return; }
  start(data.session);
});

// Un solo diseño: el oscuro (vidrio sobre gris con celeste petróleo). Liviano = el mismo, sin desenfoque.
const litePref = () => store.get('crm-lite') === '1' || (!!navigator.deviceMemory && navigator.deviceMemory <= 2 && store.get('crm-lite') !== '0');
function applyTheme() {
  const c = document.documentElement.classList;
  c.add('dark'); c.toggle('lite', litePref());
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = '#04090A';
}
applyTheme();
// Vidrio líquido con distorsión: solo en Chromium (Android, Chrome de compu). En iPhone/iPad queda el vidrio de siempre.
(() => {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const chromium = !!navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand)) || /Chrome\/|Chromium\//.test(ua);
  if (ios || !chromium || matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(prefers-reduced-transparency: reduce)').matches) return;
  const d = document.createElement('div');
  d.innerHTML = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="lgd" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.008 0.014" numOctaves="2" seed="7" result="n"/><feGaussianBlur in="n" stdDeviation="1.5" result="nb"/><feDisplacementMap in="SourceGraphic" in2="nb" scale="46" xChannelSelector="R" yChannelSelector="G"/></filter></svg>';
  document.body.appendChild(d.firstChild);
  document.documentElement.classList.add('lg-distort');
})();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {}));
sb.auth.getSession().then(({ data }) => start(data.session));
