-- ============================================================================
-- ANFITRIÓN DE UNA GRABACIÓN — quién la sostuvo
--                                                       CORRIDA EL 20-12-2026
-- ============================================================================
--
-- EL PROBLEMA
--   Los encuentros convocados ya dicen con quién son (encuentros_anfitrion.sql).
--   El archivo no. Y es justo donde más falta hace: una grabación de hace ocho
--   meses se busca por quién la dio mucho antes que por su título.
--
-- QUÉ HACE
--   Añade `anfitrion` a network_recordings: un NOMBRE escrito a mano, igual
--   que en los encuentros y por las mismas razones — puede ser alguien de
--   fuera, o dos personas.
--
-- QUÉ NO HACE
--   No toca ninguna fila, policy ni permiso. Las grabaciones que ya existan se
--   quedan con el anfitrión vacío y su tarjeta sencillamente no lo dice.
--
-- POR QUÉ ES SU PROPIA COLUMNA Y NO SE DEDUCE DEL ENCUENTRO
--   Porque el calendario y el archivo se emparejan por FECHA, que es una
--   suposición, no un hecho. Casi ninguna grabación tiene encuentro convocado
--   —son de antes de que existiera el calendario— y deducir el anfitrión de
--   algo que no existe deja a todas sin él.
--
-- QUIÉN PUEDE ESCRIBIRLO
--   Administración, igual que el resto de la grabación. Viaja dentro de la
--   policy de UPDATE que ya existe.
--
-- CÓMO APLICARLO
--   Supabase → SQL Editor → Run. Idempotente.
--
-- CÓMO DESHACERLO
--   alter table public.network_recordings drop column if exists anfitrion;
-- ============================================================================


alter table public.network_recordings
  add column if not exists anfitrion text;

comment on column public.network_recordings.anfitrion is
  'Nombre de quien sostuvo el encuentro grabado, escrito a mano. No apunta a ninguna cuenta.';

-- Se filtra por anfitrión en el archivo, y el archivo solo crece.
create index if not exists network_recordings_anfitrion_idx
  on public.network_recordings (anfitrion)
  where anfitrion is not null;


-- ── Comprobación ────────────────────────────────────────────────────────────
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'network_recordings'
  and column_name = 'anfitrion';
