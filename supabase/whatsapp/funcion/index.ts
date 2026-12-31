// crm-whatsapp: recibe los avisos de WhatsApp Business y los guarda. No manda mensajes ni tiene permiso para hacerlo.
// La dirección lleva la llave (?k=...). Los datos nunca se escriben en el registro de la función.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { leer } from './leer.js';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
// Audios: la rutina entra con un pase que dura una hora. El audio se baja de YCloud y se entrega sin guardarlo.
const AUDIO = 'https://api.ycloud.com/v2/whatsapp/media/download/';
async function audios(req: Request, u: URL, pase: string) {
  const { data: lista, error } = await sb.rpc('crm_wa_audio_lista', { p_pase: pase });
  if (error) return new Response('no', { status: 403 });
  if (req.method === 'POST') {
    const b = await req.json().catch(() => null);
    if (!b?.id) return new Response('mal', { status: 400 });
    const r = await sb.rpc('crm_wa_audio_texto', { p_pase: pase, p_id: b.id, p_texto: b.texto || '', p_ok: b.ok === true });
    return new Response(r.error ? 'error' : 'ok', { status: r.error ? 500 : 200 });
  }
  const id = u.searchParams.get('audio');
  if (!id) return Response.json(lista.map((x: { id: string }) => x.id));
  const link = lista.find((x: { id: string }) => x.id === id)?.link || '';
  if (!link.startsWith(AUDIO)) return new Response('no está', { status: 404 });
  const r = await fetch(link);
  return r.ok ? new Response(r.body, { headers: { 'content-type': 'application/octet-stream' } }) : new Response('enlace ' + r.status, { status: 502 });
}
Deno.serve(async (req) => {
  const pase = req.headers.get('x-pase');
  if (pase) return audios(req, new URL(req.url), pase);
  const u = new URL(req.url), k = u.searchParams.get('k') || '';
  const { data: ok, error } = await sb.rpc('crm_wa_llave_ok', { p_llave: k });
  if (error) return new Response('error', { status: 500 });
  if (!ok) return new Response('no', { status: 403 });
  if (req.method === 'GET') return new Response(u.searchParams.get('hub.challenge') || '', { headers: { 'content-type': 'text/plain' } });
  if (req.method !== 'POST') return new Response('no', { status: 405 });
  let aviso; try { aviso = await req.json(); } catch { return new Response('mal', { status: 400 }); }
  const { lotes, info } = leer(aviso);
  if (info.length) console.log(info.join(' · '));
  for (const l of lotes) for (let i = 0; i < l.items.length; i += 500) {
    const { data, error } = await sb.rpc('crm_wa_recibir', { p_llave: k, p: { numero_id: l.numero_id, items: l.items.slice(i, i + 500) } });
    // Con 500 vuelven a mandar el aviso (YCloud, durante horas): no se pierde nada y los repetidos se descartan solos.
    if (error) { console.error('crm_wa_recibir', error.code); return new Response('error', { status: 500 }); }
    if (data) console.log(JSON.stringify(data));
    const con = l.items.slice(i, i + 500).filter((x) => x.audio);
    if (con.length && !data?.otro_numero) {
      const g = await sb.rpc('crm_wa_audio_guardar', { p_llave: k, p: { items: con } });
      if (g.error) { console.error('crm_wa_audio_guardar', g.error.code); return new Response('error', { status: 500 }); }
    }
  }
  return new Response('ok');
});
