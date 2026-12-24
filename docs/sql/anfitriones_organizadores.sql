-- ⚠ Los correos de este archivo se quitaron: el repositorio es PÚBLICO y una
--   dirección de alguien es suya, no nuestra. Ponlos en los dos huecos
--   marcados de abajo antes de correrlo.
--
-- ════════════════════════════════════════════════════════════════════════════
--  LOS ANFITRIONES DE LOS CÍRCULOS, CON MANDO SOBRE LO SUYO Y NADA MÁS
-- ════════════════════════════════════════════════════════════════════════════
--
-- Para Adriana (Círculo de Mujeres) y Víctor (Círculo de Hombres): que entren
-- a la plataforma sin pagar y puedan gestionar SUS encuentros. NO los hace
-- administradores y no toca el panel de administración.
--
-- ── ANTES DE CORRER ESTO ──────────────────────────────────────────────────
-- Las cuentas tienen que existir. Se crean en Supabase →
-- Authentication → Users → Invite user, con su correo. Eso les manda el
-- enlace de alta. Si no has invitado todavía, hazlo primero: el paso 0 de
-- aquí abajo se para y te dice a quién le falta.
--
-- ── LAS TRES COSAS QUE HACE, Y POR QUÉ SON TRES ───────────────────────────
-- Son permisos distintos y hace falta los tres. Con dos de ellos, no funciona.
--
--   1. LA PUERTA · `profiles.manual_access = true`
--      Entrar a /miembros sin pagar. Sin esto aterrizan en «Acceso
--      suspendido» por mucho rol que tengan.
--
--   2. EL PERMISO · el rol `organizador` de La Red
--      Convocar encuentros a su nombre y editar, publicar o cancelar LOS
--      SUYOS. Lo comprueba la base de datos en cada operación, no la
--      pantalla, así que no se puede saltar desde el navegador. El día que
--      se lo retires dejan de poder editar al instante, también lo que ya
--      habían creado: el permiso no se queda pegado al encuentro.
--
--   3. LA AUTORÍA · `network_meetings.created_by`
--      Los veinticuatro círculos los dio de alta el SQL a nombre de la
--      cuenta de administración. La regla de edición exige ser quien lo creó,
--      así que sin este paso tendrían el rol y aun así no podrían tocar sus
--      propios círculos. Esto se los traspasa: los doce de hombres a él, los
--      doce de mujeres a ella.
--
-- ── LO QUE SIGUE SIN DARLES ───────────────────────────────────────────────
-- El panel de administración entero: correos de miembros, pagos, Stripe,
-- comunicaciones, notificaciones, borrar gente. Nada de eso.
-- Tampoco el grupo de Telegram: esa puerta pregunta por la suscripción a la
-- base del EMBUDO, donde un invitado no tiene fila. Si además tienen que
-- entrar al Telegram, hay que ponerlos a mano allí.
--
-- ── CÓMO DESHACERLO ───────────────────────────────────────────────────────
-- Al final del archivo, comentado.
-- ════════════════════════════════════════════════════════════════════════════


do $$
declare
  -- ⬇⬇⬇ LOS DOS CORREOS, AQUÍ ⬇⬇⬇
  correo_ella  constant text := 'CORREO_DE_ADRIANA@EJEMPLO.COM';
  correo_el    constant text := 'CORREO_DE_VICTOR@EJEMPLO.COM';

  titulo_ellas constant text := 'Sesiones de Luna Llena: Círculo de Mujeres';
  titulo_ellos constant text := 'Recordando en Tribu: Círculo de Hombres';

  ella         uuid;
  el           uuid;
  quien_firma  uuid;
  n            int;
begin
  -- ── 0. ¿Existen las cuentas? ──────────────────────────────────────────────
  -- Dejar un hueco sin rellenar vale: se hace lo del otro. Lo que no vale es
  -- dejar los dos.
  if correo_ella like '%EJEMPLO.COM' and correo_el like '%EJEMPLO.COM' then
    raise exception
      'Faltan los dos correos. Ponlos arriba, en correo_ella y correo_el. No se tocó nada.';
  end if;

  if correo_ella not like '%EJEMPLO.COM' then
    select id into ella from auth.users where lower(email) = lower(btrim(correo_ella));
    if ella is null then
      raise notice 'AVISO: no existe ninguna cuenta con el correo %. Se salta todo lo suyo. Invítala en Authentication → Users → Invite user y vuelve a correr esto.', correo_ella;
    end if;
  else
    raise notice 'El hueco de Adriana está sin rellenar: se salta todo lo suyo.';
  end if;

  if correo_el not like '%EJEMPLO.COM' then
    select id into el from auth.users where lower(email) = lower(btrim(correo_el));
    if el is null then
      raise notice 'AVISO: no existe ninguna cuenta con el correo %. Se salta todo lo suyo. Invítalo en Authentication → Users → Invite user y vuelve a correr esto.', correo_el;
    end if;
  else
    raise notice 'El hueco de Víctor está sin rellenar: se salta todo lo suyo.';
  end if;

  -- Que falte uno no es un error: se hace lo de quien sí esté. Así se pueden
  -- dar de alta de uno en uno, sin esperar a tener las dos invitaciones. Volver
  -- a correr esto después, con los dos puestos, no duplica nada.
  if ella is null and el is null then
    raise exception
      'Ninguno de los dos correos tiene cuenta. Invítalos primero. No se tocó nada.';
  end if;

  -- Quién consta como que les dio el rol. La cuenta de administración más
  -- antigua: aquí no hay sesión, así que `auth.uid()` sería nulo.
  select u.id into quien_firma
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.is_admin
  order by u.created_at
  limit 1;

  -- ── 1. El perfil, si todavía no lo tienen ─────────────────────────────────
  -- Se crea solo al entrar por primera vez, y sin él los pasos siguientes
  -- actualizarían cero filas en silencio. `email` no admite nulo.
  insert into public.profiles (id, email)
  select u.id, u.email
  from auth.users u
  where u.id in (ella, el)
  on conflict (id) do nothing;

  -- ── 2. La puerta ──────────────────────────────────────────────────────────
  -- `access_role` se deja como está a propósito: la puerta ya pasa con
  -- `manual_access`, y marcarlos de 'tester' los mete en una categoría que no
  -- es la suya. `is_admin` NO se toca: no son administradores.
  update public.profiles set manual_access = true where id in (ella, el);
  get diagnostics n = row_count;
  raise notice 'Puerta abierta a % cuenta(s).', n;

  -- ── 3. El rol de Organizador ──────────────────────────────────────────────
  -- El índice único deja una sola asignación vigente por persona y rol, así
  -- que repetir esto no duplica nada.
  insert into public.network_role_assignments (user_id, role_code, granted_by, note)
  select v.uid, 'organizador', quien_firma, 'Anfitrión de los círculos'
  -- Los cast son necesarios: sin ellos Postgres no sabe de qué tipo es una
  -- lista de VALUES hecha de variables y se queja.
  from (values (ella::uuid), (el::uuid)) as v(uid)
  where v.uid is not null
    and not exists (
    select 1 from public.network_role_assignments a
    where a.user_id = v.uid and a.role_code = 'organizador' and a.revoked_at is null
  );
  get diagnostics n = row_count;
  raise notice 'Rol de Organizador concedido a % cuenta(s) (las que ya lo tenían no se tocan).', n;

  -- ── 4. La autoría de sus círculos ─────────────────────────────────────────
  -- El `if` no es decorativo: sin él, una cuenta que no existe metería un
  -- uuid nulo en `created_by` y los doce encuentros se quedarían sin autor,
  -- fuera del alcance de todo el mundo menos de la administración.
  if ella is not null then
    update public.network_meetings
    set created_by = ella
    where titulo = titulo_ellas
      and starts_at >= '2027-01-01' and starts_at < '2028-01-01';
    get diagnostics n = row_count;
    raise notice 'Círculo de Mujeres: % encuentros pasan a ser suyos.', n;
  end if;

  if el is not null then
    update public.network_meetings
    set created_by = el
    where titulo = titulo_ellos
      and starts_at >= '2027-01-01' and starts_at < '2028-01-01';
    get diagnostics n = row_count;
    raise notice 'Círculo de Hombres: % encuentros pasan a ser suyos.', n;
  end if;
end $$;


-- ── Comprobación 1 · quién entra sin pagar ──────────────────────────────────
-- Deben salir las administradoras y los dos anfitriones, y nadie más. Si
-- aparece alguien que no reconoces, tiene acceso gratis sin que nadie lo
-- decidiera.
select
  u.email,
  coalesce(p.is_admin, false)      as es_admin,
  coalesce(p.manual_access, false) as acceso_manual,
  p.access_role,
  exists (
    select 1 from public.network_role_assignments a
    where a.user_id = p.id and a.role_code = 'organizador' and a.revoked_at is null
  ) as es_organizador
from public.profiles p
join auth.users u on u.id = p.id
where coalesce(p.manual_access, false) or coalesce(p.is_admin, false)
order by p.is_admin desc, u.email;


-- ── Comprobación 2 · de quién es cada círculo ───────────────────────────────
-- Doce y doce, cada uno a nombre de quien lo acoge.
select
  m.titulo,
  u.email as a_nombre_de,
  count(*) as cuantos
from public.network_meetings m
join auth.users u on u.id = m.created_by
where m.titulo in ('Sesiones de Luna Llena: Círculo de Mujeres',
                   'Recordando en Tribu: Círculo de Hombres')
  and m.starts_at >= '2027-01-01' and m.starts_at < '2028-01-01'
group by m.titulo, u.email
order by m.titulo;


-- ════════════════════════════════════════════════════════════════════════════
--  EL DÍA QUE TOQUE DESHACERLO
-- ════════════════════════════════════════════════════════════════════════════
--
-- Retirar el rol (se puede también desde Admin → «Roles de La Red»). Los
-- encuentros siguen siendo suyos pero dejan de poder editarlos:
--
--   update public.network_role_assignments a set revoked_at = now()
--   from auth.users u
--   where u.id = a.user_id and a.role_code = 'organizador' and a.revoked_at is null
--     and lower(u.email) = lower('CORREO@EJEMPLO.COM');
--
-- Cerrarles la puerta:
--
--   update public.profiles p set manual_access = false
--   from auth.users u
--   where u.id = p.id and lower(u.email) = lower('CORREO@EJEMPLO.COM');
--
-- Devolver la autoría de un círculo a la administración: vuelve a correr el
-- paso 4 de arriba cambiando el uuid de destino.
