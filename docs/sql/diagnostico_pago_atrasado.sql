-- ⚠ Los correos de este archivo se quitaron: el repositorio es PÚBLICO y
--   una dirección de alguien es suya, no nuestra. Pon la que toque en
--   CORREO@EJEMPLO.COM antes de correrlo.
--
-- ════════════════════════════════════════════════════════════════════════════
--  «ACTUALIZA TU MÉTODO DE PAGO» AUNQUE YA PAGÓ · solo lectura
-- ════════════════════════════════════════════════════════════════════════════
--
-- Córrelo en el SQL Editor del proyecto de la PLATAFORMA (no el del embudo).
-- No cambia nada: solo `select`.
--
-- ⚠ UNA CONSULTA CADA VEZ. Selecciona con el ratón SOLO el bloque que vas a
--   correr y pulsa Run: Supabase corre lo seleccionado. Si le das a Run con
--   todo el archivo pegado, corre las cuatro, enseña únicamente el resultado
--   de la última, y si esa falla te quedas sin ver ninguna de las otras tres.
--   La que importa es la 1.
--
-- Caso que lo motivó: CORREO@EJEMPLO.COM. Un primer cobro le falló y el
-- segundo le salió bien, pero al entrar le sigue diciendo que actualice el
-- método de pago.
--
-- ── DE DÓNDE SALE ESE MENSAJE, EXACTAMENTE ────────────────────────────────
-- De un solo sitio: `app/miembros/acceso-suspendido/page.tsx`. Ese texto se
-- enseña cuando, y solo cuando, `member_subscriptions.status = 'past_due'`.
-- No es un aviso de Stripe ni una pantalla genérica: es su fila de esta base
-- de datos, que se quedó en 'past_due' y nunca volvió a 'active'.
--
-- La puerta (`requireMiembrosAuth`) deja pasar con 'active', o con 'canceled'
-- mientras el periodo siga vivo. 'past_due' no pasa, aunque el periodo esté
-- pagado. Por eso ve la pantalla de acceso suspendido.
--
-- ── QUIÉN ESCRIBE ESA FILA ────────────────────────────────────────────────
-- Nadie de esta plataforma. El estado entra por `/api/internal/member-sync`,
-- que lo manda el webhook del EMBUDO. El webhook de Stripe de este repo no
-- toca `member_subscriptions` ni una vez (comprobado: no hay una sola
-- llamada a member-sync en `app/api/stripe-webhook/route.ts`).
--
-- Así que el cobro bueno tenía que llegar aquí como `renew` o `activate`.
-- Si la fila sigue en 'past_due', pasó una de estas tres:
--
--   A · El embudo nunca mandó el aviso del cobro bueno.
--   B · Lo mandó, pero traía `source_event_created_at` más viejo que el del
--       fallo, y `applyMembership` descarta los eventos fuera de orden
--       (member-sync/route.ts, `shouldApplyState`).
--   C · Lo mandó, se reclamó en `member_sync_events` como 'processing' y el
--       proceso se murió antes de cerrarlo. Toda reentrega posterior del
--       mismo evento devuelve 409 y el estado no se aplica NUNCA. Este
--       proyecto ha tenido 1102 por CPU; es un final verosímil.
--
-- Las consultas 1 y 3 distinguen cuál de las tres fue.
--
-- ── SI ALGUNA SE QUEJA DE UNA COLUMNA ─────────────────────────────────────
-- Son cuatro consultas sueltas: córrelas de una en una y, si una falla, las
-- otras siguen sirviendo. La 2 pide `manual_access` y `access_role`, que
-- existen solo si se corrió `acceso_manual_tester.sql`; si da error por eso,
-- quita esas dos líneas y vuelve a correrla.


-- ── 1 · SU FILA DE MEMBRESÍA ──────────────────────────────────────────────
select
  email,
  status                                              as estado_plataforma,
  subscription_status                                 as estado_en_stripe,
  to_char(current_period_end, 'DD/MM/YYYY')           as fin_de_periodo,
  current_period_end > now()                          as periodo_vivo,
  to_char(updated_at, 'DD/MM/YYYY HH24:MI')           as ultimo_cambio,
  stripe_customer_id   is not null                    as tiene_customer,
  stripe_subscription_id is not null                  as tiene_suscripcion,
  last_status_event_created_at                        as ultimo_evento_unix,
  to_char(to_timestamp(last_status_event_created_at), 'DD/MM/YYYY HH24:MI')
                                                      as ultimo_evento_aplicado
from public.member_subscriptions
where lower(email) = 'CORREO@EJEMPLO.COM';

-- CÓMO SE LEE
--   estado_plataforma = 'past_due'  → confirmado: es la fila, no la pantalla.
--   estado_en_stripe  = 'active'    → Stripe ya la da por buena y la fila se
--                                     quedó atrás. El cobro bueno no se aplicó.
--   periodo_vivo = true             → tiene periodo pagado por delante.
--   ultimo_evento_aplicado          → la hora del ÚLTIMO aviso que sí entró.
--                                     Si es la hora del fallo y no la del
--                                     cobro bueno, el bueno no llegó o se
--                                     descartó.
--   Cero filas                      → el correo de su fila no es este. Mira la 2.


-- ── 2 · SU CUENTA DE ACCESO ───────────────────────────────────────────────
-- La trampa de siempre: la fila se busca por correo y la sesión usa el de
-- `auth.users`. Si no son el mismo texto, arreglar la fila no le sirve.
select
  u.email                                             as correo_de_la_cuenta,
  (lower(u.email) = 'CORREO@EJEMPLO.COM')        as coincide,
  (u.email <> btrim(u.email))                         as tiene_espacios,
  u.email_confirmed_at is not null                    as correo_confirmado,
  coalesce(p.manual_access, false)                    as acceso_manual,
  coalesce(p.is_admin, false)                         as es_admin,
  to_char(u.created_at,      'DD/MM/YYYY')            as cuenta_creada,
  to_char(u.last_sign_in_at, 'DD/MM/YYYY HH24:MI')    as ultima_entrada
from auth.users u
left join public.profiles p on p.id = u.id
where lower(u.email) like '%nadiagalaxy%'
order by u.last_sign_in_at desc nulls last;


-- ── 3 · AVISOS DEL EMBUDO QUE SE QUEDARON A MEDIAS ────────────────────────
-- `member_sync_events` no guarda el correo, así que esto no se puede filtrar
-- por ella: se miran los últimos y se busca uno atascado por las fechas.
--
-- Una fila en 'processing' de hace horas o días es la causa C: ese aviso no
-- se aplicó y ninguna reentrega lo va a aplicar.
select
  source_event_id,
  source_event_type,
  action                                              as accion,
  processing_status                                   as estado,
  to_char(created_at,   'DD/MM/YYYY HH24:MI')         as llegó,
  to_char(completed_at, 'DD/MM/YYYY HH24:MI')         as completado,
  to_char(error_at,     'DD/MM/YYYY HH24:MI')         as falló
from public.member_sync_events
where processing_status <> 'completed'
order by created_at desc
limit 40;

-- Y el reparto de los últimos siete días, para ver si es solo ella o es el
-- canal entero el que está perdiendo avisos.
select
  processing_status                                   as estado,
  action                                              as accion,
  count(*)                                            as cuantos
from public.member_sync_events
where created_at > now() - interval '7 days'
group by 1, 2
order by 1, 2;


-- ── 4 · LO QUE SÍ SE COBRÓ, SI ESTÁ DE ESTE LADO ──────────────────────────
-- Las ventas de suscripción del embudo viven en el OTRO proyecto. Si aquí
-- sale vacío no significa que no le cobraran; significa que el cobro no pasó
-- por el webhook de esta plataforma. Es informativo, no concluyente.
--
-- Sin nombrar columnas a propósito: la tabla de este proyecto no tiene las
-- mismas que la del embudo (`sale_type` aquí no existe — lo dijo el editor),
-- y nombrar una que falte tumba la consulta entera.
select *
from public.stripe_sales
where lower(customer_email) = 'CORREO@EJEMPLO.COM'
limit 20;


-- ── 5 · ¿A CUÁNTA GENTE MÁS LE PASA ESTO? ─────────────────────────────────
-- La pregunta de verdad. Una fila que dice 'past_due' en la plataforma y
-- 'active' en Stripe se contradice a sí misma: Stripe la da por buena y
-- nosotros la dejamos fuera. Cada fila que salga aquí es una persona que
-- paga y no puede entrar.
select
  email,
  status                                    as estado_plataforma,
  subscription_status                       as estado_en_stripe,
  to_char(current_period_end, 'DD/MM/YYYY') as fin_de_periodo,
  current_period_end > now()                as periodo_vivo,
  to_char(updated_at, 'DD/MM/YYYY HH24:MI') as ultimo_cambio
from public.member_subscriptions
where status = 'past_due'
order by updated_at desc;


-- ════════════════════════════════════════════════════════════════════════════
--  LO QUE SE ENCONTRÓ (13/12/2026)
-- ════════════════════════════════════════════════════════════════════════════
--
--   estado_plataforma      past_due
--   estado_en_stripe       active
--   fin_de_periodo         09/01/2027   (periodo_vivo = true)
--   ultimo_cambio          12/12/2026 16:33
--   ultimo_evento_aplicado 12/12/2026 16:33
--
-- Las dos primeras líneas son el hallazgo: LA FILA SE CONTRADICE. Las dos
-- columnas las escribe el MISMO `update` de `applyMembership` — `status` sale
-- de la acción que manda el embudo y `subscription_status` sale del estado
-- que Stripe traía en ese aviso. O sea que el 12/12 a las 16:33 el embudo
-- dijo «ponla en atrasada» mientras adjuntaba, en el mismo aviso, que Stripe
-- la tenía como ACTIVA.
--
-- No es que se perdiera el aviso del cobro bueno. Es que el embudo decidió
-- 'past_due' mirando la factura que falló, en vez de mirar el estado de la
-- suscripción que venía en el mismo sobre. Y Stripe manda.
--
-- Encima tiene periodo pagado hasta el 09/01/2027. Está fuera de una
-- plataforma que ya pagó, por una contradicción que nosotros mismos
-- guardamos.
--
-- ── Y LA CONSULTA 5, EL MISMO DÍA ─────────────────────────────────────────
-- Ocho filas en 'past_due', TODAS con periodo vivo, y casi todas cambiadas
-- entre el 12 y el 13 de diciembre. De esas ocho, la contradicción la tenía
-- solo ella: las demás salen 'past_due' también en Stripe, o sea que esas sí
-- deben el cobro y la pantalla que ven es la correcta.
--
-- El `update` de abajo se corrió el 13/12/2026 y devolvió una fila:
-- nadiagalaxy97 pasó a 'active' con periodo hasta el 09/01/2027. Los frenos
-- hicieron justo lo suyo — ninguna de las otras siete entraba.
--
-- Lo que queda mirando desde ahí: ocho cobros caídos en un día es un racimo,
-- no una casualidad. Puede ser solo que a mucha gente le toque cobro a mitad
-- de mes, o puede ser otra cosa. La consulta 5 es la que lo vigila.


-- ════════════════════════════════════════════════════════════════════════════
--  Y DESPUÉS: CÓMO SE LE DEVUELVE EL ACCESO
-- ════════════════════════════════════════════════════════════════════════════
--
-- ⚠ ESTO SÍ ESCRIBE. Todo lo de arriba es `select`; esto no. Córrelo solo
--   cuando lo hayas decidido, y seleccionando el bloque entero.
--
-- El panel no sirve: Admin → Suscripciones solo sabe «cancelar» y «borrar».
-- No hay ningún botón que vuelva a poner una fila en 'active'.
--
-- El `update` de abajo no se inventa nada: toma el estado que Stripe ya
-- había mandado en el último aviso (`subscription_status`) y lo copia a la
-- columna que decide el acceso. Y lleva dos frenos puestos:
--
--   · `status = 'past_due'`           — si ya se arregló sola, no hace nada.
--   · `subscription_status = 'active'`— no toca a quien Stripe también dé
--                                        por atrasada. Esa sí debe pagar.
--
-- No toca `last_status_event_created_at` a propósito: así el próximo aviso
-- de verdad del embudo sigue mandando sobre esto, que es como tiene que ser.

update public.member_subscriptions
set status     = 'active',
    updated_at = now()
where lower(email) = 'CORREO@EJEMPLO.COM'
  and status = 'past_due'
  and subscription_status = 'active'
  and current_period_end > now()
returning email, status, subscription_status,
          to_char(current_period_end, 'DD/MM/YYYY') as fin_de_periodo;

-- Tiene que devolver UNA fila con status = 'active'. Cero filas significa
-- que alguno de los frenos saltó: vuelve a la consulta 1 y mira por qué.
--
-- Esto le devuelve el acceso ya. Pero es un parche de una fila: mientras el
-- embudo siga decidiendo 'past_due' por la factura en vez de por el estado
-- de la suscripción, el siguiente cobro fallido de cualquiera vuelve a
-- dejar a esa persona fuera. El arreglo de verdad es que un aviso que trae
-- `subscription_status = 'active'` no pueda cerrar la puerta — y ese cambia
-- cómo se decide el acceso, así que se decide aparte y a conciencia.
