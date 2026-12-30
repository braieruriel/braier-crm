// crm-whatsapp: recibe los avisos de WhatsApp Business y los guarda. No manda mensajes ni tiene permiso para hacerlo.
// La dirección lleva la llave (?k=...). Los datos nunca se escriben en el registro de la función.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { leer } from './leer.js';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
Deno.serve(async (req) => {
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
  }
  return new Response('ok');
});
