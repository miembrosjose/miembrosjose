-- ============================================================================
--  CAMINO SOLAR 2027 · LAS DIEZ ETAPAS QUE FALTAN (Acuario → Escorpio)
-- ============================================================================
--
-- QUÉ HACE
--   Pone en el calendario los diez encuentros dominicales del Camino Solar,
--   del 24 de enero al 24 de octubre de 2027, cada uno con su título y su
--   descripción. Los deja en BORRADOR: no los ve nadie hasta que subas la
--   foto y los publiques.
--
-- DE DÓNDE SALE LA HORA
--   No está escrita aquí. Este SQL copia la hora del día, la modalidad, el
--   anfitrión, el cupo y la ciudad DE UN ENCUENTRO QUE YA EXISTE, el que le
--   digas en «molde_id». Así los diez nuevos salen idénticos a los que ya
--   están, sin que haya que escribir nada a mano dos veces.
--
--   El molde tiene que ser uno de los encuentros PRINCIPALES del Camino Solar
--   (el de Sagitario o el de Capricornio), no un Círculo de Mujeres ni uno de
--   Hombres: esos tienen otra hora y otro anfitrión.
--
-- ⚠ EL ENLACE DE ZOOM NO SE GUARDA AQUÍ
--   Este repositorio es PÚBLICO y el enlace lleva la contraseña dentro:
--   cualquiera podría entrar a la sesión. Pégalo en la variable «zoom», más
--   abajo, justo antes de correrlo en el SQL Editor. Si no lo pegas, el SQL
--   para solo y no toca nada.
--
--   Los diez comparten la misma sala fija. El enlace del molde NO se copia:
--   es la sala de aquel encuentro, no la de estos.
--
--   No puede quedar vacío: la base tiene un check
--   (network_meetings_modalidad_coherente, en encuentros_online.sql) que
--   rechaza un encuentro en línea sin enlace.
--
-- ⚠ ANTES DE CORRERLO
--   Comprueba que «molde_id», más abajo, apunta a un encuentro que exista. Si
--   lo dejas en 0, el SQL para solo y no toca nada. Para ver los números:
--
--     select id, titulo, estado,
--            to_char(starts_at at time zone 'America/Mexico_City',
--                    'DD/MM/YYYY HH24:MI') as mexico,
--            modalidad, anfitrion,
--            (enlace is not null and enlace <> '') as tiene_enlace,
--            (portada is not null) as tiene_foto
--     from public.network_meetings
--     order by starts_at;
--
-- SE PUEDE CORRER DOS VECES
--   Reconoce cada encuentro por su título. Si ya existe, le corrige la fecha
--   y el texto en vez de duplicarlo. NO le toca el estado ni la portada: si
--   ya lo publicaste y le subiste la foto, se queda publicado y con su foto.
--
-- DESPUÉS DE CORRERLO
--   1. Panel → cada encuentro → súbele su imagen.
--   2. Publícalos.
--
-- CÓMO DESHACERLO
--   Borra solo los que sigan en borrador y sin nadie apuntado:
--
--     delete from public.network_meetings m
--     where m.estado = 'borrador'
--       and m.starts_at between '2027-01-01' and '2027-11-01'
--       and m.titulo like '¿%'
--       and not exists (select 1 from public.network_meeting_participants a
--                       where a.meeting_id = m.id);
-- ============================================================================


do $$
declare
  -- ⚠ EL ÚNICO VALOR QUE TIENES QUE TOCAR.
  molde_id  bigint := 21;   -- «¿Qué vine a construir en esta vida?», 27/12/2026 10:00 México

  -- ⚠ PEGA AQUÍ EL ENLACE. La misma sala para los diez.
  zoom      text := 'PEGA AQUÍ EL ENLACE DE ZOOM';

  zona      constant text := 'America/Mexico_City';

  molde     public.network_meetings%rowtype;
  hora      time;
  duracion  interval;
  cuando    timestamptz;
  i         int;
  nuevos    int := 0;
  tocados   int := 0;

  fechas    constant date[] := array[
    '2027-01-24', '2027-02-21', '2027-03-21', '2027-04-25', '2027-05-23',
    '2027-06-27', '2027-07-25', '2027-08-29', '2027-09-26', '2027-10-24'
  ]::date[];

  titulos   constant text[] := array[
    '¿Qué hemos venido a crear juntos?',
    '¿Qué necesito trascender para despertar una nueva realidad?',
    '¿Quién elijo ser a partir de ahora?',
    '¿Cómo llevo esta nueva versión de mí a la materia?',
    '¿Qué mensaje he venido a transmitir?',
    '¿Qué memorias necesito integrar para recordar quién soy?',
    '¿Qué luz he venido a irradiar al mundo?',
    '¿Cómo pongo mi luz al servicio de la vida?',
    '¿Cómo encuentro el equilibrio entre mi ser y el mundo?',
    '¿Qué debe morir en mí para continuar evolucionando?'
  ];

  textos    constant text[] := array[

-- ♒ ACUARIO · COCREAR ────────────────────────────────────────────────────────
$t$En los encuentros anteriores descubrimos lo que hemos venido a aprender y aquello que deseamos construir en este mundo. Ahora es momento de ampliar nuestra mirada y comprender cómo nuestra creación individual puede formar parte de algo mucho mayor.

Bajo la energía de Acuario, exploraremos el significado de la conciencia en red, los vínculos que nos reúnen y la posibilidad de que nuestros caminos individuales converjan en un propósito colectivo.

Reflexionaremos sobre nuestra conexión con la familia humana y estelar, y sobre el papel que podemos desempeñar en el nacimiento de una nueva humanidad. ¿Qué posibilidades se despiertan cuando ponemos nuestros dones en común?

Compartiremos una charla, un ejercicio de reconocimiento de nuestras capacidades y una meditación guiada de conexión con la red de conciencia planetaria.

Trae un cuaderno, algo para escribir y el corazón dispuesto a encontrarse con otros.

✨ Una estrella puede iluminar su propio espacio. Juntas, las estrellas dibujan el cielo. ✨$t$,

-- ♓ PISCIS · TRASCENDER ─────────────────────────────────────────────────────
$t$Después de reconocer el poder de crear juntos, llega el momento de preguntarnos desde qué nivel de conciencia estamos creando nuestra realidad.

Piscis nos invita a navegar más allá de las fronteras conocidas, hacia ese universo interior donde se encuentran nuestras creencias, memorias, sueños y posibilidades aún por descubrir.

Exploraremos aquello que nos mantiene vinculados a antiguas formas de pensar, sentir y percibir la existencia. Nos abriremos a comprender la multidimensionalidad del ser, la entrega y la confianza como caminos hacia una conciencia más amplia.

Compartiremos una charla, un ejercicio de identificación de nuestros límites interiores y una meditación guiada para abrirnos a nuevas posibilidades de existencia.

Trae un cuaderno, algo para escribir y la disposición de entrar en lo desconocido.

✨ Allí donde termina el mundo que conoces, comienza el universo que puedes llegar a ser. ✨$t$,

-- ♈ ARIES · RENACER ─────────────────────────────────────────────────────────
$t$En nuestro encuentro anterior exploramos aquello que necesitamos trascender. Hoy, frente a las posibilidades que se abren ante nosotros, surge una nueva pregunta: ¿quién elegimos ser?

Con la llegada de Aries y el equinoccio de marzo, nos encontramos simbólicamente frente a un nuevo nacimiento. Es el momento de despertar el fuego interior, recuperar nuestra capacidad de decisión y asumir conscientemente la dirección de nuestra existencia.

Reflexionaremos sobre las identidades que hemos construido a lo largo de nuestra vida y sobre la libertad de comenzar a expresarnos desde una versión más auténtica de nosotros mismos.

Compartiremos una charla, un ejercicio de escritura para definir esa nueva identidad y una meditación guiada de renacimiento y activación del fuego interior.

Trae un cuaderno, algo para escribir y la voluntad de comenzar.

✨ Todo renacimiento comienza en el instante en que te atreves a elegir quién deseas ser. ✨$t$,

-- ♉ TAURO · ENCARNAR ────────────────────────────────────────────────────────
$t$En Aries despertamos una nueva versión de nosotros mismos. Ahora llega el momento de darle cuerpo, raíces y presencia en nuestra vida cotidiana.

Tauro nos invita a reconocer la Tierra y nuestro cuerpo como espacios sagrados donde la conciencia adquiere forma. Cada decisión, cada hábito y cada acción se convierte en una oportunidad para expresar aquello que hemos descubierto en nuestro interior.

Exploraremos nuestra relación con la materia, la abundancia, la seguridad y el merecimiento. Comprenderemos cómo nuestras aspiraciones espirituales pueden encontrar expresión en las cosas más sencillas de nuestra vida.

Compartiremos una charla, un ejercicio de materialización consciente y una meditación guiada de conexión con el cuerpo y la Tierra.

Trae un cuaderno, algo para escribir y la intención de habitar plenamente tu existencia.

✨ Tus raíces en la Tierra permiten que tu luz alcance las estrellas. ✨$t$,

-- ♊ GÉMINIS · COMUNICAR ─────────────────────────────────────────────────────
$t$Después de comenzar a encarnar una nueva versión de nosotros mismos, podemos reconocer que nuestra propia existencia comunica algo al mundo.

Géminis nos invita a explorar el poder de la palabra, el pensamiento, la escucha y el intercambio de información. Cada experiencia integrada en nuestro interior puede convertirse en un mensaje capaz de acompañar el despertar de otros.

Reflexionaremos sobre aquello que expresamos conscientemente y sobre los mensajes que transmitimos mediante nuestros actos, nuestras decisiones y nuestra presencia. Exploraremos también el contacto como una posibilidad de comunicación que comienza en nuestra capacidad de escuchar y comprender.

Compartiremos una charla, un ejercicio de escritura para reconocer nuestro mensaje esencial y una meditación guiada de conexión con la voz interior.

Trae un cuaderno, algo para escribir y la disposición de escuchar desde el corazón.

✨ Tu vida es un mensaje que el universo expresa a través de ti. ✨$t$,

-- ♋ CÁNCER · RECORDAR ───────────────────────────────────────────────────────
$t$En nuestro encuentro anterior reconocimos que nuestra vida contiene un mensaje. Ahora nos adentraremos en las memorias que han dado origen a ese mensaje y a la persona que somos hoy.

Cáncer nos conduce hacia las aguas profundas de nuestra existencia: la infancia, la familia, las raíces, las emociones y las historias que hemos heredado.

Exploraremos el significado de pertenecer, nuestra necesidad de hogar y la relación que podemos establecer entre nuestras raíces humanas y nuestra búsqueda de un origen estelar. Miraremos con amor aquellas experiencias que nos han formado, reconociendo los dones y aprendizajes que habitan en nuestra historia.

Compartiremos una charla, un ejercicio de reconocimiento de nuestra memoria emocional y una meditación guiada de encuentro con nuestros orígenes.

Trae un cuaderno, algo para escribir y la ternura necesaria para abrazar tu propia historia.

✨ Recordar quién eres comienza al abrazar todo aquello que te ha permitido llegar hasta aquí. ✨$t$,

-- ♌ LEO · IRRADIAR ──────────────────────────────────────────────────────────
$t$Al reencontrarnos con nuestras raíces y abrazar las memorias que nos constituyen, recuperamos una parte esencial de nuestra fuerza interior.

Leo nos invita a regresar al corazón, al centro desde el cual podemos reconocer nuestra autenticidad, despertar nuestro potencial creador y permitir que nuestra esencia se exprese con plenitud.

Reflexionaremos sobre nuestra relación con el poder personal, el reconocimiento, la confianza y el valor de mostrarnos tal como somos. Comprenderemos que irradiar nuestra luz también implica reconciliarnos con aquellas partes de nosotros que durante mucho tiempo permanecieron ocultas.

Compartiremos una charla, un ejercicio de reconocimiento de nuestro potencial y una meditación guiada de activación del Sol interior.

Trae un cuaderno, algo para escribir y la valentía de reconocer tu propia grandeza.

✨ Cuando reconoces el Sol que habita en ti, tu presencia se convierte en luz para otros. ✨$t$,

-- ♍ VIRGO · SERVIR ──────────────────────────────────────────────────────────
$t$En Leo reconocimos la luz que habita en nosotros. Ahora nos preguntaremos qué podemos hacer con ella y cómo puede convertirse en una contribución consciente a la existencia.

Virgo nos invita a ordenar nuestro mundo interior, reconocer nuestros dones y transformar nuestras capacidades en acciones concretas de servicio.

Exploraremos la diferencia entre servir desde la necesidad de sentirnos indispensables y servir desde un corazón consciente de su valor. Reflexionaremos sobre el cuidado de nuestra energía, la responsabilidad y las pequeñas acciones que pueden contribuir a la evolución colectiva.

Compartiremos una charla, un ejercicio para identificar nuestras herramientas de servicio y una meditación guiada de conexión con nuestro papel dentro de la vida.

Trae un cuaderno, algo para escribir y la intención de convertir tu conciencia en acción.

✨ La luz encuentra una nueva dimensión cuando se convierte en alimento para la vida. ✨$t$,

-- ♎ LIBRA · ARMONIZAR ───────────────────────────────────────────────────────
$t$Después de reconocer nuestra capacidad de servir a la vida, llega el momento de observar cómo nos relacionamos con aquello que deseamos acompañar y transformar.

Libra nos invita a comprender el equilibrio entre dar y recibir, entre nuestra individualidad y el colectivo, entre la luz y la sombra, entre lo que sentimos y aquello que expresamos.

Exploraremos nuestras relaciones como espejos de conciencia y reconoceremos cómo los encuentros con otros seres pueden revelar aspectos de nosotros mismos que esperan ser integrados.

Reflexionaremos también sobre la coherencia entre nuestra misión, nuestro propósito y nuestra manera de vivir.

Compartiremos una charla, un ejercicio de reconocimiento de nuestras polaridades y una meditación guiada de armonización interior.

Trae un cuaderno, algo para escribir y la apertura para reconocer la unidad presente en las diferencias.

✨ La armonía nace cuando las diferencias encuentran un espacio donde coexistir. ✨$t$,

-- ♏ ESCORPIO · TRANSFORMAR ──────────────────────────────────────────────────
$t$A lo largo de este Camino Solar hemos aprendido, construido, cocreado, trascendido, renacido, encarnado, comunicado, recordado, irradiado, servido y armonizado.

Ahora llegamos a las profundidades de Escorpio, donde toda experiencia vivida puede convertirse en una oportunidad de transformación.

Descenderemos simbólicamente hacia nuestras sombras, nuestros apegos, nuestros temores y aquellas identidades que han cumplido su función. Reconoceremos la muerte simbólica como parte del movimiento natural de la existencia y como un espacio fértil para la renovación de la conciencia.

Será un encuentro de integración y cierre, en el que honraremos el camino recorrido y agradeceremos a todas las versiones de nosotros mismos que hicieron posible llegar hasta aquí.

Compartiremos una charla, un ejercicio de liberación consciente y una meditación guiada de transmutación y cierre del ciclo solar.

Trae un cuaderno, algo para escribir y la confianza de entregarte a tu propia transformación.

✨ Cada final guarda en su interior la semilla de una nueva eternidad. ✨$t$

  ];

begin
  -- ── 0. ¿Está el Zoom? ─────────────────────────────────────────────────────
  if zoom = 'PEGA AQUÍ EL ENLACE DE ZOOM' or zoom !~ '^https?://' then
    raise exception
      'Falta el enlace de Zoom. Pégalo arriba, en la variable «zoom». No se tocó nada.';
  end if;

  -- ── 0 bis. ¿Está el molde? ────────────────────────────────────────────────
  if molde_id = 0 then
    raise exception
      'Falta el molde. Pon arriba, en «molde_id», el número de un encuentro principal que ya exista. No se tocó nada.';
  end if;

  select * into molde from public.network_meetings where id = molde_id;
  if not found then
    raise exception
      'No hay ningún encuentro con el número %. Míralo con la consulta de la cabecera. No se tocó nada.', molde_id;
  end if;

  hora     := (molde.starts_at at time zone zona)::time;
  duracion := molde.ends_at - molde.starts_at;   -- null si el molde no lo tiene

  raise notice 'Molde: «%», a las % de México. Esa hora llevan los diez.', molde.titulo, hora;

  -- ── 1. Los diez ───────────────────────────────────────────────────────────
  for i in 1 .. array_length(fechas, 1) loop
    cuando := (fechas[i] + hora) at time zone zona;

    -- Si ya existe por título: se le corrige la fecha y el texto. El estado y
    -- la portada NO se tocan a propósito.
    update public.network_meetings
    set descripcion  = textos[i],
        starts_at    = cuando,
        ends_at      = case when duracion is null then null else cuando + duracion end,
        lugar        = molde.lugar,
        modalidad    = molde.modalidad,
        enlace       = zoom,
        anfitrion    = molde.anfitrion,
        cupo         = molde.cupo,
        city_id      = molde.city_id,
        country_code = molde.country_code
    where titulo = titulos[i];

    if found then
      tocados := tocados + 1;
    else
      insert into public.network_meetings
        (created_by, titulo, descripcion, lugar, starts_at, ends_at, modalidad,
         enlace, anfitrion, portada, cupo, city_id, country_code, estado)
      values
        (molde.created_by, titulos[i], textos[i], molde.lugar, cuando,
         case when duracion is null then null else cuando + duracion end,
         molde.modalidad, zoom, molde.anfitrion, null, molde.cupo,
         molde.city_id, molde.country_code, 'borrador');
      nuevos := nuevos + 1;
    end if;
  end loop;

  raise notice 'Listo: % creados en borrador, % que ya estaban y se corrigieron.', nuevos, tocados;
  raise notice 'Ahora súbeles la imagen desde el panel y publícalos.';
end $$;


-- ── Comprobación ────────────────────────────────────────────────────────────
-- Los diez, en orden, con su día de la semana. Todos tienen que caer en domingo.
select to_char(starts_at at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI') as mexico,
       to_char(starts_at at time zone 'America/Mexico_City', 'Day')                as dia,
       titulo,
       estado,
       (portada is not null)                        as tiene_foto,
       (enlace is not null and enlace <> '')        as tiene_enlace
from public.network_meetings
where starts_at >= '2027-01-01' and starts_at < '2027-11-01'
  and titulo like '¿%'
order by starts_at;
