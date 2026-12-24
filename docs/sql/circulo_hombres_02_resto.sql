-- ============================================================================
--  RECORDANDO EN TRIBU · CÍRCULO DE HOMBRES · PASO 2 de 2: los otros once
-- ============================================================================
--
-- ⚠ CORRE PRIMERO circulo_hombres_01_base.sql Y SÚBELE LA FOTO al encuentro
--   del 20 de enero. Este paso copia esa foto a los otros once. Si la foto no
--   está, te avisa y los crea sin ella; súbela y vuelve a correr esto.
--
-- ⚠ PEGA EL ENLACE DE ZOOM en la variable «zoom», el mismo del paso 1. Este
--   repositorio es PÚBLICO y el enlace lleva la contraseña dentro, así que no
--   se guarda aquí. Si no lo pegas, el SQL para solo y no toca nada.
--
-- QUÉ HACE
--   Pone los once encuentros que faltan de 2027, a las 11:00 de México, en
--   Zoom, con Víctor de anfitrión, en BORRADOR y con la foto de enero.
--
-- DE DÓNDE SALEN LAS FECHAS
--   Del día en que el Sol entra en cada signo, en hora de México. Vienen del
--   calendario de efemérides de Kosmo, que cita JPL Horizons de la NASA, y
--   están contrastadas con otras fuentes. NO coinciden con las listas que
--   circulan por ahí, porque casi todas dan la hora en UTC y México va seis
--   horas por detrás: Libra entra el 23 de septiembre a las 00:02 de México,
--   por dos minutos. Cada fecha lleva al lado el instante exacto.
--
--   DOS VAN AL DÍA SIGUIENTE a propósito. En Leo y en Capricornio el Sol
--   entra ya de noche (19:05 del 22 de julio y 20:42 del 21 de diciembre),
--   así que un círculo a las 11 de la mañana de ese día caería todavía con el
--   Sol en el signo anterior. Se pasan al 23 de julio y al 22 de diciembre,
--   que es la primera mañana con el Sol ya dentro. Decidido así el 23-12-2026.
--
-- SE PUEDE CORRER LAS VECES QUE HAGA FALTA
--   Si ya existe uno a esa hora exacta, lo corrige en vez de duplicarlo.
--   El estado no se toca: lo que ya esté publicado sigue publicado.
--
-- CUANDO QUIERAS PUBLICARLOS
--   update public.network_meetings set estado = 'publicado'
--   where titulo = 'Recordando en Tribu: Círculo de Hombres'
--     and starts_at >= '2027-01-01' and starts_at < '2028-01-01';
--
-- CÓMO DESHACERLO
--   delete from public.network_meetings
--   where titulo = 'Recordando en Tribu: Círculo de Hombres'
--     and starts_at >= '2027-01-01' and starts_at < '2028-01-01'
--     and estado = 'borrador';
-- ============================================================================


do $$
declare
  titulo_nuevo constant text := 'Recordando en Tribu: Círculo de Hombres';
  descr        constant text :=
    'Cada vez que el Sol cambia de signo, los hombres nos reunimos. Un espacio ' ||
    'para dejar la armadura en la puerta, hablar sin adornos y recordar, en tribu, ' ||
    'de qué estamos hechos.';
  -- El mismo enlace del paso 1. No se guarda aquí: el repositorio es público.
  zoom         constant text := 'PEGA AQUÍ EL ENLACE DE ZOOM';
  anfitrion_n  constant text := 'Víctor';

  -- Opcional: déjalo vacío y resuelve la cuenta solo.
  correo       text := '';

  quien        uuid;
  usado        text;
  portada_base text;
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
    raise notice 'Quedan convocados por %.', usado;
  else
    select u.id into quien from auth.users u
    where lower(u.email) = lower(btrim(correo));
    if quien is null then
      raise exception
        'No hay ninguna cuenta con el correo %. Corrígelo o déjalo vacío. No se tocó nada.',
        correo;
    end if;
  end if;

  -- ── 2. La foto sale del círculo de hombres que ya tenga una ───────────────
  select m.portada into portada_base
  from public.network_meetings m
  where m.titulo = titulo_nuevo
    and m.portada is not null
  order by m.starts_at
  limit 1;

  if portada_base is null then
    raise notice 'SIN FOTO: ningún Círculo de Hombres tiene imagen todavía. Los once quedan sin ella. Súbesela al del 20 de enero desde el panel y vuelve a correr esto.';
  else
    raise notice 'Foto copiada del Círculo de Hombres que ya la tenía.';
  end if;

  -- ── 3. Los once cambios de signo que faltan ───────────────────────────────
  foreach f in array array[
    -- jueves    2027-02-18 · Piscis      · el Sol entra el 18/02 a las 15:33 MX
    ('2027-02-18 11:00:00 America/Mexico_City'),
    -- sábado    2027-03-20 · Aries       · el Sol entra el 20/03 a las 14:25 MX
    ('2027-03-20 11:00:00 America/Mexico_City'),
    -- martes    2027-04-20 · Tauro       · el Sol entra el 20/04 a las 01:18 MX
    ('2027-04-20 11:00:00 America/Mexico_City'),
    -- viernes   2027-05-21 · Géminis     · el Sol entra el 21/05 a las 00:18 MX
    ('2027-05-21 11:00:00 America/Mexico_City'),
    -- lunes     2027-06-21 · Cáncer      · el Sol entra el 21/06 a las 08:11 MX
    ('2027-06-21 11:00:00 America/Mexico_City'),
    -- viernes   2027-07-23 · Leo         · el Sol entró el 22/07 a las 19:05 MX ← día siguiente
    ('2027-07-23 11:00:00 America/Mexico_City'),
    -- lunes     2027-08-23 · Virgo       · el Sol entra el 23/08 a las 02:14 MX
    ('2027-08-23 11:00:00 America/Mexico_City'),
    -- jueves    2027-09-23 · Libra       · el Sol entra el 23/09 a las 00:02 MX
    ('2027-09-23 11:00:00 America/Mexico_City'),
    -- sábado    2027-10-23 · Escorpio    · el Sol entra el 23/10 a las 09:33 MX
    ('2027-10-23 11:00:00 America/Mexico_City'),
    -- lunes     2027-11-22 · Sagitario   · el Sol entra el 22/11 a las 07:16 MX
    ('2027-11-22 11:00:00 America/Mexico_City'),
    -- miércoles 2027-12-22 · Capricornio · el Sol entró el 21/12 a las 20:42 MX ← día siguiente
    ('2027-12-22 11:00:00 America/Mexico_City')
  ]::timestamptz[]
  loop
    update public.network_meetings
    set titulo       = titulo_nuevo,
        descripcion  = descr,
        lugar        = 'Zoom',
        modalidad    = 'online',
        enlace       = zoom,
        anfitrion    = anfitrion_n,
        city_id      = null,
        country_code = null,
        portada      = coalesce(portada_base, portada)
    where starts_at = f
      and titulo = titulo_nuevo;

    if found then
      corregidas := corregidas + 1;
    else
      insert into public.network_meetings
        (created_by, titulo, descripcion, lugar, starts_at, modalidad,
         enlace, anfitrion, portada, city_id, country_code, estado)
      values
        (quien, titulo_nuevo, descr, 'Zoom', f, 'online',
         zoom, anfitrion_n, portada_base, null, null, 'borrador');
      puestas := puestas + 1;
    end if;
  end loop;

  raise notice 'Círculo de Hombres 2027: % creados, % corregidos. Con el de enero son 12.', puestas, corregidas;
end $$;


-- ── Comprobación ────────────────────────────────────────────────────────────
-- Los doce, tal como los verá quien esté en México.
select
  to_char(starts_at at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI') as "en México",
  anfitrion,
  estado,
  case when portada is null then 'SIN FOTO' else 'con foto' end as foto,
  case when enlace is null or enlace = '' then 'SIN ENLACE' else 'con enlace' end as zoom
from public.network_meetings
where titulo = 'Recordando en Tribu: Círculo de Hombres'
  and starts_at >= '2027-01-01' and starts_at < '2028-01-01'
order by starts_at;

-- ¿Se solapa alguno con el Círculo de Mujeres? No debería: ningún cambio de
-- signo de 2027 cae en luna llena, pero esto lo comprueba en vez de confiar.
select
  to_char(starts_at at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI') as "en México",
  count(*) as cuantos,
  string_agg(titulo, ' + ') as cuales
from public.network_meetings
where starts_at >= '2027-01-01' and starts_at < '2028-01-01'
group by starts_at
having count(*) > 1
order by starts_at;
