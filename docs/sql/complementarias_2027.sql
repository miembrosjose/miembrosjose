-- ============================================================================
--  REUNIONES COMPLEMENTARIAS 2027 · LAS ONCE
-- ============================================================================
--
-- QUÉ HACE
--   Pone en el calendario las once reuniones complementarias de 2027, del 10
--   de enero al 17 de octubre, cada una con su título y su descripción. Las
--   deja en BORRADOR: no las ve nadie hasta que subas la foto y las publiques.
--
--   Son hermanas del Camino Solar, no el Camino Solar: profundizan en el mismo
--   arquetipo zodiacal desde otro ángulo. Misma hora (10:00 de México), mismo
--   anfitrión y misma sala.
--
-- ⚠ DOS DE ESTAS ONCE CHOCAN CON EL CAMINO SOLAR
--   El 27 de junio y el 25 de julio ya hay un encuentro principal a esa misma
--   hora. Este SQL NO borra ni cambia ninguno: crea el nuevo al lado y te
--   avisa por pantalla de cuáles son. Decide tú qué hacer con ellos; los dos
--   grupos siguen en borrador, así que no lo ha visto nadie todavía.
--
-- DE DÓNDE SALE LA HORA
--   No está escrita aquí. Se copia del encuentro que le digas en «molde_id»,
--   igual que en camino_solar_2027.sql: hora del día, modalidad, anfitrión,
--   cupo y ciudad. Así las once salen idénticas a lo que ya está.
--
-- ⚠ EL ENLACE DE ZOOM NO SE GUARDA AQUÍ
--   Este repositorio es PÚBLICO y el enlace lleva la contraseña dentro:
--   cualquiera podría entrar a la sesión. Pégalo en la variable «zoom», más
--   abajo, justo antes de correrlo. Si no lo pegas, el SQL para y no toca
--   nada. Es el mismo enlace fijo que llevan las diez del Camino Solar.
--
--   No puede quedar vacío: la base tiene un check
--   (network_meetings_modalidad_coherente, en encuentros_online.sql) que
--   rechaza un encuentro en línea sin enlace.
--
-- SE PUEDE CORRER DOS VECES
--   Reconoce cada reunión por su título. Si ya existe, le corrige la fecha y
--   el texto en vez de duplicarla. NO le toca el estado ni la portada: si ya
--   la publicaste y le subiste la foto, se queda publicada y con su foto.
--
-- DESPUÉS DE CORRERLO
--   1. Panel → cada reunión → súbele su imagen.
--   2. Publícalas.
--
-- CÓMO DESHACERLO
--   Borra solo las que sigan en borrador y sin nadie apuntado:
--
--     delete from public.network_meetings m
--     where m.estado = 'borrador'
--       and m.titulo in ('El exilio de las estrellas', ...)
--       and not exists (select 1 from public.network_meeting_participants a
--                       where a.meeting_id = m.id);
-- ============================================================================


do $$
declare
  molde_id  bigint := 21;   -- «¿Qué vine a construir en esta vida?», 10:00 México

  -- ⚠ PEGA AQUÍ EL ENLACE. El mismo que el del Camino Solar.
  zoom      text := 'PEGA AQUÍ EL ENLACE DE ZOOM';

  zona      constant text := 'America/Mexico_City';

  molde     public.network_meetings%rowtype;
  hora      time;
  duracion  interval;
  cuando    timestamptz;
  i         int;
  nuevos    int := 0;
  tocados   int := 0;
  choque    record;

  fechas    constant date[] := array[
    '2027-01-10', '2027-02-07', '2027-03-07', '2027-04-04', '2027-05-02',
    '2027-05-30', '2027-06-27', '2027-07-25', '2027-08-22', '2027-09-19',
    '2027-10-17'
  ]::date[];

  titulos   constant text[] := array[
    'El exilio de las estrellas',
    'La ingeniería de la libertad',
    'La arquitectura de la realidad',
    'La prisión de la identidad',
    'La tecnología de la encarnación',
    'Segunda canalización extraterrestre',
    'El alma: la memoria emocional del universo',
    'El poder que entregamos a otros',
    'La trampa del salvador',
    'La paradoja del libre albedrío',
    'Tercera canalización extraterrestre'
  ];

  textos    constant text[] := array[

-- ♑ CAPRICORNIO · 10 de enero ───────────────────────────────────────────────
$t$¿Y si la Tierra fuera el hogar que viniste a construir?

Muchos seres humanos experimentan una profunda nostalgia por un lugar que apenas pueden describir. Una sensación de extrañeza frente al mundo, una búsqueda constante de pertenencia y un anhelo de regresar a aquello que sienten como su verdadero hogar.

Bajo la energía de Capricornio, exploraremos el significado profundo de la encarnación, la nostalgia estelar, la herida del abandono y nuestra relación emocional con el planeta Tierra.

Nos adentraremos en la posibilidad de comprender nuestra existencia terrestre desde una perspectiva más amplia, reconciliando nuestra búsqueda de un origen cósmico con la experiencia humana que estamos viviendo.

✨ Tal vez las estrellas sean también una memoria de aquello que hemos venido a construir en la Tierra. ✨$t$,

-- ♒ ACUARIO · 7 de febrero ──────────────────────────────────────────────────
$t$¿Cuánto de lo que piensas realmente te pertenece?

Desde nuestro nacimiento comenzamos a incorporar sistemas de información que determinan nuestra manera de percibir, sentir y relacionarnos con la existencia. La familia, la cultura, la biología, las experiencias emocionales y las creencias espirituales participan en la construcción de nuestra realidad.

Bajo la energía de Acuario, exploraremos la arquitectura de estos condicionamientos y los diferentes niveles de libertad del ser: biológico, emocional, mental y espiritual.

Reflexionaremos sobre cómo podría evolucionar una civilización hacia una conciencia colectiva preservando la soberanía de cada individuo, y qué significaría construir una auténtica red de seres libres y conscientes.

✨ La verdadera libertad comienza cuando reconoces desde dónde estás eligiendo. ✨$t$,

-- ♓ PISCIS · 7 de marzo ─────────────────────────────────────────────────────
$t$¿Y si aquello que llamas realidad fuera solamente una forma de percibir la existencia?

Nuestros sentidos, experiencias y sistemas de creencias participan en la construcción del universo que habitamos. Cada ser contempla la existencia desde una perspectiva particular y organiza su realidad a partir de la información que puede integrar.

Bajo la energía de Piscis, exploraremos el misterio del observador, los filtros de percepción, los estados de conciencia y las posibilidades de una existencia multidimensional.

Nos adentraremos en una comprensión más amplia de los sueños, la imaginación y la percepción interior, cuestionando los límites de aquello que consideramos posible.

✨ Cuando se expande tu percepción, también se expande el universo que puedes experimentar. ✨$t$,

-- ♈ ARIES · 4 de abril ──────────────────────────────────────────────────────
$t$¿Quién serías si dejaras de defender la persona que crees ser?

A lo largo de nuestra existencia hemos construido diferentes personalidades para adaptarnos, protegernos, pertenecer y encontrar nuestro lugar en el mundo. Muchas de estas identidades contienen respuestas a experiencias que marcaron profundamente nuestra vida.

Bajo la energía de Aries, exploraremos la construcción del ego, los mecanismos de protección emocional y las estructuras que sostienen nuestra percepción de quiénes somos.

Reconoceremos la diferencia entre las identidades que aprendimos a habitar y las posibilidades de conciencia que todavía podemos despertar.

Una oportunidad para recuperar nuestra capacidad creadora y elegir desde un lugar más auténtico la dirección de nuestra existencia.

✨ Tu historia explica muchas cosas de ti, pero tu conciencia contiene posibilidades que todavía esperan nacer. ✨$t$,

-- ♉ TAURO · 2 de mayo ───────────────────────────────────────────────────────
$t$¿Y si habitar un cuerpo físico fuera uno de los mayores privilegios de la existencia?

En nuestra búsqueda espiritual, muchas veces hemos dirigido la mirada hacia las estrellas, otras dimensiones y estados superiores de conciencia. Sin embargo, existe un universo extraordinario que experimentamos a cada instante: nuestro propio cuerpo.

Bajo la energía de Tauro, exploraremos la relación entre conciencia, materia, memoria corporal y percepción sensorial.

Reflexionaremos sobre las singularidades de la experiencia humana frente a otras posibles formas de existencia, y sobre nuestra capacidad de transformar pensamientos, emociones e intenciones en experiencias tangibles.

Comprenderemos la encarnación como una oportunidad para llevar lo invisible hacia lo visible.

✨ Tu cuerpo es el lugar donde el universo adquiere una forma única de experimentarse a sí mismo. ✨$t$,

-- ♊ GÉMINIS · 30 de mayo ────────────────────────────────────────────────────
$t$¿Cómo se comunicarían dos conciencias que perciben la existencia de maneras completamente diferentes?

Bajo la energía de Géminis, nos reuniremos nuevamente para vivir un encuentro especial de canalización extraterrestre, dando continuidad a nuestra primera experiencia compartida.

Exploraremos el misterio de la comunicación entre diferentes formas de conciencia, el significado de los símbolos, la resonancia y los posibles lenguajes que trascienden nuestras formas habituales de expresión.

Abriremos un espacio de conexión interior, escucha y recepción, en el que podremos compartir preguntas e inquietudes relacionadas con el contacto extraterrestre, nuestra evolución y el papel de la humanidad dentro de una realidad más amplia.

Viviremos esta experiencia desde la apertura, el respeto y el discernimiento personal.

✨ Existen preguntas cuyo verdadero significado comienza a revelarse cuando aprendemos a escuchar de otra manera. ✨$t$,

-- ♋ CÁNCER · 27 de junio ────────────────────────────────────────────────────
$t$¿Por qué una civilización avanzada podría querer aprender de nuestras emociones?

La humanidad posee una extraordinaria capacidad para experimentar el amor, la nostalgia, la pérdida, la ternura, la alegría y la empatía. Cada emoción participa en la manera en que recordamos, interpretamos y damos significado a nuestra existencia.

Bajo la energía de Cáncer, exploraremos la naturaleza de la memoria emocional, la relación entre las experiencias humanas y la evolución del alma, y el lugar que podrían ocupar las emociones dentro de una comprensión cósmica de la conciencia.

Reflexionaremos sobre la posibilidad de que el desarrollo tecnológico y la madurez emocional representen caminos evolutivos diferentes.

Quizás, al contemplar nuestra humanidad desde otra perspectiva, podamos reconocer que también tenemos algo extraordinario que compartir con el universo.

✨ Sentir es una de las formas más profundas en las que la existencia se convierte en experiencia. ✨$t$,

-- ♌ LEO · 25 de julio ───────────────────────────────────────────────────────
$t$¿Por qué seguimos buscando fuera de nosotros una autoridad espiritual?

A lo largo de la historia, la humanidad ha depositado su poder en diferentes figuras, instituciones, maestros y sistemas de creencias. Incluso dentro del camino espiritual podemos experimentar la necesidad de que alguien más confirme nuestras decisiones o nos revele quiénes somos.

Bajo la energía de Leo, exploraremos la idealización de maestros y guías, la búsqueda de reconocimiento y nuestra relación con el poder personal.

Llevaremos esta reflexión también al ámbito del contacto extraterrestre, reconociendo la importancia de preservar nuestra autonomía y autenticidad ante el encuentro con otras perspectivas de conciencia.

Será una oportunidad para regresar al corazón y recuperar la confianza en nuestra propia capacidad de discernir, elegir y crear.

✨ La sabiduría de otros puede iluminar tu camino. La decisión de recorrerlo siempre nace en ti. ✨$t$,

-- ♍ VIRGO · 22 de agosto ────────────────────────────────────────────────────
$t$¿Cuándo nuestra necesidad de ayudar nace de una herida personal?

El deseo de transformar el mundo, acompañar a otros y contribuir al despertar de la humanidad puede convertirse en uno de los mayores motores de nuestra existencia. Sin embargo, también merece una profunda observación interior.

Bajo la energía de Virgo, exploraremos la diferencia entre servir desde la conciencia y hacerlo desde la culpa, el sacrificio, la necesidad de reconocimiento o el deseo de sentirnos indispensables.

Reflexionaremos sobre las ideas de misión espiritual y servicio planetario, reconociendo cómo podemos acompañar la evolución de otros seres respetando su autonomía y sus propios tiempos.

Una oportunidad para reconciliarnos con nuestra vocación de servicio desde un lugar más libre, consciente y amoroso.

✨ Acompañar la evolución de otro ser también significa confiar en su capacidad de recorrer su propio camino. ✨$t$,

-- ♎ LIBRA · 19 de septiembre ────────────────────────────────────────────────
$t$¿Hasta dónde podemos intervenir en la evolución de otra conciencia?

Una de las grandes preguntas que surgen al contemplar la posibilidad de contacto entre civilizaciones es el significado de la intervención. ¿Qué responsabilidad implica compartir conocimiento con una humanidad que atraviesa su propio proceso evolutivo? ¿Dónde se encuentra el equilibrio entre acompañar y dirigir?

Bajo la energía de Libra, exploraremos el libre albedrío, la ética del contacto, los acuerdos, las polaridades y los límites de nuestra participación en la experiencia de otros seres.

Trasladaremos estas preguntas a nuestras relaciones personales, reconociendo cómo se expresan también en nuestra familia, nuestros vínculos emocionales y nuestro camino espiritual.

✨ Amar la existencia también significa reconocer su libertad para expresarse de maneras diferentes a las nuestras. ✨$t$,

-- ♏ ESCORPIO · 17 de octubre ────────────────────────────────────────────────
$t$¿Qué sucede cuando una forma de existencia completa su ciclo evolutivo?

Bajo la energía de Escorpio, nos encontraremos para vivir nuestra tercera experiencia de canalización extraterrestre, dedicada al misterio de la transformación de la conciencia y los ciclos evolutivos de la humanidad.

Abriremos un espacio de exploración y escucha en torno a la transformación de las civilizaciones, los cambios de paradigma, la evolución planetaria y nuestra preparación interior frente a nuevas posibilidades de existencia.

Será también una oportunidad para integrar las enseñanzas que hemos recorrido a lo largo de estos encuentros, compartir nuestras preguntas y contemplar desde una perspectiva más amplia el momento evolutivo que experimentamos como humanidad.

Viviremos este encuentro desde el corazón, la apertura y el discernimiento.

✨ Toda transformación contiene el potencial de una nueva manera de existir. ✨$t$

  ];

begin
  -- ── 0. ¿Está el Zoom? ─────────────────────────────────────────────────────
  if zoom = 'PEGA AQUÍ EL ENLACE DE ZOOM' or zoom !~ '^https?://' then
    raise exception
      'Falta el enlace de Zoom. Pégalo arriba, en la variable «zoom». No se tocó nada.';
  end if;

  -- ── 0 bis. ¿Está el molde? ────────────────────────────────────────────────
  select * into molde from public.network_meetings where id = molde_id;
  if not found then
    raise exception
      'No hay ningún encuentro con el número %. No se tocó nada.', molde_id;
  end if;

  hora     := (molde.starts_at at time zone zona)::time;
  duracion := molde.ends_at - molde.starts_at;

  raise notice 'Molde: «%», a las % de México. Esa hora llevan las once.', molde.titulo, hora;

  -- ── 1. Las once ───────────────────────────────────────────────────────────
  for i in 1 .. array_length(fechas, 1) loop
    cuando := (fechas[i] + hora) at time zone zona;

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

  raise notice 'Listo: % creadas en borrador, % que ya estaban y se corrigieron.', nuevos, tocados;

  -- ── 2. ¿Alguna comparte instante con otra? ────────────────────────────────
  -- No se borra ni se cambia nada: solo se dice. Dos encuentros a la misma
  -- hora exacta mandan a la gente a la misma sala a dos sesiones distintas.
  for choque in
    select to_char(a.starts_at at time zone zona, 'DD/MM/YYYY HH24:MI') as cuando,
           a.titulo as uno, b.titulo as otro
    from public.network_meetings a
    join public.network_meetings b
      on b.starts_at = a.starts_at and b.id > a.id
    where a.starts_at >= '2027-01-01' and a.starts_at < '2028-01-01'
    order by a.starts_at
  loop
    raise warning 'CHOQUE el % — «%» y «%».', choque.cuando, choque.uno, choque.otro;
  end loop;
end $$;


-- ── Comprobación ────────────────────────────────────────────────────────────
-- Las once, en orden, con su día de la semana. Todas tienen que caer en domingo.
select to_char(starts_at at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI') as mexico,
       to_char(starts_at at time zone 'America/Mexico_City', 'Day')                as dia,
       titulo,
       estado,
       (portada is not null)                        as tiene_foto,
       (enlace is not null and enlace <> '')        as tiene_enlace
from public.network_meetings
where titulo in (
  'El exilio de las estrellas',
  'La ingeniería de la libertad',
  'La arquitectura de la realidad',
  'La prisión de la identidad',
  'La tecnología de la encarnación',
  'Segunda canalización extraterrestre',
  'El alma: la memoria emocional del universo',
  'El poder que entregamos a otros',
  'La trampa del salvador',
  'La paradoja del libre albedrío',
  'Tercera canalización extraterrestre'
)
order by starts_at;
