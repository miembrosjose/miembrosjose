-- ============================================================================
-- ANFITRIÓN DE UN ENCUENTRO — quién lo sostiene
--                                                       CORRIDA EL 20-12-2026
-- ============================================================================
--
-- EL PROBLEMA
--   Un encuentro dice cuándo, dónde y de qué va, pero no CON QUIÉN. Y para
--   decidir si vas, quién lo sostiene pesa tanto como el tema.
--
--   La tabla guarda `created_by`, pero eso es quien lo dio de alta en la
--   plataforma, que no es lo mismo: lo normal es que lo cree administración
--   para alguien, o que lo sostengan dos personas, o que el anfitrión sea un
--   invitado que ni siquiera tiene cuenta aquí.
--
-- QUÉ HACE ESTA MIGRACIÓN
--   Añade una sola columna, `anfitrion`: un NOMBRE, escrito a mano. No apunta
--   a ninguna cuenta a propósito, por lo de arriba: «José y Regi» o el nombre
--   de un invitado de fuera tienen que caber.
--
-- QUÉ NO HACE
--   No toca ninguna fila, ninguna policy ni ningún permiso. Los encuentros que
--   ya existan se quedan igual, con el anfitrión vacío, y la tarjeta
--   sencillamente no dice con quién es.
--
-- QUIÉN PUEDE ESCRIBIRLO
--   Nadie nuevo: quien ya podía editar el encuentro. Viaja dentro de la policy
--   de UPDATE que ya existe y no necesita permiso propio.
--
-- CÓMO APLICARLO
--   Supabase → SQL Editor → Run. Idempotente: correrlo dos veces no hace daño.
--
-- CÓMO DESHACERLO
--   alter table public.network_meetings drop column if exists anfitrion;
-- ============================================================================


alter table public.network_meetings
  add column if not exists anfitrion text;

comment on column public.network_meetings.anfitrion is
  'Nombre de quien sostiene el encuentro, escrito a mano. No apunta a ninguna cuenta: puede ser un invitado de fuera o más de una persona.';


-- ── Comprobación ────────────────────────────────────────────────────────────
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'network_meetings'
  and column_name = 'anfitrion';
