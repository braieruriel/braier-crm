// crm-whatsapp: recibe los avisos de WhatsApp Business y los guarda. No manda mensajes ni tiene permiso para hacerlo.
// La dirección lleva la llave (?k=...). Los datos nunca se escriben en el registro de la función.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { leer } from './leer.js';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
async function guardar(k: string, aviso: unknown, numero = '') {
  const { lotes, info } = leer(aviso, numero), suma = { guardados: 0, repetidos: 0, saltados: 0 } as Record<string, number>;
  if (info.length) console.log(info.join(' · '));
  for (const l of lotes) for (let i = 0; i < l.items.length; i += 500) {
    const { data, error } = await sb.rpc('crm_wa_recibir', { p_llave: k, p: { numero_id: l.numero_id, items: l.items.slice(i, i + 500) } });
    if (error) { console.error('crm_wa_recibir', error.code); return null; }
    for (const q in suma) suma[q] += data?.[q] || 0;
  }
  return suma;
}
// Trae charlas viejas y lo que se haya perdido: solo consulta (GET) la lista de mensajes de Kapso, de a 10 páginas por llamada.
async function importar(k: string, numero: string, after: string) {
  const clave = Deno.env.get('KAPSO_API_KEY');
  if (!clave || !/^\d+$/.test(numero)) return Response.json({ error: 'falta configurar' }, { status: 400 });
  const suma = { guardados: 0, repetidos: 0, saltados: 0 } as Record<string, number>;
  for (let p = 0; p < 10; p++) {
    const q = new URLSearchParams({ phone_number_id: numero, limit: '100', ...(after ? { after } : {}) });
    const r = await fetch('https://api.kapso.ai/platform/v1/whatsapp/messages?' + q, { headers: { 'X-API-Key': clave } });
    if (!r.ok) return Response.json({ ...suma, after, error: 'kapso ' + r.status }, { status: 502 });
    const lista = await r.json(), s = await guardar(k, { data: lista.data || [] }, numero);
    if (!s) return Response.json({ ...suma, after, error: 'base' }, { status: 500 });
    for (const x in suma) suma[x] += s[x];
    after = lista.paging?.next || (lista.data || []).length === 100 ? lista.paging?.cursors?.after || '' : '';
    if (!after) break;
  }
  return Response.json({ ...suma, after });   // after vacío = terminó
}
Deno.serve(async (req) => {
  const u = new URL(req.url), k = u.searchParams.get('k') || '';
  const { data: ok, error } = await sb.rpc('crm_wa_llave_ok', { p_llave: k });
  if (error) return new Response('error', { status: 500 });
  if (!ok) return new Response('no', { status: 403 });
  if (req.method === 'GET') return new Response(u.searchParams.get('hub.challenge') || '', { headers: { 'content-type': 'text/plain' } });
  if (req.method !== 'POST') return new Response('no', { status: 405 });
  const numero = u.searchParams.get('importar');
  if (numero) return importar(k, numero, u.searchParams.get('after') || '');
  let aviso; try { aviso = await req.json(); } catch { return new Response('mal', { status: 400 }); }
  // Con 500 vuelven a mandar el aviso; los repetidos se descartan solos.
  if (!(await guardar(k, aviso))) return new Response('error', { status: 500 });
  return new Response('ok');
});
