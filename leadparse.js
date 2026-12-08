// Interpreta texto dictado o un chat de WhatsApp y propone los datos del lead. Todo corre en el teléfono.
export const phoneKey = (tel) => {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('9') && d.length >= 11) d = d.slice(1);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 12) d = d.replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2');
  if (d.length === 7 || d.length === 8) d = '351' + d;
  return d.length >= 10 ? d.slice(-10) : '';
};

const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const nameTokens = (n) => plain(n).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((t) => t.length > 1);
// Nombre parecido: comparten al menos un nombre y un apellido, o uno solo es nombre suelto contenido en el otro.
export function similarName(a, b) {
  const A = nameTokens(a), B = nameTokens(b);
  if (!A.length || !B.length) return false;
  const common = A.filter((t) => B.includes(t)).length;
  return common >= 2 || (common >= 1 && Math.min(A.length, B.length) === 1);
}

// Busca posibles duplicados. 'seguro' = mismo teléfono. 'posible' = nombre parecido (y misma propiedad si se conoce).
export function findDuplicates(people, { nombre, telefono }) {
  const key = phoneKey(telefono), out = [];
  for (const p of people) {
    if (key && phoneKey(p.telefono) === key) out.push({ p, nivel: 'seguro' });
    else if (nombre && similarName(p.nombre, nombre)) out.push({ p, nivel: 'posible' });
  }
  return out.sort((x, y) => (x.nivel === 'seguro' ? 0 : 1) - (y.nivel === 'seguro' ? 0 : 1));
}

const ME = /braier|uriel|mat[ií]as|propiedades/i;

export function parseLead(raw, { zonas = [], tipos = [] } = {}) {
  const text = String(raw || '').trim();
  const r = { nombre: '', telefono: '', interes: '', zonas: [], tipos: [], dorm: null, banos: null, pmax: null, pmon: '', cochera: false, mascotas: false, notas: text };
  if (!text) return r;
  const t = plain(text);

  // Chat exportado de WhatsApp: "12/8/26, 18:20 - Nombre: mensaje" o "[12/8/26 18:20:01] Nombre: mensaje"
  const senders = new Map();
  for (const line of text.split('\n')) {
    const m = line.match(/^\[?‎?\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?\s?m\.?)?\]?\s*[-–]?\s*([^:]{2,60}):\s/i);
    if (m) senders.set(m[1].replace(/‎/g, '').trim(), (senders.get(m[1].trim()) || 0) + 1);
  }
  const other = [...senders.keys()].find((s) => !ME.test(s));
  if (other) { if (/\d{6,}/.test(other.replace(/\D/g, ''))) r.telefono = other.replace(/[^\d+]/g, ''); else r.nombre = other; }

  if (!r.telefono) {
    const m = text.match(/(?:\+?54[\s-]?)?(?:9[\s-]?)?(?:\(?0?\d{2,4}\)?[\s-]?)(?:15[\s-]?)?\d{3,4}[\s-]?\d{3,4}/g) || [];
    const best = m.map((x) => x.trim()).find((x) => x.replace(/\D/g, '').length >= 8 && !/^\d{1,2}\/\d/.test(x));
    if (best) r.telefono = best;
  }
  if (!r.nombre) {
    const m = text.match(/(?:[Mm]e llamo|[Mm]i nombre es|[Ss]oy|[Nn]ombre:?|[Ss]e llama)\s+([A-ZÁÉÍÓÚÑ][\p{L}']+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}']+){0,2})/u);
    if (m) r.nombre = m[1];
  }

  if (/\b(alquil\w*|alquiler)\b/.test(t) && !/\b(comprar|compra|venta)\b/.test(t)) r.interes = 'Alquiler';
  else if (/\b(compr\w*|comprarse|venta)\b/.test(t)) r.interes = 'Compra';
  else if (/\b(temporal|temporario|por dia|por semana|vacaciones)\b/.test(t)) r.interes = 'Temporal';
  else if (/\balquil\w*/.test(t)) r.interes = 'Alquiler';
  if (/\b(temporal|temporario)\b/.test(t) && !r.interes) r.interes = 'Temporal';

  r.zonas = zonas.filter((z) => z !== 'Otra' && z.split(' / ').some((p) => t.includes(plain(p))));
  r.tipos = tipos.filter((x) => t.includes(plain(x).replace('local comercial', 'local')) || (x === 'Departamento' && /\b(depto|dpto|monoambiente)\b/.test(t)) || (x === 'Dúplex' && /\bduplex\b/.test(t)));

  const dm = t.match(/(\d)\s*(?:o mas\s*)?(?:dorm\w*|habit\w*|cuarto\w*|pieza\w*)/) || t.match(/(?:dorm\w*|habit\w*)\s*[:x]?\s*(\d)/);
  if (dm) r.dorm = parseInt(dm[1], 10);
  const bm = t.match(/(\d)\s*bano/); if (bm) r.banos = parseInt(bm[1], 10);

  const money = t.match(/(usd|u\$s|u\$d|dolares?|us\$)\s*([\d.,]+)\s*(k|mil)?/) || t.match(/([\d.,]+)\s*(k|mil)?\s*(usd|u\$s|dolares?)/);
  const pesos = t.match(/(?:\$|pesos)\s*([\d.,]+)\s*(k|mil|millones?)?/) || t.match(/([\d.,]+)\s*(k|mil|millones?)?\s*pesos/);
  const val = (num, suf) => { let n = parseFloat(String(num).replace(/\./g, '').replace(',', '.')); if (!Number.isFinite(n)) return null; if (suf === 'k' || suf === 'mil') n *= 1000; else if (suf && suf.startsWith('millon')) n *= 1e6; return Math.round(n); };
  if (money) {
    const usdFirst = /^(usd|u\$s|u\$d|dolar|us\$)/.test(money[1]);
    const n = usdFirst ? val(money[2], money[3]) : val(money[1], money[2]);
    if (n) { r.pmax = n; r.pmon = 'USD'; }
  } else if (pesos) {
    const first = /^[\d.,]+$/.test(pesos[1]);
    const n = val(pesos[1], pesos[2]); if (n) { r.pmax = n; r.pmon = 'ARS'; }
    void first;
  }
  r.cochera = /\b(cochera|garage|garaje)\b/.test(t);
  r.mascotas = /\b(mascotas?|perros?|gatos?)\b/.test(t) && !/\bsin mascotas\b/.test(t);
  return r;
}
