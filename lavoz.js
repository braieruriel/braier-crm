// Importador de los CSV de La Voz (interesados y consultas recibidas). Todo corre en el teléfono; nada se guarda sin que Uriel confirme.
import { phoneKey, findDuplicates } from './leadparse.js';

export function parseCsv(text) {
  const t = String(text || '').replace(/^﻿/, '');
  const delim = (t.split('\n')[0].match(/;/g) || []).length >= (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

export const csvKind = (rows) => !rows.length ? '' : ('Contacto Mail' in rows[0] ? 'interesados' : 'Telefono Interesado' in rows[0] ? 'consultas' : '');
const titleCase = (s) => s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const ms = (s) => new Date(String(s).replace(' ', 'T')).getTime();
const interesDe = (op) => /alquil/i.test(op) ? 'Alquiler' : /venta/i.test(op) ? 'Compra' : /temporal/i.test(op) ? 'Temporal' : '';
export const noteLine = (fecha, titulo, aviso) => `[${String(fecha).slice(0, 16)}] La Voz · ${titulo} (aviso ${aviso})`;

// Arma las tarjetas a revisar. VENTANA_H: cuánto puede separar un mail de una consulta por WhatsApp del mismo aviso.
export function buildLaVozCandidates(interesadosRows, consultasRows, people, VENTANA_H = 6) {
  const groups = new Map();
  for (const r of interesadosRows) {
    const mail = (r['Contacto Mail'] || '').toLowerCase(); if (!mail) continue;
    if (!groups.has(mail)) groups.set(mail, { tipo: 'persona', nombre: titleCase(r['Contacto Nombre'] || mail.split('@')[0]), mail, telefono: '', interes: '', consultas: [] });
    const g = groups.get(mail);
    g.consultas.push({ fecha: r['Fecha'], aviso: r['ID Aviso'], titulo: r['Aviso'], via: 'mail' });
    if (!g.interes) g.interes = interesDe(r['Operacion']);
  }
  const personas = [...groups.values()];
  const solo = new Map();
  for (const r of consultasRows) {
    const tel = r['Telefono Interesado'] || ''; if (phoneKey(tel).length < 10) continue;
    const k = phoneKey(tel);
    if (!solo.has(k)) solo.set(k, { tipo: 'telefono', nombre: '', mail: '', telefono: tel, interes: '', consultas: [], posibles: [] });
    const g = solo.get(k);
    g.consultas.push({ fecha: r['Fecha'], aviso: r['Id Aviso'], titulo: r['Titulo Aviso'], via: 'whatsapp' });
    if (!g.interes) g.interes = interesDe(r['Operacion']);
  }
  // Posible dueño del teléfono: mismo aviso y mail cercano en el tiempo, solo si hay un único candidato.
  for (const s of solo.values()) {
    const cand = new Map();
    for (const c of s.consultas) for (const p of personas) for (const x of p.consultas)
      if (x.via === 'mail' && x.aviso === c.aviso) { const h = Math.abs(ms(c.fecha) - ms(x.fecha)) / 3.6e6; if (h <= VENTANA_H) cand.set(p.mail, Math.min(cand.get(p.mail) ?? 99, h)); }
    s.posibles = [...cand.entries()].sort((a, b) => a[1] - b[1]).map(([mail, h]) => ({ mail, horas: Math.round(h * 10) / 10 }));
  }
  const all = [...personas, ...solo.values()];
  for (const c of all) {
    c.nombreFinal = c.nombre || 'Sin nombre (La Voz) ' + c.telefono;
    const lineas = c.consultas.map((x) => noteLine(x.fecha, x.titulo, x.aviso));
    c.lineas = lineas;
    const dups = [];
    for (const p of people) {
      const byMail = c.mail && (p.notas || '').toLowerCase().includes(c.mail);
      const byTel = c.telefono && phoneKey(p.telefono) && phoneKey(p.telefono) === phoneKey(c.telefono);
      if (byMail || byTel) dups.push({ p, nivel: 'seguro' });
    }
    if (!dups.length && c.nombre) for (const d of findDuplicates(people, { nombre: c.nombre, telefono: '' })) dups.push(d);
    c.dups = dups;
    c.nuevas = (dups[0] ? lineas.filter((l) => !(dups[0].p.notas || '').includes(l)) : lineas);
    c.accionInicial = dups[0]?.nivel === 'seguro' ? (c.nuevas.length ? 'sumar' : 'omitir') : 'nuevo';
  }
  return all.sort((a, b) => (b.consultas[0]?.fecha || '').localeCompare(a.consultas[0]?.fecha || ''));
}
