-- ════════════════════════════════════════════════════════════════════════════
--  «TU PAGO NECESITA ATENCIÓN» A QUIEN YA PAGÓ · diagnóstico y reset
-- ════════════════════════════════════════════════════════════════════════════
--
-- Para cuando alguien escribe diciendo que no puede entrar, que cierra sesión
-- y vuelve a caer en la pantalla de actualizar el método de pago, y que su
-- cobro está al día.
--
-- Córrelo en el SQL Editor del proyecto de la PLATAFORMA (no el del embudo).
--
-- ⚠ SON DOS PASOS. Selecciona con el ratón SOLO el bloque que vas a correr y
--   pulsa Run: Supabase corre lo que esté seleccionado. El paso 1 solo mira;
--   el paso 2 escribe.
--
-- ⚠ EL CORREO VA EN DOS SITIOS, uno por paso. Están marcados. Este archivo no
--   lleva ningún correo de nadie escrito a propósito: el repositorio es
--   público (ver repo-publico) y el correo de una miembro es suyo, no nuestro.
--
--
-- ── DE DÓNDE SALE ESA PANTALLA ────────────────────────────────────────────
-- De `app/miembros/acceso-suspendido/page.tsx`, y se enseña cuando
-- `member_subscriptions.status = 'past_due'`. No es un aviso de Stripe: es su
-- fila de esta base de datos.
--
-- La puerta (`requireMiembrosAuth`) deja entrar de tres maneras:
--   · es admin (`profiles.is_admin`), o
--   · tiene acceso manual (`profiles.manual_access` o `access_role`), o
--   · su suscripción está en 'active' — o en 'canceled' o 'past_due' con el
--     periodo pagado todavía vivo.
--
-- Lo último cambió el 23-12-2026. Hasta entonces una suscripción CANCELADA
-- conservaba el acceso hasta que se acabase lo pagado, pero una ATRASADA lo
-- perdía en el acto aunque el periodo pagado siguiese vivo: a quien le fallaba
-- el siguiente cobro se le cerraba la puerta de un mes que ya estaba pagado.
-- Ahora las dos se tratan igual, y la regla vive en un solo sitio,
-- `lib/acceso-pagado.ts`, que es de donde la leen la puerta de /miembros, los
-- audios privados y los listados de la Red.
--
-- Por eso el paso 2 casi nunca hará falta ya: prueba primero si entra.
--
-- ── QUIÉN ESCRIBE ESA FILA ────────────────────────────────────────────────
-- Nadie de esta plataforma. El estado entra por `/api/internal/member-sync`,
-- que lo manda el webhook del EMBUDO (otro Supabase). El webhook de Stripe de
-- este repo no toca `member_subscriptions` ni una vez.
--
-- Desde el 13-12-2026 `member-sync/estado.ts` ignora un 'past_due' que venga
-- con `subscription_status = 'active'` en el mismo sobre. Pero SOLO con el
-- 'active' literal: si el embudo manda 'past_due' con 'unpaid', con
-- 'incomplete' o sin nada, la fila se va a 'past_due' igual. El paso 1 enseña
-- qué trajo el último aviso, que es lo que distingue un caso del otro.


-- ════════════════════════════════════════════════════════════════════════════
--  PASO 1 · QUÉ LE PASA  (solo lee)
-- ════════════════════════════════════════════════════════════════════════════
-- Todo en una fila: su membresía, su cuenta de acceso y las vías de entrada.

select
  -- ── Su membresía ──────────────────────────────────────────────────────
  m.email                                             as correo_de_la_fila,
  m.status                                            as estado_plataforma,
  m.subscription_status                               as estado_en_stripe,
  to_char(m.current_period_end, 'DD/MM/YYYY')         as paga_hasta,
  (m.current_period_end > now())                      as periodo_vivo,
  to_char(m.updated_at, 'DD/MM/YYYY HH24:MI')         as ultimo_cambio,
  to_char(to_timestamp(m.last_status_event_created_at), 'DD/MM/YYYY HH24:MI')
                                                      as ultimo_aviso_aplicado,

  -- ── Su cuenta ─────────────────────────────────────────────────────────
  u.email                                             as correo_de_la_cuenta,
  (lower(btrim(u.email)) = lower(btrim(m.email)))     as correos_iguales,
  (u.email_confirmed_at is not null)                  as correo_confirmado,
  to_char(u.last_sign_in_at, 'DD/MM/YYYY HH24:MI')    as ultima_entrada,

  -- ── Las otras dos puertas ─────────────────────────────────────────────
  coalesce(p.is_admin, false)                         as es_admin,

  -- ── El veredicto, con la misma regla que la puerta ────────────────────
  (m.status = 'active'
   or (m.status in ('canceled', 'past_due') and m.current_period_end > now()))
                                                      as la_puerta_la_deja_pasar

from public.member_subscriptions m
full outer join auth.users u
  on lower(btrim(u.email)) = lower(btrim(m.email))
left join public.profiles p on p.id = u.id
-- ⬇⬇⬇ EL CORREO, AQUÍ ⬇⬇⬇
where lower(btrim(coalesce(m.email, u.email))) = lower(btrim('CORREO@EJEMPLO.COM'));

-- CÓMO SE LEE
--
--   la_puerta_la_deja_pasar = true
--       La fila está bien y el problema es otro: que entre en una ventana
--       privada o que borre las cookies de los144000.com. Una sesión vieja
--       puede quedarse pegada a la pantalla de suspendido.
--
--   estado_plataforma = 'past_due' y periodo_vivo = true
--       Está fuera de un periodo que ya pagó. El paso 2 lo arregla.
--
--   estado_en_stripe = 'active'
--       Stripe la da por buena: la fila se contradice a sí misma y el aviso
--       que la tumbó no debería haber contado. Caso de libro.
--
--   estado_en_stripe = 'unpaid' / 'incomplete' / vacío
--       El arreglo de estado.ts NO cubre esto, porque solo respeta el
--       'active' literal. Si el periodo sigue vivo, el paso 2 vale igual.
--
--   correos_iguales = false, o una de las dos mitades vacía
--       Su cuenta y su fila de membresía NO son el mismo correo. Arreglar la
--       fila no le va a servir de nada: el problema es el correo. Mira cuál
--       trae cada columna antes de tocar nada.
--
--   periodo_vivo = false
--       No tiene periodo pagado por delante. Entonces la pantalla dice la
--       verdad y lo que toca es que pague, no un reset.
--
--   Cero filas
--       Ni cuenta ni membresía con ese correo. Comprueba cómo lo escribió.


-- ════════════════════════════════════════════════════════════════════════════
--  PASO 2 · DEVOLVERLE EL ACCESO  (esto SÍ escribe)
-- ════════════════════════════════════════════════════════════════════════════
--
-- El panel no sirve: Admin → Suscripciones solo sabe cancelar y borrar. No
-- hay ningún botón que devuelva una fila a 'active'.
--
-- El freno es uno solo y es el honesto: `current_period_end > now()`. O sea,
-- se le devuelve el acceso a lo que ya está pagado, y nada más. Si el periodo
-- se acabó, esto no hace nada y devuelve cero filas — que es lo correcto.
--
-- `last_status_event_created_at` NO se toca a propósito: así el próximo aviso
-- de verdad del embudo sigue mandando sobre esto, que es como tiene que ser.
-- Lo cual significa que esto es un parche de una fila: si el embudo vuelve a
-- mandar 'past_due', la persona vuelve a quedarse fuera.

update public.member_subscriptions
set status     = 'active',
    updated_at = now()
-- ⬇⬇⬇ EL CORREO, OTRA VEZ ⬇⬇⬇
where lower(btrim(email)) = lower(btrim('CORREO@EJEMPLO.COM'))
  and status <> 'active'
  and current_period_end > now()
returning email,
          status                                    as estado_ahora,
          subscription_status                       as estado_en_stripe,
          to_char(current_period_end, 'DD/MM/YYYY') as paga_hasta;

-- Tiene que devolver UNA fila con estado_ahora = 'active'.
--
-- Cero filas quiere decir que el freno saltó: o ya estaba en 'active' (y el
-- problema es la sesión pegada: ventana privada), o el periodo se acabó (y
-- entonces sí debe pagar). Vuelve al paso 1 y míralo.


-- ════════════════════════════════════════════════════════════════════════════
--  PASO 3 · ¿A CUÁNTA GENTE MÁS LE ESTÁ PASANDO?  (solo lee)
-- ════════════════════════════════════════════════════════════════════════════
-- La pregunta de verdad. Cada fila que salga aquí es alguien que pagó y no
-- puede entrar. Sin correo: esto no hay que personalizarlo.

select
  status                                    as estado_plataforma,
  subscription_status                       as estado_en_stripe,
  to_char(current_period_end, 'DD/MM/YYYY') as paga_hasta,
  to_char(updated_at, 'DD/MM/YYYY HH24:MI') as ultimo_cambio
from public.member_subscriptions
where status = 'past_due'
  and current_period_end > now()
order by updated_at desc;
