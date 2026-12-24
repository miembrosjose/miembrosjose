-- ============================================================================
--  RECORDANDO EN TRIBU · CÍRCULO DE HOMBRES · PASO 1 de 2: el primero
-- ============================================================================
--
-- Crea UN solo encuentro, el de enero, para que puedas subirle la foto desde
-- el panel. Los otros once salen del paso 2, que copia esa misma foto.
--
-- QUÉ HACE
--   Pone en el calendario «Recordando en Tribu: Círculo de Hombres» del
--   20 de enero de 2027 a las 11:00 de México, en Zoom, con Víctor de
--   anfitrión, y lo deja en BORRADOR: no lo ve nadie hasta que lo publiques.
--
-- ⚠ ANTES DE CORRERLO, PEGA EL ENLACE DE ZOOM en la variable «zoom», más
--   abajo. Este repositorio es PÚBLICO y el enlace lleva la contraseña
--   dentro, así que no se guarda aquí. Si no lo pegas, el SQL para solo y no
--   toca nada.
--
-- POR QUÉ EL 20 DE ENERO
--   Es el día en que el Sol entra en Acuario: 20/01/2027 a las 07:30 UTC,
--   que en México son las 01:30 de la madrugada de ese mismo día. Las fechas
--   salen del calendario de efemérides de Kosmo, que cita JPL Horizons de la
--   NASA, contrastado con otras fuentes. No las inventes a ojo: el cambio de
--   signo se mueve cada año y dos de los doce caen a minutos de la medianoche.
--
-- SE PUEDE CORRER DOS VECES
--   Si ya existe uno a esa hora exacta, lo corrige en vez de duplicarlo.
--   El estado no se toca: si ya lo publicaste, sigue publicado.
--
-- A NOMBRE DE QUIÉN QUEDA
--   De la cuenta de administración más antigua, y te dice cuál. Ese nombre no
--   se ve en ninguna pantalla: solo decide quién puede editarlo sin ser
--   admin. Escribe un correo abajo si prefieres otra cuenta.
--
-- DESPUÉS DE CORRERLO
--   1. Entra al panel, busca el encuentro del 20 de enero y súbele la foto.
--   2. Corre el paso 2 (circulo_hombres_02_resto.sql), que crea los otros
--      once con esa misma foto.
--
-- CÓMO DESHACERLO
--   delete from public.network_meetings
--   where titulo = 'Recordando en Tribu: Círculo de Hombres'
--     and estado = 'borrador';
-- ============================================================================


do $$
declare
  titulo_nuevo constant text := 'Recordando en Tribu: Círculo de Hombres';
  descr        constant text :=
    'Cada vez que el Sol cambia de signo, los hombres nos reunimos. Un espacio ' ||
    'para dejar la armadura en la puerta, hablar sin adornos y recordar, en tribu, ' ||
    'de qué estamos hechos.';
  -- El enlace de Zoom NO se guarda aquí: este repositorio es público y lleva
  -- la contraseña dentro, así que cualquiera podría entrar a la sesión.
  -- Pégalo en esta línea justo antes de correrlo, en el SQL Editor.
  zoom         constant text := 'PEGA AQUÍ EL ENLACE DE ZOOM';
  anfitrion_n  constant text := 'Víctor';

  -- El Sol entra en Acuario: 20/01/2027 07:30 UTC = 01:30 en México.
  cuando       constant timestamptz := '2027-01-20 11:00:00 America/Mexico_City';

  -- Opcional: déjalo vacío y resuelve la cuenta solo.
  correo       text := '';

  quien        uuid;
  usado        text;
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
    raise notice 'Queda convocado por %.', usado;
  else
    select u.id into quien from auth.users u
    where lower(u.email) = lower(btrim(correo));
    if quien is null then
      raise exception
        'No hay ninguna cuenta con el correo %. Corrígelo o déjalo vacío. No se tocó nada.',
        correo;
    end if;
  end if;

  -- ── 2. Ponerlo (o corregirlo si ya estaba) ────────────────────────────────
  update public.network_meetings
  set titulo       = titulo_nuevo,
      descripcion  = descr,
      lugar        = 'Zoom',
      modalidad    = 'online',
      enlace       = zoom,
      anfitrion    = anfitrion_n,
      city_id      = null,
      country_code = null
  where starts_at = cuando
    and titulo = titulo_nuevo;

  if found then
    raise notice 'Ya estaba: corregido el del 20/01/2027. Súbele la foto y corre el paso 2.';
  else
    insert into public.network_meetings
      (created_by, titulo, descripcion, lugar, starts_at, modalidad,
       enlace, anfitrion, portada, city_id, country_code, estado)
    values
      (quien, titulo_nuevo, descr, 'Zoom', cuando, 'online',
       zoom, anfitrion_n, null, null, null, 'borrador');
    raise notice 'Creado el del 20/01/2027 (Acuario), en borrador y sin foto. Súbesela desde el panel y corre el paso 2.';
  end if;
end $$;


-- ── Comprobación ────────────────────────────────────────────────────────────
select
  to_char(starts_at at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI') as "en México",
  titulo,
  anfitrion,
  estado,
  case when portada is null then 'sin foto — súbesela' else 'con foto' end as foto
from public.network_meetings
where titulo = 'Recordando en Tribu: Círculo de Hombres'
order by starts_at;
