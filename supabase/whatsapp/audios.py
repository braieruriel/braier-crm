# Pasa a texto los audios pendientes de WhatsApp. Corre en la nube, sin mandar el audio a otra empresa.
# Uso: PASE=<select crm_wa_audio_pase()> python3 audios.py [modelo]   (turbo entiende mejor que small; pip install torch openai-whisper)
import json, os, sys, tempfile, urllib.parse, urllib.request
import whisper
URL = 'https://mgoffihhtcnksdhsqpyp.supabase.co/functions/v1/crm-whatsapp'
# Palabras del rubro, para que las escriba bien.
PISTA = ('Charla de una inmobiliaria de Córdoba, Argentina: alquiler, expensas, garantes, recibo de sueldo, depósito, contrato, cochera, dúplex, '
         'Tamar, Terraforte, La Rosella, Cofico, Alta Córdoba, General Paz, Nueva Córdoba, Sarmiento, Puerto del Águila, Lomas del Zupay, Zona Prop, La Voz.')
def pedir(q='', cuerpo=None):
    r = urllib.request.Request(URL + q, data=json.dumps(cuerpo).encode() if cuerpo else None,
                               headers={'x-pase': os.environ['PASE'], 'content-type': 'application/json'})
    return urllib.request.urlopen(r, timeout=60).read()
def main():
    ids = json.loads(pedir())
    if not ids: return print('0 audios')
    m, bien = whisper.load_model(sys.argv[1] if len(sys.argv) > 1 else 'turbo'), 0
    for i in ids:
        try:
            with tempfile.NamedTemporaryFile(suffix='.ogg') as f:
                f.write(pedir('?audio=' + urllib.parse.quote(i, safe=''))); f.flush()
                r = m.transcribe(f.name, language='es', initial_prompt=PISTA, condition_on_previous_text=False, fp16=False)
            # Sin voz clara, Whisper inventa frases: esos tramos se descartan.
            t = ' '.join(s['text'].strip() for s in r['segments'] if not (s['no_speech_prob'] > 0.6 and s['avg_logprob'] < -0.7))
            pedir('', {'id': i, 'texto': t, 'ok': True}); bien += 1
        except Exception as e:
            print('falló uno:', type(e).__name__, getattr(e, 'code', ''))
            try: pedir('', {'id': i, 'ok': False})
            except Exception: pass
    print(f'{bien} de {len(ids)} audios pasados a texto')
main()
