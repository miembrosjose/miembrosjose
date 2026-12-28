-- ============================================================================
--  UN ENCUENTRO PARA CADA GRABACIÓN QUE NO LO TENGA
-- ============================================================================
--
-- EL PROBLEMA
--   El calendario de La Red ata una grabación a un encuentro POR EL DÍA: si
--   ese día hay una tarjeta de encuentro, el vídeo aparece dentro de ella con
--   el sello «YA OCURRIÓ» y el botón de ver la grabación. Si no la hay, el
--   vídeo se enseña suelto, en una tarjeta pequeña de archivo.
--
--   Las sesiones de diciembre se subieron como grabación sin que existiera su
--   encuentro, así que salen sueltas. Este SQL les crea la tarjeta que les
--   falta, con el mismo aspecto que la del 27 de diciembre.
--
-- QUÉ HACE
--   Por cada grabación del rango de fechas que le digas cuyo DÍA no tenga
--   todavía ningún encuentro, crea uno PUBLICADO con el título, el texto y el
--   anfitrión de la propia grabación.
--
-- QUÉ NO HACE
--   No toca ninguna grabación. No toca ningún encuentro que ya exista. Si un
--   día ya tiene encuentro, lo deja en paz y sigue.
--
-- ⚠ MÍRALO ANTES DE CORRERLO
--   Esta consulta te enseña exactamente qué tarjetas se van a crear, sin
--   crear nada:
--
--     select to_char(g.fecha, 'DD/MM/YYYY') as dia, g.titulo, g.anfitrion,
--            g.estado,
--            exists (select 1 from public.network_meetings m
--                    where (m.starts_at at time zone 'America/Mexico_City')::date = g.fecha)
--              as ya_tiene_encuentro
--     from public.network_recordings g
--     order by g.fecha desc;
--
--   Las que salgan con `ya_tiene_encuentro` en false, y dentro del rango, son
--   las que se van a crear. Si el rango te deja fuera alguna que quieras,
--   ensáncha­lo abajo.
--
-- EL ENLACE
--   La base exige que un encuentro en línea tenga enlace
--   (network_meetings_modalidad_coherente). Estos ya ocurrieron, así que se
--   copia el del molde solo para cumplir la regla: la tarjeta NO lo enseña,
--   porque desde ahora el botón de entrar se esconde en cuanto ese día tiene
--   grabación.
--
-- SE PUEDE CORRER DOS VECES
--   La segunda vez no crea nada: esos días ya tienen encuentro.
--
-- CÓMO DESHACERLO
--   Mira primero cuáles creó (son los publicados de esos días sin nadie
--   apuntado) y bórralos a mano por id.
-- ============================================================================


do $$
declare
  -- El encuentro del que se copian la hora, la modalidad y la ciudad.
  molde_id  bigint := 21;   -- «¿Qué vine a construir en esta vida?», 10:00 México

  -- Qué grabaciones mirar. Ensánchalo si quieres alcanzar más atrás.
  desde     constant date := '2026-11-01';
  hasta     constant date := '2026-12-31';

  zona      constant text := 'America/Mexico_City';

  molde     public.network_meetings%rowtype;
  hora      time;
  g         record;
  cuando    timestamptz;
  nuevos    int := 0;
begin
  if molde_id = 0 then
    raise exception 'Falta el molde. No se tocó nada.';
  end if;

  select * into molde from public.network_meetings where id = molde_id;
  if not found then
    raise exception 'No hay ningún encuentro con el número %. No se tocó nada.', molde_id;
  end if;

  if coalesce(molde.enlace, '') = '' then
    raise exception
      'El molde no tiene enlace y la base exige uno para un encuentro en línea. Elige otro molde. No se tocó nada.';
  end if;

  hora := (molde.starts_at at time zone zona)::time;

  for g in
    select r.*
    from public.network_recordings r
    where r.fecha between desde and hasta
      and not exists (
        select 1 from public.network_meetings m
        where (m.starts_at at time zone zona)::date = r.fecha
      )
    order by r.fecha
  loop
    cuando := (g.fecha + hora) at time zone zona;

    insert into public.network_meetings
      (created_by, titulo, descripcion, lugar, starts_at, ends_at, modalidad,
       enlace, anfitrion, portada, cupo, city_id, country_code, estado)
    values
      (coalesce(g.created_by, molde.created_by),
       g.titulo,
       g.descripcion,
       molde.lugar,
       cuando,
       null,
       molde.modalidad,
       molde.enlace,
       coalesce(nullif(btrim(coalesce(g.anfitrion, '')), ''), molde.anfitrion),
       null,
       null,
       molde.city_id,
       molde.country_code,
       'publicado');

    nuevos := nuevos + 1;
    raise notice 'Creado el del % — «%».', to_char(g.fecha, 'DD/MM/YYYY'), g.titulo;
  end loop;

  if nuevos = 0 then
    raise notice 'No había ninguna grabación suelta en ese rango. No se creó nada.';
  else
    raise notice 'Listo: % encuentros creados y publicados. Súbeles la imagen desde el panel.', nuevos;
  end if;
end $$;


-- ── Comprobación ────────────────────────────────────────────────────────────
-- Cada grabación con el encuentro que ahora le corresponde.
select to_char(g.fecha, 'DD/MM/YYYY') as dia,
       g.titulo                       as grabacion,
       g.anfitrion,
       m.id                           as encuentro,
       m.estado,
       (m.portada is not null)        as tiene_foto
from public.network_recordings g
left join public.network_meetings m
  on (m.starts_at at time zone 'America/Mexico_City')::date = g.fecha
order by g.fecha desc;
