# Ordenar la "Info nueva" (rutina de Claude)

Bernardo o Uriel escriben o dictan en la caja **Info nueva** de una Ficha. Eso queda en `crm_info_nueva` con `estado='pendiente'`.
Esta rutina la corre Claude: a demanda ("ordená lo pendiente") o programada 5 veces por día (8:43, 11:43, 14:43, 17:43 y 19:43).
Uriel la autorizó el 12/12/2026: **aplicar directo solo lo que el texto dice**, sin pedir confirmación por cada cambio.

Proyecto Supabase: `mgoffihhtcnksdhsqpyp`. Todo se hace con `execute_sql`.

## 1. ¿Hay algo pendiente?

```sql
select i.id, i.property_id, i.operation, i.autor, i.created_at, i.texto
from crm_info_nueva i where i.estado = 'pendiente' order by i.created_at;
```

Si no hay filas: terminar enseguida, sin escribir nada ni avisar a nadie.

## 2. Por cada info pendiente (de la más vieja a la más nueva)

1. **Leer el estado actual** de la oferta:
   ```sql
   select p.card_title, p.commercial_offers->'<op>' as oferta, d.*
   from braier_properties p join crm_offer_details d on d.property_id = p.id and d.operation = '<op>'
   where p.id = '<property_id>';
   ```
2. **Ver si alguien editó a mano después de que llegó la info:**
   ```sql
   select fecha_registro, categoria, concepto, valor_anterior, valor_nuevo, created_by from crm_changes
   where property_id = '<property_id>' and operation = '<op>' and fecha_registro > '<created_at de la info>'
     and categoria not in ('Info nueva', 'Info ordenada', 'Aviso') order by fecha_registro;
   ```
   Si un campo se cambió a mano después, **no pisarlo**: mencionarlo en el resultado.
3. **Decidir qué cambia**, solo con lo que el texto dice claramente:
   - Precio → `price_label` (oferta). Formato `$440.000` o `USD 95.000`.
   - Estado (Disponible, Reservada, Alquilada, Vendida, A confirmar, Suspendida) → `commercial_status` (oferta).
   - Expensas → `expensas` (detalle). Formato `$150.000 aprox.` si dice aproximado.
   - Mascotas → `mascotas` (detalle): `Acepta`, `Acepta mascota chica`, `Consultar`, `No acepta`. **Si no está confirmado: `Consultar`.**
   - Contrato, ajuste, depósito, requisitos, gastos de ingreso → sus campos de detalle.
   - Fechas de ingreso, para mostrar, quién tiene las llaves o fotos → `notas` (detalle; agregar, no borrar lo que había).
   - Datos de la propiedad (dormitorios, baños, m², cochera, antigüedad, tipo, barrio) → sus campos de detalle.
   - **Respuesta para clientes** (`condiciones_requisitos`; alquileres y ventas) → es el texto que se pega en las Respuestas rápidas de WhatsApp Business. Actualizar **solo lo que cambió** dentro del texto existente (si cambia el alquiler, cambia también la gestión = % × meses × alquiler, salvo que el texto diga otro importe) y respetar el modelo de abajo. **Límite: 1.024 caracteres** (los emojis cuentan doble); si se pasa, achicar sacando detalles menores, nunca datos de plata, requisitos, gas ni fecha de ingreso.
   - **Descripción comercial** (`description`, oferta) → solo si la info cambia algo que figura ahí (expensas, mascotas, características). Texto corto, sin precio de alquiler si no estaba, sin datos del propietario.
4. **Nunca suponer ni inventar.** Si algo es dudoso o contradictorio: no cambiarlo, dejar "Consultar" si corresponde y explicarlo en el resultado ("A confirmar: …").
5. **Nunca** poner nombre ni teléfono de propietarios en la descripción comercial ni en la Respuesta para clientes (son textos que salen afuera). Los propietarios van solo en el campo interno.
6. **Aplicar** con una sola llamada (cambia, registra antes→después en Cambios, marca la info como ordenada y le avisa a quien la mandó):
   ```sql
   select crm_info_apply(
     '<id>'::uuid,
     '{"price_label": "$480.000"}'::jsonb,                       -- campos de la oferta (web); '{}' si nada
     '{"expensas": "$90.000 aprox.", "condiciones_requisitos": "…"}'::jsonb,  -- campos internos; '{}' si nada
     'Alquiler $440.000 → $480.000. Expensas → $90.000 aprox. Condiciones actualizadas.'  -- resultado corto
   );
   ```
   - Si la info no tiene nada para cargar (o es solo un comentario): `crm_info_apply('<id>', '{}', '{}', 'No había datos para cargar: …', 'descartada')`.
   - El resultado lo lee Bernardo en el celular: frases cortas, sin códigos internos, con flechas antes → después.

## 3. Al final

Si hubo cambios, decir en la respuesta (corto, en español rioplatense) qué se ordenó en cada propiedad, nombrándola por su nombre (nunca por códigos como `bp-0041`), y qué quedó a confirmar.

## Modelo de "Respuesta para clientes"

Es **un solo texto pensado para mandarle al cliente** (la Descripción comercial es para las publicaciones). Trae el título, la fecha de ingreso, lo principal de la propiedad, la plata, los requisitos y lo que se necesita para ingresar. Va en formato WhatsApp (`*negrita*`, emojis, viñetas `•`).
Cada propiedad se **amolda a su caso**: lo que no aplica no se pone y lo particular se explica con las palabras de la ficha (gas envasado o sin gas natural, varias unidades con distinto precio, mascotas con detalle, meses de gracia, etc.).

```
🏢 *<título de la propiedad>*
📅 *Disponible desde <mes año>*            (solo si hay fecha; "Disponible de inmediato" si es inmediato)
📍 <barrio>, Córdoba

*La propiedad*
• <datos principales: dormitorios, baños, m², terraza/balcón/cochera…>
• Mascotas: <consultar / acepta / detalle>        (solo alquileres)

*Unidades disponibles*                      (solo si hay varias unidades con distinto precio)
• <unidad>: $<monto>

💵 *Alquiler:* $<monto>                     (en ventas: 💵 *Precio de venta:* USD <monto>)
🧾 *Expensas:* aprox. $<monto> (<qué incluyen>)
💧 *Servicios:* agua $…; rentas $…; municipal $…; EPEC a nombre del inquilino.
🔥 *Gas:* <lo que diga la ficha: envasado, sin gas natural, sin conexión…>   (solo si hay algo que explicar)

📑 *Requisitos*                             (en ventas: 📑 *Condiciones*)
• Inquilino + <N> garantes con <recibo de sueldo o propiedad>
• Contrato de <N> meses, ajuste <trimestral por IPC>, <sin depósito>

💰 *Para ingresar*
• Primer mes de alquiler
• Escribanía: aprox. $<monto> por firmante
• Gestión de ingreso, contrato e informes: $<monto> (5% de <N> meses)

Si cumplís con los requisitos, coordinamos una visita.        (en ventas: "Si te interesa, coordinamos una visita.")
```

- Sin link a la web y sin firma "Braier Propiedades" (Uriel publica como dueño directo). Sin nombres ni teléfonos de propietarios.
- Lo que no se sabe va como "consultar"; no se inventan montos ni datos.
- Si el texto anterior ya tiene otro estilo prolijo, mantenerlo y solo actualizar valores.
- Los textos viejos (formato "Condiciones y requisitos") quedaron guardados en la tabla `crm_condiciones_backup`.

---

# Preguntas importantes para Bernardo/Uriel

Cuando una duda sobre una propiedad es **importante** (algo que no se le puede decir mal a un cliente), Claude la deja como pregunta en `crm_preguntas`.
Aparece como una caja con botones en la Ficha y en Inicio, y le llega un aviso al celular de quien tiene que contestar.

## Cuándo preguntar (y cuándo NO)

- **Sí:** precio, expensas, requisitos o garantías, gastos de ingreso, fecha en que se libera, estado (alquilada, reservada), cantidades o datos que se publican (por ejemplo cuántos aires acondicionados).
- **No:** detalles menores, estilo o redacción, cosas que se resuelven con un "Consultar". Ante la duda de si es importante, no preguntar.
- Juntar varias dudas de una misma propiedad en una sola pregunta clara. Una pregunta, una duda. No repetir una pregunta que ya está pendiente.
- Las opciones deben ser pocas y concretas (2 a 4). La app agrega siempre "No sé" y "Escribir otra respuesta".
- Hasta que se responda: en lo publicado va "Consultar"; nunca el dato supuesto.

## Crear una pregunta (le avisa a Bernardo por push)

```sql
select crm_pregunta_crear('<property_id>', '<op>', '¿Cuántos aires acondicionados tiene el departamento 15 de Tamar?', '["Tiene 1","Tiene 2","No tiene"]'::jsonb, 'papa');
```
La pregunta se escribe en español simple y nombra la propiedad por su nombre (nunca por códigos internos).

## Aplicar respuestas (en cada corrida programada, junto con la Info nueva)

```sql
select id, property_id, operation, pregunta, respuesta, respondida_por, respondida_at from crm_preguntas where estado = 'respondida' order by respondida_at;
```
1. Si la respuesta es un dato claro: `select crm_pregunta_aplicar('<id>'::uuid, '{...oferta...}'::jsonb, '{...detalle...}'::jsonb, 'Resultado corto');` Igual que con `crm_info_apply`: lee el estado actual, no pisa ediciones manuales, registra antes → después en Cambios.
2. Si la respuesta es "No sé": no cambiar nada; aplicar con `'{}'` y resultado "Sigue sin confirmarse; queda Consultar". No volver a preguntar lo mismo el mismo día.
3. Si la respuesta es texto libre: usarla solo para lo que dice; si es ambigua, dejar "Consultar" y explicarlo en el resultado.
4. Si cambia un dato que figura en la descripción comercial o en la Respuesta para clientes, actualizar también esos textos (con el modelo de arriba).

5. Las que tienen `created_by='app'` las armó la app con un dato que faltaba. Si se contestó con un botón, **el dato ya está guardado en la ficha**: solo falta pasarlo a la Respuesta para clientes y a la descripción si corresponde (si no hay nada que tocar, aplicar con `'{}'` y resultado "Dato guardado en la ficha"). Si es texto libre (p. ej. "Contar cómo es"), usarlo como una Info nueva: cargar los campos que diga y armar la descripción.

6. **La app ya puede haber corregido el texto** (desde la 1.60.0, al contestar con un botón o un número cambia la ficha y la Respuesta para clientes en el momento). Leer siempre el texto actual antes de tocarlo y no repetir renglones: si el dato ya está bien puesto, aplicar con `'{}'` en la respuesta y revisar solo la descripción.
7. "Se deja en consultar", "No se publica: consultar" y "… está bien así" son decisiones: no cambiar el texto ni volver a preguntarlo.
8. Las preguntas de la app que empiezan con "La respuesta de WhatsApp dice…" son sobre ese renglón del texto: si la respuesta es libre, redactar ese renglón corto y claro.
9. Al crear preguntas, usar opciones que sean el dato mismo ("USD 300", "No paga expensas", "Sí paga (paso el monto)"): así la app lo pasa sola al texto.

10. **Cada respuesta tiene que llegar a los tres lugares** (pedido de Uriel, 23/12/2026): la ficha, la Respuesta para clientes y la Descripción comercial (que es la que se ve en la web). Desde la 1.61.0 la app lo hace sola cuando se contesta con un botón o un número; la rutina hace lo mismo con lo escrito o dictado y revisa que quede bien redactado (sin renglones repetidos ni sueltos: "1 dormitorio y 1 baño" en un renglón, datos principales arriba).
    Lo mismo si Bernardo o Uriel escribieron a mano un dato en uno solo de los textos (p. ej. "3 baños" en la respuesta de WhatsApp): pasarlo a la ficha y al otro texto **sin preguntarle a Uriel** (pedido suyo, 27/12/2026: "todo eso es automático"). Solo se pregunta, y dentro de la app, si dos datos se contradicen.
11. Si la respuesta es un **estado** ("Reservado", "Se vendió", "Ya se alquiló"), no es un dato del texto: cambiar `commercial_status` de esa oferta (y avisarlo en el resumen final). Desde la 1.61.0 la app lo pregunta en el momento.

## Qué tiene que decir cada texto para estar completo

Es la lista que usa la app (`GAPS` en `app.js`) para preguntar. Si el dato no está en la ficha ni en ningún texto, se pregunta; si está en un lado y falta en el otro, se pasa.

| Tipo | Descripción comercial (web) | Respuesta para clientes (WhatsApp) |
|---|---|---|
| Vivienda | dormitorios, baños, m², living y cocina, balcón/patio/terraza, cochera, equipamiento (placares, aire, calefacción), edificio o complejo, gas; suma: frente/contrafrente, estado, lo mejor que tiene | dormitorios, baños, m², living y cocina, balcón/patio/terraza, gas, mascotas |
| Local | m², qué tiene (vidriera, baño, entrepiso), rubros | lo mismo |
| Nave o predio | m², terreno, qué tiene (oficinas, portones, playón), altura, luz trifásica | m², terreno, qué tiene |
| Todas menos lotes | antigüedad (los portales la piden) | |
| Lote | m², servicios, frente y fondo, forma de pago | m², servicios |
| Alquiler | (además de lo anterior) mascotas si ya las nombra | precio, expensas, qué paga aparte el inquilino, fecha de ingreso, requisitos, contrato y ajuste, gastos de ingreso |
| Venta | escritura, forma de pago | precio, expensas, escritura, forma de pago |
| Temporario | para cuántas personas, qué incluye | precio por noche, estadía mínima, para cuántas personas, qué incluye |

En la descripción cada dato va en su sección (CARACTERÍSTICAS, la del lugar —EL HOUSING, EL EDIFICIO…, nunca "Amenities"—, CONDICIONES). No agregar precios ni requisitos donde no estaban.

Al terminar, contarle a Uriel en la respuesta, corto, qué respondieron y qué se cambió.

## Pedidos sobre la respuesta rápida

Si el texto de `crm_info_nueva` empieza con "Respuesta rápida:", es un pedido de cambio sobre ese texto puntual: tocar solo `condiciones_requisitos` (salvo que además diga un dato nuevo de la propiedad), respetando el modelo y el límite de caracteres. No tocar `crm_respuestas_rapidas`: la app detecta sola que el texto cambió y avisa que hay que actualizarlo en WhatsApp.

## Datos sueltos para los portales (desde la 1.73.0)

Si la info nueva o una respuesta escrita trae alguno de estos datos, cargarlo también en su campo de `detalle` (los aceptan `crm_info_apply` y `crm_pregunta_aplicar`). Solo si está claro; si no, dejarlo vacío. No calcularlos ni deducirlos.

| Campo | Cómo se escribe |
|---|---|
| `ambientes` | `3`, `4`, `8+` |
| `sup_total` | solo el número: `95` |
| `piso` | `Planta baja`, `1.º`, `4.º` |
| `orientacion` | `Frente`, `Contrafrente`, `Lateral`, `Interno` |
| `estado_inmueble` | `A estrenar`, `Reciclado a nuevo`, `Excelente estado`, `Muy buen estado`, `Para refaccionar` |
| `gas` | `Gas natural`, `Gas envasado`, `Todo eléctrico (sin gas)` |
| `apto_credito` | `Sí`, `No`, `Consultar` |
| `escritura` | `Tiene escritura`, `Cesión de boleto`, `Apto escritura` |
| `forma_pago` | con comas: `Contado, Permuta, Financiación, Se escuchan propuestas` |

En la app, la "Respuesta para clientes" ahora se llama **Respuesta de WhatsApp**: es el mismo campo (`condiciones_requisitos`).

**Tamar:** antes de tocar un texto, leer "Complejo Tamar" en `docs/formato-descripcion-comercial.md` (la sección es EL COMPLEJO, nunca "Amenities" ni "Seguridad"; los dúplex PH están al lado, sin acceso a nada del complejo).
