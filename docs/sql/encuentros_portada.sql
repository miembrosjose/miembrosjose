-- ============================================================================
-- BANNER DE UN ENCUENTRO — la imagen que lo anuncia
--                                                       CORRIDA EL 20-12-2026
-- ============================================================================
--
-- EL PROBLEMA
--   Las tarjetas de los encuentros se dibujan con un degradado de colores
--   hecho a mano, porque no hay ninguna imagen que enseñar. Tres encuentros
--   seguidos se ven como tres rectángulos de color: distinguibles, pero no
--   dicen nada de lo que va a pasar en cada uno.
--
-- QUÉ HACE ESTA MIGRACIÓN
--   Añade una sola columna, `portada`: la dirección de la imagen que anuncia
--   el encuentro. Nula mientras no se suba ninguna, y entonces sigue
--   dibujándose el degradado de siempre.
--
-- QUÉ NO HACE
--   No toca ninguna fila, ninguna policy ni ningún permiso. Los encuentros que
--   ya existan se quedan exactamente igual, con la portada vacía.
--
-- QUIÉN PUEDE PONERLA
--   Nadie nuevo. Quien ya podía editar el encuentro —su organizador mientras
--   conserve la función, o administración— y nadie más. Eso lo decide la
--   policy de UPDATE que ya existe sobre esta tabla; esta columna viaja dentro
--   de ella y no necesita permiso propio.
--
--   La imagen, además, solo puede ser una de las nuestras: el servidor rechaza
--   cualquier dirección que no venga de nuestro propio almacenamiento, así que
--   no se puede apuntar a una foto de otro sitio.
--
-- CÓMO APLICARLO
--   Supabase → SQL Editor → Run. Idempotente: correrlo dos veces no hace daño.
--
-- CÓMO DESHACERLO
--   alter table public.network_meetings drop column if exists portada;
--   -- Se pierden las direcciones guardadas. Las imágenes en sí siguen
--   -- estando donde estén; esto solo olvida cuál era de cuál.
-- ============================================================================


alter table public.network_meetings
  add column if not exists portada text;

comment on column public.network_meetings.portada is
  'Dirección de la imagen que anuncia el encuentro. Nula = se dibuja el degradado.';


-- ── Comprobación ────────────────────────────────────────────────────────────
-- Que la columna está y admite nulos.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'network_meetings'
  and column_name = 'portada';
