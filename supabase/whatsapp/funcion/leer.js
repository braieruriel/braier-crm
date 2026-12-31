// Traduce los avisos de WhatsApp Business (en formato de YCloud o de Meta) a renglones simples. Solo lee.
// messages: lo que llega · smb_message_echoes: lo que se manda desde la app · history: charlas viejas.
const NOMBRE = { image: 'Foto', video: 'Video', audio: 'Audio', voice: 'Audio', document: 'Documento', sticker: 'Sticker', location: 'Ubicación', contacts: 'Contacto', media_placeholder: 'Archivo' };
export function textoDe(m) {
  const t = m?.type, x = m?.[t] || {};
  if (t === 'text') return x.body || '';
  if (t === 'button') return x.text || '';
  if (t === 'interactive') return x.button_reply?.title || x.list_reply?.title || '';
  if (t === 'reaction') return x.emoji ? `[Reaccionó ${x.emoji}]` : '';
  if (NOMBRE[t]) return `[${NOMBRE[t]}]` + (x.caption ? ' ' + x.caption : x.filename ? ' ' + x.filename : '');
  return '[Mensaje que no se puede leer]';
}
const dig = (s) => String(s || '').replace(/\D/g, '');
function item(m, direccion, telefono, nombre, historial) {
  if (m.type === 'edit' || m.type === 'revoke') {
    const x = m[m.type] || {};
    return { accion: m.type === 'edit' ? 'editar' : 'borrar', original: x.original_message_id || '', texto: m.type === 'edit' ? textoDe(x.message) : '' };
  }
  const au = m.type === 'audio' || m.type === 'voice' ? m[m.type]?.link : '';
  return { ...(au ? { audio: au } : {}), id: m.id, telefono: dig(telefono), nombre: nombre || '', direccion, tipo: m.type || 'text', texto: textoDe(m), fecha: Number(m.timestamp), historial: !!historial };
}
/* YCloud (el puente elegido): un aviso por mensaje. Lo que llega viene en whatsappInboundMessage y lo que se manda desde la app en whatsappMessage.
   Con la app conectada, un mensaje nuevo también puede venir como "history": es viejo solo si trae phase/progress o si se mandó hace más de un día. */
const YC = ['whatsapp.inbound_message.received', 'whatsapp.smb.message.created', 'whatsapp.smb.message.echoes', 'whatsapp.smb.history'];
function leerYCloud(a) {
  const nada = { lotes: [], info: [] }; if (!YC.includes(a.type)) return nada;
  const viene = a.whatsappInboundMessage, va = a.whatsappMessage, m = viene || va;
  if (!m) return { lotes: [], info: a.type.endsWith('history') ? [`historial fase ${a.phase} ${a.progress}%`] : [] };
  if (m.groupId) return nada;
  const env = Date.parse(m.sendTime || m.createTime || a.createTime), rec = Date.parse(a.createTime);
  if (!Number.isFinite(env)) return nada;
  const viejo = a.type.endsWith('history') && (a.phase != null || a.progress != null || rec - env > 864e5);
  const i = item({ ...m, id: m.wamid || m.id, timestamp: Math.floor(env / 1000) }, viene ? 'in' : 'out', viene ? m.from : m.to, m.customerProfile?.name, viejo);
  if (i.accion && !i.original) return nada;
  return { lotes: [{ numero_id: dig(viene ? m.to : m.from), items: [i] }], info: [] };
}
export function leer(aviso) {
  if (typeof aviso?.type === 'string' && aviso.type.includes('.')) return leerYCloud(aviso);
  const lotes = new Map(), info = [];
  for (const e of aviso?.entry || []) for (const c of e.changes || []) {
    const v = c.value || {}, num = String(v.metadata?.phone_number_id || ''), propio = dig(v.metadata?.display_phone_number);
    const poner = (i) => { if (!lotes.has(num)) lotes.set(num, []); lotes.get(num).push(i); };
    if (c.field === 'messages') for (const m of v.messages || []) {
      if (m.group_id) continue;
      poner(item(m, 'in', m.from, (v.contacts || []).find((k) => k.wa_id === m.from)?.profile?.name));
    }
    if (c.field === 'smb_message_echoes') for (const m of v.message_echoes || []) poner(item(m, 'out', m.to));
    if (c.field === 'history') for (const h of v.history || []) {
      if (h.errors) { info.push('historial no compartido'); continue; }
      info.push(`historial fase ${h.metadata?.phase} ${h.metadata?.progress}%`);
      for (const t of h.threads || []) for (const m of t.messages || []) poner(item(m, dig(m.from) === propio ? 'out' : 'in', t.id, '', true));
    }
  }
  return { lotes: [...lotes].map(([numero_id, items]) => ({ numero_id, items })), info };
}
