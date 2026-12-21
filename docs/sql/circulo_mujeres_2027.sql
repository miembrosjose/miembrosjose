-- ============================================================================
-- SESIONES DE LUNA LLENA: CÍRCULO DE MUJERES — 2027
--                                                       CORRIDA EL 21-12-2026
-- ============================================================================
--
-- QUÉ HACE
--   Deja las doce lunas llenas de 2027 convocadas a las 11:00 de la mañana
--   hora de Ciudad de México, con su título, su descripción, su Zoom, su
--   anfitriona y la misma portada en las doce.
--
-- SE PUEDE CORRER LAS VECES QUE HAGA FALTA
--   No duplica y no se queda a medias: pone las que falten y CORRIGE las que
--   ya estuvieran, vengan de una corrida anterior o las hayas creado a mano.
--   Si cambias un texto aquí arriba y vuelves a correrlo, se actualizan las
--   doce.
--
-- LO QUE NO TOCA: EL ESTADO
--   Si alguna ya estuviera publicada, se queda publicada. El archivo solo pone
--   en borrador las que crea de cero. Así no se te despublica nada sin querer.
--
-- LA PORTADA SE COPIA, NO SE ESCRIBE
--   La imagen tiene que estar subida a la plataforma (R2): una dirección de
--   fuera recogería la IP de quien abra la página y se rompería el día que la
--   borren. Por eso el archivo no pide una URL: busca el encuentro que ya
--   tenga la portada puesta y la copia a las doce. Te dice de cuál la sacó.
--
--   Si no encuentra ninguna, no se para: deja las doce sin portada y te avisa.
--   Sube la foto a cualquiera de ellas desde el panel y vuelve a correrlo.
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
-- ANTES DE CORRERLO: PEGA EL ZOOM
--   Busca abajo la línea que dice PEGA AQUÍ EL ENLACE DE ZOOM y pon el enlace
--   de la sala. No se guarda en el repositorio a propósito: el repositorio es
--   público y el enlace lleva la contraseña dentro, así que cualquiera que
--   pasara por aquí podría entrar a la sesión. Si no lo pegas, el archivo se
--   para y no toca nada.
--
-- A NOMBRE DE QUIÉN QUEDAN
--   De la cuenta de administración más antigua, y te dice cuál. Ese nombre no
--   se ve en ninguna pantalla: solo decide quién puede editarlas sin ser
--   admin. Escribe un correo abajo si prefieres otra cuenta.
--
-- CUANDO QUIERAS PUBLICARLAS
--   update public.network_meetings set estado = 'publicado'
--   where titulo = 'Sesiones de Luna Llena: Círculo de Mujeres'
--     and starts_at >= '2027-01-01' and starts_at < '2028-01-01';
--
-- CÓMO DESHACERLO
--   delete from public.network_meetings
--   where titulo = 'Sesiones de Luna Llena: Círculo de Mujeres'
--     and starts_at >= '2027-01-01' and starts_at < '2028-01-01'
--     and estado = 'borrador';
-- ============================================================================


do $$
declare
  -- ── Lo que se pone en las doce ────────────────────────────────────────────
  titulo_nuevo constant text := 'Sesiones de Luna Llena: Círculo de Mujeres';
  descr        constant text :=
    'Cada luna llena, un encuentro diferente entre mujeres, guiado por la ' ||
    'energía del momento. Un espacio íntimo para soltar, sentir y volver a nosotras.';
  -- El enlace de Zoom NO se guarda aquí: este repositorio es público y lleva
  -- la contraseña dentro, así que cualquiera podría entrar a la sesión.
  -- Pégalo en esta línea justo antes de correrlo, en el SQL Editor.
  zoom         constant text := 'PEGA AQUÍ EL ENLACE DE ZOOM';
  anfitriona   constant text := 'Adriana';

  -- Cómo se llamaban antes, para reconocer las que ya estén puestas.
  titulo_viejo constant text := 'Círculo de Mujeres';

  -- Opcional: déjalo vacío y resuelve la cuenta solo.
  correo       text := '';

  quien        uuid;
  usado        text;
  portada_base text;
  de_donde     text;
  puestas      int := 0;
  corregidas   int := 0;
  f            timestamptz;
begin
  -- ── 0. ¿Está el Zoom? ─────────────────────────────────────────────────────
  if zoom = 'PEGA AQUÍ EL ENLACE DE ZOOM' or zoom !~ '^https?://' then
    raise exception
      'Falta el enlace de Zoom. Pégalo arriba, en la línea de la variable «zoom». No se tocó nada.';
  end if;

  -- ── 1. A nombre de quién ──────────────────────────────────────────────────
  if btrim(coalesce(correo, '')) = '' then
    select u.id, u.email into quien, usado
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.is_admin
    order by u.created_at
    limit 1;

    if quien is null then
      raise exception
        'No hay ninguna cuenta de administración en profiles.is_admin. No se tocó nada.';
    end if;
    raise notice 'Quedan convocadas por %.', usado;
  else
    select u.id into quien from auth.users u
    where lower(u.email) = lower(btrim(correo));
    if quien is null then
      raise exception
        'No hay ninguna cuenta con el correo %. Corrígelo o déjalo vacío. No se tocó nada.',
        correo;
    end if;
  end if;

  -- ── 2. De dónde sale la portada ───────────────────────────────────────────
  -- Primero entre los círculos; si no, el encuentro con portada más reciente.
  select m.portada, m.titulo into portada_base, de_donde
  from public.network_meetings m
  where m.portada is not null
    and (m.titulo in (titulo_nuevo, titulo_viejo)
         or m.titulo ilike '%luna llena%'
         or m.titulo ilike '%círculo de mujeres%')
  order by m.created_at desc
  limit 1;

  if portada_base is null then
    select m.portada, m.titulo into portada_base, de_donde
    from public.network_meetings m
    where m.portada is not null
    order by m.created_at desc
    limit 1;
  end if;

  if portada_base is null then
    raise notice 'Sin portada: no hay ningún encuentro con imagen subida. Las doce quedan sin foto; súbela a una desde el panel y vuelve a correr esto.';
  else
    raise notice 'Portada copiada de «%».', de_donde;
  end if;

  -- ── 3. Las doce lunas ─────────────────────────────────────────────────────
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
    -- Corregir la que ya estuviera a esa hora exacta, se llame como se llame
    -- de las dos maneras conocidas. El estado no se toca a propósito.
    update public.network_meetings
    set titulo      = titulo_nuevo,
        descripcion = descr,
        lugar       = 'Zoom',
        modalidad   = 'online',
        enlace      = zoom,
        anfitrion   = anfitriona,
        city_id     = null,
        country_code = null,
        portada     = coalesce(portada_base, portada)
    where starts_at = f
      and titulo in (titulo_nuevo, titulo_viejo);

    if found then
      corregidas := corregidas + 1;
    else
      insert into public.network_meetings
        (created_by, titulo, descripcion, lugar, starts_at, modalidad,
         enlace, anfitrion, portada, city_id, country_code, estado)
      values
        (quien, titulo_nuevo, descr, 'Zoom', f, 'online',
         zoom, anfitriona, portada_base, null, null, 'borrador');
      puestas := puestas + 1;
    end if;
  end loop;

  raise notice 'Lunas llenas 2027: % creadas, % corregidas. Total 12.', puestas, corregidas;
end $$;


-- ── Comprobación ────────────────────────────────────────────────────────────
-- Las doce, tal como las verá quien esté en México.
select
  to_char(starts_at at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI') as "en México",
  estado,
  anfitrion,
  case when portada is null then 'SIN FOTO' else 'con foto' end as foto,
  case when enlace like 'https://us06web.zoom.us/%' then 'Zoom puesto' else enlace end as enlace
from public.network_meetings
where titulo = 'Sesiones de Luna Llena: Círculo de Mujeres'
  and starts_at >= '2027-01-01' and starts_at < '2028-01-01'
order by starts_at;

-- ¿Quedó algún borrador suelto de cuando lo creaste a mano? Bórralo desde el
-- panel si aparece aquí.
select id, titulo,
       to_char(starts_at at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI') as "en México",
       estado
from public.network_meetings
where (titulo ilike '%círculo de mujeres%' or titulo ilike '%luna llena%')
  and titulo <> 'Sesiones de Luna Llena: Círculo de Mujeres'
order by starts_at;
