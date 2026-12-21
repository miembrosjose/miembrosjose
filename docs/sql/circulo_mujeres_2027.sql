-- ============================================================================
-- CÍRCULO DE MUJERES 2027 — las doce lunas llenas
--                                                    [PENDIENTE DE EJECUTAR]
-- ============================================================================
--
-- QUÉ HACE
--   Convoca doce encuentros «Círculo de Mujeres», uno por cada luna llena de
--   2027, a las 11:00 de la mañana hora de Ciudad de México.
--
-- CÓMO SE ELIGIERON LAS FECHAS
--   Son los instantes reales de luna llena (algoritmo de Meeus, cap. 49,
--   contrastado con las efemérides publicadas: coincide al minuto). El día que
--   se usa es el día EN MÉXICO, no el día en UTC, porque el círculo se vive a
--   las 11 de la mañana allí. Eso cambia dos fechas respecto a lo que publican
--   casi todas las webs de fases lunares:
--     · junio     — 18 en México (allí la luna llena es a las 18:44 del 18);
--                   las webs dicen 19, que es la fecha en UTC.
--     · noviembre — 13 en México (21:25 del 13); las webs dicen 14.
--
-- POR QUÉ LA HORA SE ESCRIBE «America/Mexico_City» Y NO «-06»
--   Para que diga lo que quiere decir. Si algún día México volviera a mover el
--   reloj, Postgres recalcularía el instante solo; con un -06 a mano quedaría
--   congelado y habría que corregir doce filas a mano.
--
-- QUEDAN EN BORRADOR, Y POR QUÉ
--   Nadie los ve todavía. La base de datos exige un enlace para todo encuentro
--   en línea (la restricción network_meetings_modalidad_coherente), y el de
--   cada círculo es distinto. Así que cada fila lleva un enlace provisional que
--   apunta a la propia Red, y hay que cambiarlo en el panel antes de cada luna.
--   Publicar uno con el enlace provisional puesto llevaría a la gente de vuelta
--   a la pestaña de Encuentros: raro, pero nunca a una página rota.
--
--   Para publicarlos todos de golpe cuando tengas los enlaces:
--     update public.network_meetings set estado = 'publicado'
--     where titulo = 'Círculo de Mujeres' and starts_at >= '2027-01-01';
--
-- ANTES DE CORRERLO: PON TU CORREO
--   Abajo, en la línea que dice CORREO. Es el correo con el que entras a Los
--   144000, y sirve solo para que los encuentros queden convocados a tu nombre
--   —así puedes editarlos desde el panel—. Si no coincide con ninguna cuenta,
--   el archivo se para y no inserta nada.
--
-- SE PUEDE CORRER DOS VECES
--   No duplica: cada fila solo entra si no hay ya un «Círculo de Mujeres» a esa
--   misma hora.
--
-- CÓMO DESHACERLO
--   delete from public.network_meetings
--   where titulo = 'Círculo de Mujeres'
--     and starts_at >= '2027-01-01' and starts_at < '2028-01-01'
--     and estado = 'borrador';
-- ============================================================================


do $$
declare
  -- ⬇⬇⬇  PON AQUÍ TU CORREO  ⬇⬇⬇
  correo    text := 'CORREO@EJEMPLO.COM';
  -- ⬆⬆⬆

  quien     uuid;
  provisional constant text := 'https://los144000.com/miembros/red#encuentros';
  puestos   int := 0;
  f         timestamptz;
begin
  select u.id into quien
  from auth.users u
  where lower(u.email) = lower(btrim(correo));

  if quien is null then
    raise exception
      'No hay ninguna cuenta con el correo %. Corrige la línea del correo y vuelve a correr el archivo. No se insertó nada.',
      correo;
  end if;

  foreach f in array array[
  -- viernes   2027-01-22 · luna llena a las 06:17
  ('2027-01-22 11:00:00 America/Mexico_City'),
  -- sábado    2027-02-20 · luna llena a las 17:23
  ('2027-02-20 11:00:00 America/Mexico_City'),
  -- lunes     2027-03-22 · luna llena a las 04:43
  ('2027-03-22 11:00:00 America/Mexico_City'),
  -- martes    2027-04-20 · luna llena a las 16:27
  ('2027-04-20 11:00:00 America/Mexico_City'),
  -- jueves    2027-05-20 · luna llena a las 04:58
  ('2027-05-20 11:00:00 America/Mexico_City'),
  -- viernes   2027-06-18 · luna llena a las 18:44
  ('2027-06-18 11:00:00 America/Mexico_City'),
  -- domingo   2027-07-18 · luna llena a las 09:44
  ('2027-07-18 11:00:00 America/Mexico_City'),
  -- martes    2027-08-17 · luna llena a las 01:28
  ('2027-08-17 11:00:00 America/Mexico_City'),
  -- miércoles 2027-09-15 · luna llena a las 17:03
  ('2027-09-15 11:00:00 America/Mexico_City'),
  -- viernes   2027-10-15 · luna llena a las 07:47
  ('2027-10-15 11:00:00 America/Mexico_City'),
  -- sábado    2027-11-13 · luna llena a las 21:25
  ('2027-11-13 11:00:00 America/Mexico_City'),
  -- lunes     2027-12-13 · luna llena a las 10:08
  ('2027-12-13 11:00:00 America/Mexico_City')
  ]::timestamptz[]
  loop
    insert into public.network_meetings
      (created_by, titulo, descripcion, lugar, starts_at,
       modalidad, enlace, city_id, country_code, estado)
    select
      quien,
      'Círculo de Mujeres',
      'Nos reunimos en cada luna llena.',
      '',
      f,
      'online',
      provisional,
      null,
      null,
      'borrador'
    where not exists (
      select 1 from public.network_meetings m
      where m.titulo = 'Círculo de Mujeres' and m.starts_at = f
    );
    puestos := puestos + case when found then 1 else 0 end;
  end loop;

  raise notice 'Círculos de Mujeres convocados: % de 12 (los que faltaban).', puestos;
end $$;


-- ── Comprobación ────────────────────────────────────────────────────────────
-- Las doce fechas tal como las verá quien esté en México.
select
  id,
  to_char(starts_at at time zone 'America/Mexico_City', 'TMDay DD/MM/YYYY HH24:MI') as "en México",
  estado,
  modalidad
from public.network_meetings
where titulo = 'Círculo de Mujeres'
  and starts_at >= '2027-01-01' and starts_at < '2028-01-01'
order by starts_at;
