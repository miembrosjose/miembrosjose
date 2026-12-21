// GET  /api/red/encuentros  → encuentros próximos
// POST /api/red/encuentros  → convocar uno nuevo (exige rol de Organizador)
//
// Filtros del GET:
//   ?pais=EC        solo ese país
//   ?ciudad=12      solo esa ciudad
//   ?mios=1         los que yo convoqué, borradores incluidos
//   ?pasados=1      los que ya ocurrieron, del más reciente hacia atrás
//
// Se usa SIEMPRE el cliente de sesión, nunca service_role: así la RLS es la
// última palabra. Si alguien pierde el rol de Organizador, la base se lo
// impide aunque esta ruta se equivocara.

import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServer } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/admin"
import { nombrePais } from "@/lib/red/paises"
import { hasNetworkRole } from "@/lib/red/roles"
import { limpiarBanner, BannerInvalido } from "@/lib/red/banner-encuentro"

// Campos del encuentro, en escalones del más completo al más viejo. Cada
// migración que falte por correr quita uno:
//
//   · `anfitrion`          → encuentros_anfitrion.sql
//   · `portada`            → encuentros_portada.sql
//   · `modalidad`,`enlace` → encuentros_online.sql
//
// Se prueban del más completo al más viejo y se baja un escalón SOLO si la
// base se queja justo de una de esas columnas. Así un SQL recién desplegado y
// todavía sin correr no tumba la pestaña entera, y las migraciones que sí
// están hechas no se pierden por el camino.
const BASE = "id, created_by, city_id, country_code, lugar, titulo, descripcion, starts_at, ends_at, cupo, estado, network_cities(id, name, admin1, lat, lon)"

// En el orden en que se añadieron. Se quita el último cada vez, así que el
// último de esta lista es el primero en caer.
const EXTRAS = [", modalidad, enlace", ", portada", ", anfitrion"]
const ESCALONES = EXTRAS.map((_, i) => BASE + EXTRAS.slice(0, EXTRAS.length - i).join("")).concat(BASE)

/** Las columnas que pueden no existir todavía. */
const COLUMNA_QUE_FALTA = /anfitrion|portada|modalidad|enlace/i

export const dynamic = "force-dynamic"

const MAX_POR_PAGINA = 50

type CityRef = { id: number; name: string; admin1: string | null; lat: number; lon: number }

type FilaEncuentro = {
  id: number
  created_by: string
  city_id: number
  country_code: string
  lugar: string
  titulo: string
  descripcion: string
  starts_at: string
  ends_at: string | null
  cupo: number | null
  estado: string
  network_cities: CityRef | null
  /** Ausentes mientras la migración encuentros_online.sql no se haya corrido. */
  modalidad?: string | null
  enlace?: string | null
  /** Ausente mientras no se haya corrido encuentros_portada.sql. */
  portada?: string | null
  /** Ausente mientras no se haya corrido encuentros_anfitrion.sql. */
  anfitrion?: string | null
}

/** Primer instante del mes siguiente a una fecha, en UTC. Para los topes. */
function leerInstante(v: string | null): string | null {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export async function GET(req: NextRequest) {
  const supabase = await getSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })

  const sp = req.nextUrl.searchParams
  const pais = (sp.get("pais") || "").trim().toUpperCase()
  const ciudad = sp.get("ciudad") ? Number(sp.get("ciudad")) : null
  const mios = sp.get("mios") === "1"
  const pasados = sp.get("pasados") === "1"

  // ── La ventana de tiempo ─────────────────────────────────────────────────
  // El calendario pide un MES concreto, y manda sus dos extremos ya calculados
  // en vez de mandar "2027-02". Es a propósito: el mes de febrero empieza y
  // acaba en instantes distintos según dónde esté quien mira, y el navegador
  // sabe su huso horario. El servidor adivinándolo se equivocaría en las
  // primeras y últimas horas de cada mes para media América.
  //
  // Sin ventana, se mantiene lo de antes —los próximos, o los pasados— para
  // que cualquier otra cosa que llame a esta ruta siga funcionando igual.
  const desde = leerInstante(sp.get("desde"))
  const hasta = leerInstante(sp.get("hasta"))
  const hayVentana = desde !== null || hasta !== null

  // Los mismos extremos pero como DÍAS sueltos (AAAA-MM-DD), que es como las
  // grabaciones guardan su fecha: `network_recordings.fecha` es un date, sin
  // hora. Vienen aparte y no se deducen de los instantes de arriba porque
  // convertir un instante a día obliga a elegir un huso, y elegirlo mal
  // desplaza un día entero la primera o la última grabación del mes.
  const diaDesde = (sp.get("dia_desde") || "").match(/^\d{4}-\d{2}-\d{2}$/)
    ? sp.get("dia_desde")!
    : null
  const diaHasta = (sp.get("dia_hasta") || "").match(/^\d{4}-\d{2}-\d{2}$/)
    ? sp.get("dia_hasta")!
    : null

  const ahora = new Date().toISOString()

  // Los filtros, una sola vez. Antes estaban escritos dos —una para el intento
  // y otra para el reintento— y había que mantenerlos iguales a mano.
  const consultar = (campos: string) => {
    let q = supabase.from("network_meetings").select(campos)
    if (mios) {
      q = q.eq("created_by", user.id)
    } else {
      // Lo publicado y lo cancelado, MÁS lo propio. Los borradores de uno
      // tienen que salir en su calendario: antes se guardaba un encuentro como
      // borrador y desaparecía de la pantalla, porque este filtro solo dejaba
      // pasar lo publicado. La RLS sigue siendo la que impide ver los ajenos.
      q = q.or(`estado.in.(publicado,cancelado),created_by.eq.${user.id}`)
    }
    if (pais && /^[A-Z]{2}$/.test(pais)) q = q.eq("country_code", pais)
    if (ciudad && Number.isInteger(ciudad)) q = q.eq("city_id", ciudad)

    if (hayVentana) {
      if (desde) q = q.gte("starts_at", desde)
      if (hasta) q = q.lt("starts_at", hasta)
      q = q.order("starts_at", { ascending: true })
    } else {
      q = pasados
        ? q.lt("starts_at", ahora).order("starts_at", { ascending: false })
        : q.gte("starts_at", ahora).order("starts_at", { ascending: true })
    }
    return q.limit(MAX_POR_PAGINA)
  }

  let data: FilaEncuentro[] | null = null
  let error: { message: string } | null = null
  for (const campos of ESCALONES) {
    const r = await consultar(campos)
    data = r.data as unknown as FilaEncuentro[] | null
    error = r.error as { message: string } | null
    if (!error) break
    // Cualquier otro error se devuelve tal cual. Reintentar con menos campos
    // ante un fallo que no sea «esa columna no existe» escondería el problema.
    if (!COLUMNA_QUE_FALTA.test(error.message)) break
  }

  if (error) {
    console.error("[/api/red/encuentros] GET", error.message)
    return NextResponse.json({ error: "Database error" }, { status: 500 })
  }

  const filas = (data || []) as unknown as FilaEncuentro[]

  // ── Los vecinos de la ventana ────────────────────────────────────────────
  // Un mes vacío no puede ser un callejón sin salida. Se mira qué es lo más
  // cercano por delante y por detrás, y el calendario ofrece saltar allí en
  // vez de dejar a la gente pulsando la flecha a ciegas.
  //
  // Se miran las DOS cosas: los encuentros convocados y el archivo de
  // grabaciones. Mirando solo los encuentros, una plataforma cuya historia
  // entera está en grabaciones pasadas abría en el mes actual vacío y sin
  // ninguna pista de que hacia atrás hubiera algo.
  let siguiente: string | null = null
  let anterior: string | null = null
  if (hayVentana) {
    const encuentroVecino = async (hacia: "adelante" | "atras") => {
      const tope = hacia === "adelante" ? hasta : desde
      if (!tope) return null
      let q = supabase
        .from("network_meetings")
        .select("starts_at")
        .or(`estado.in.(publicado,cancelado),created_by.eq.${user.id}`)
      q = hacia === "adelante"
        ? q.gte("starts_at", tope).order("starts_at", { ascending: true })
        : q.lt("starts_at", tope).order("starts_at", { ascending: false })
      const r = await q.limit(1).maybeSingle()
      return (r.data as { starts_at: string } | null)?.starts_at ?? null
    }

    const grabacionVecina = async (hacia: "adelante" | "atras") => {
      const tope = hacia === "adelante" ? diaHasta : diaDesde
      if (!tope) return null
      let q = supabase.from("network_recordings").select("fecha")
      q = hacia === "adelante"
        ? q.gte("fecha", tope).order("fecha", { ascending: true })
        : q.lt("fecha", tope).order("fecha", { ascending: false })
      const r = await q.limit(1).maybeSingle()
      const fecha = (r.data as { fecha: string } | null)?.fecha
      // Mediodía y no medianoche: el cliente lo convierte a mes, y una fecha
      // suelta se interpreta como medianoche UTC, que en América es el día
      // anterior — el día 1 de un mes saltaría al mes equivocado.
      return fecha ? `${fecha}T12:00:00` : null
    }

    // El más cercano de los dos. Hacia delante, el menor; hacia atrás, el
    // mayor. Si solo hay uno, ese.
    const elMasCercano = (hacia: "adelante" | "atras", a: string | null, b: string | null) => {
      if (!a) return b
      if (!b) return a
      const ta = new Date(a).getTime()
      const tb = new Date(b).getTime()
      if (!Number.isFinite(ta)) return b
      if (!Number.isFinite(tb)) return a
      return hacia === "adelante"
        ? (ta <= tb ? a : b)
        : (ta >= tb ? a : b)
    }

    const [encA, grabA, encB, grabB] = await Promise.all([
      encuentroVecino("adelante"),
      grabacionVecina("adelante"),
      encuentroVecino("atras"),
      grabacionVecina("atras"),
    ])
    siguiente = elMasCercano("adelante", encA, grabA)
    anterior = elMasCercano("atras", encB, grabB)
  }

  // Asistencia de todos los encuentros de la página, en una sola consulta: uno
  // por encuentro sería N+1.
  const ids = filas.map((f) => f.id)
  const asistentes = new Map<number, number>()
  const mia = new Map<number, string>()
  if (ids.length) {
    const { data: parts } = await supabase
      .from("network_meeting_participants")
      .select("meeting_id, user_id, estado")
      .in("meeting_id", ids)
    for (const p of (parts || []) as Array<{ meeting_id: number; user_id: string; estado: string }>) {
      asistentes.set(p.meeting_id, (asistentes.get(p.meeting_id) || 0) + 1)
      if (p.user_id === user.id) mia.set(p.meeting_id, p.estado)
    }
  }

  // ── LAS GRABACIONES DE ESE MES ───────────────────────────────────────────
  // El pasado del calendario NO se guarda dos veces. Los encuentros que ya
  // ocurrieron están en `network_recordings` —ahí es donde vive su fecha, su
  // título y su portada— y el calendario los LEE de allí en vez de tener una
  // copia propia que se iría separando del original en cuanto alguien
  // corrigiera un título.
  //
  // Se devuelven en su propia lista y no mezcladas con los encuentros: son
  // otra cosa (tienen vídeo y no tienen asistentes) y la pantalla las pinta
  // distinto. Mezclarlas aquí obligaría a inventarles los campos que no
  // tienen.
  //
  // La RLS decide qué sale: lo publicado para toda la Red, y los borradores
  // solo para administración. Por eso aquí no se filtra por estado.
  const grabaciones: Array<{
    id: number
    titulo: string
    descripcion: string
    fecha: string
    miniatura: string | null
    estado: string
  }> = []
  if (diaDesde && diaHasta) {
    const g = await supabase
      .from("network_recordings")
      .select("id, titulo, descripcion, fecha, miniatura, estado")
      .gte("fecha", diaDesde)
      .lt("fecha", diaHasta)
      .order("fecha", { ascending: true })
      .limit(MAX_POR_PAGINA)
    if (g.error) {
      // Que falle el archivo no puede tumbar el calendario: se queda sin la
      // parte de atrás y lo de delante sigue funcionando.
      console.error("[/api/red/encuentros] grabaciones", g.error.message)
    } else {
      for (const r of (g.data || []) as typeof grabaciones) grabaciones.push(r)
    }
  }

  return NextResponse.json({
    grabaciones,
    encuentros: filas.map((f) => ({
      id: f.id,
      titulo: f.titulo,
      descripcion: f.descripcion,
      lugar: f.lugar,
      starts_at: f.starts_at,
      ends_at: f.ends_at,
      cupo: f.cupo,
      estado: f.estado,
      // Se devuelven SIEMPRE. Sin esto, el formulario de edición no sabía
      // que un encuentro era en línea —abría en "Presencial" con el enlace en
      // blanco— y la tarjeta no tenía enlace que ofrecer.
      modalidad: f.modalidad === "online" ? "online" : "presencial",
      // El enlace solo a quien va o lo organiza. Una transmisión con enlace
      // público se puede compartir fuera de la Red, y entonces el cupo y la
      // convocatoria dejan de significar nada.
      enlace:
        f.modalidad === "online" &&
        (f.created_by === user.id || isAdmin(user) || mia.has(f.id))
          ? f.enlace ?? null
          : null,
      // El banner. Null mientras no se le haya puesto ninguno, y entonces la
      // tarjeta dibuja su degradado como hasta ahora.
      portada: f.portada ?? null,
      // Quién lo sostiene. No es `created_by`: ese es quien lo dio de alta.
      anfitrion: f.anfitrion ?? null,
      soy_organizador: f.created_by === user.id,
      // Un administrador puede cancelar o eliminar cualquiera.
      puedo_moderar: isAdmin(user),
      ciudad: f.network_cities
        ? {
            id: f.network_cities.id,
            name: f.network_cities.name,
            admin1: f.network_cities.admin1,
            lat: f.network_cities.lat,
            lon: f.network_cities.lon,
          }
        : null,
      country_code: f.country_code,
      country: nombrePais(f.country_code),
      asistentes: asistentes.get(f.id) || 0,
      mi_asistencia: mia.get(f.id) || null,
    })),
    total: filas.length,
    // Solo con ventana. Sin ella son null y el cliente no los mira.
    siguiente,
    anterior,
    // Para que la interfaz sepa si mostrar el botón de convocar. El permiso de
    // verdad no es este: es la policy de INSERT.
    //
    // Quien administra entra también, sin llevar la función de Organizador. La
    // policy ya lo contemplaba desde el principio (`or public.is_admin()`),
    // pero esta línea solo miraba el rol: el botón no aparecía para quien
    // administra la plataforma aunque la base sí le dejara crear.
    puedo_convocar: isAdmin(user) || (await hasNetworkRole(user.id, "organizador")),
  })
}

export async function POST(req: NextRequest) {
  const supabase = await getSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Cuerpo inválido" }, { status: 400 })
  }

  const titulo = typeof body.titulo === "string" ? body.titulo.trim().slice(0, 160) : ""
  const descripcion = typeof body.descripcion === "string" ? body.descripcion.trim().slice(0, 4000) : ""
  const lugar = typeof body.lugar === "string" ? body.lugar.trim().slice(0, 300) : ""
  const cityId = Number(body.city_id)
  const startsAt = typeof body.starts_at === "string" ? body.starts_at : ""
  const endsAt = typeof body.ends_at === "string" && body.ends_at ? body.ends_at : null
  const cupo = body.cupo === null || body.cupo === undefined || body.cupo === "" ? null : Number(body.cupo)
  const publicar = body.publicar === true
  // Un nombre a mano, no una cuenta: el anfitrión puede ser alguien de fuera,
  // o dos personas. Ver docs/sql/encuentros_anfitrion.sql.
  const anfitrion = typeof body.anfitrion === "string" ? body.anfitrion.trim().slice(0, 120) : ""

  // Un encuentro en línea no ocurre en ninguna ciudad: ocurre en un enlace.
  // Hasta ahora el modelo solo admitía presenciales, y por eso no se podían
  // convocar las meditaciones globales.
  const esOnline = body.modalidad === "online"
  const enlace = typeof body.enlace === "string" ? body.enlace.trim().slice(0, 600) : ""

  // El banner solo puede ser una imagen subida aquí. Quien pegue otra
  // dirección se lleva el motivo, no un fallo mudo.
  let portada: string | null
  try {
    portada = limpiarBanner(body.portada)
  } catch (e) {
    if (e instanceof BannerInvalido) {
      return NextResponse.json({ error: e.message }, { status: 400 })
    }
    throw e
  }

  if (!titulo) return NextResponse.json({ error: "Falta el título" }, { status: 400 })
  if (esOnline) {
    if (!enlace) {
      return NextResponse.json({ error: "Falta el enlace de la transmisión" }, { status: 400 })
    }
    // Solo http/https. Un enlace con otro esquema podría ejecutar código en el
    // navegador de quien lo pulse.
    if (!/^https?:\/\//i.test(enlace)) {
      return NextResponse.json({ error: "El enlace debe empezar por http:// o https://" }, { status: 400 })
    }
  } else if (!Number.isInteger(cityId) || cityId <= 0) {
    return NextResponse.json({ error: "Falta la ciudad" }, { status: 400 })
  }
  const inicio = new Date(startsAt)
  if (Number.isNaN(inicio.getTime())) {
    return NextResponse.json({ error: "Fecha de inicio inválida" }, { status: 400 })
  }
  // Convocar en el pasado no tiene sentido. El navegador ya lo impide con el
  // atributo min del campo, pero eso es una comodidad, no una garantía: la
  // regla tiene que estar también aquí.
  //
  // Se conceden 5 minutos de margen para no rechazar por el desfase entre el
  // reloj de quien convoca y el del servidor.
  const MARGEN_MS = 5 * 60 * 1000
  if (inicio.getTime() < Date.now() - MARGEN_MS) {
    return NextResponse.json(
      { error: "No se puede convocar un encuentro en una fecha que ya pasó." },
      { status: 400 },
    )
  }
  if (endsAt && new Date(endsAt) < inicio) {
    return NextResponse.json({ error: "El fin no puede ser anterior al inicio" }, { status: 400 })
  }
  if (cupo !== null && (!Number.isInteger(cupo) || cupo <= 0)) {
    return NextResponse.json({ error: "El cupo debe ser un número mayor que cero" }, { status: 400 })
  }

  // El país se toma del catálogo, no del cuerpo: si viniera del cliente, un
  // encuentro podría declararse en un país que no corresponde a su ciudad.
  let ciudad: { id: number; country_code: string } | null = null
  if (!esOnline) {
    const r = await supabase
      .from("network_cities")
      .select("id, country_code")
      .eq("id", cityId)
      .eq("is_active", true)
      .maybeSingle()
    if (r.error || !r.data) {
      return NextResponse.json({ error: "Esa ciudad no está en el catálogo" }, { status: 400 })
    }
    ciudad = r.data as { id: number; country_code: string }
  }

  const { data, error } = await supabase
    .from("network_meetings")
    .insert({
      created_by: user.id,
      city_id: ciudad?.id ?? null,
      country_code: ciudad?.country_code ?? null,
      modalidad: esOnline ? "online" : "presencial",
      enlace: esOnline ? enlace : null,
      // Para un online, "lugar" es la plataforma: "Zoom", "YouTube en vivo".
      lugar,
      titulo,
      descripcion,
      starts_at: inicio.toISOString(),
      ends_at: endsAt,
      cupo,
      ...(portada ? { portada } : {}),
      ...(anfitrion ? { anfitrion } : {}),
      estado: publicar ? "publicado" : "borrador",
    })
    .select("id, estado")
    .single()

  if (error) {
    // La columna del banner puede no existir todavía (encuentros_portada.sql
    // sin correr). Que no se pueda poner una imagen no es motivo para no poder
    // convocar: se avisa de que el banner se quedó fuera y se crea igual.
    if (portada && /portada/i.test(error.message)) {
      return NextResponse.json(
        {
          error:
            "El encuentro no se creó porque falta la columna del banner en la base de datos. " +
            "Corre docs/sql/encuentros_portada.sql, o quita la imagen y vuelve a intentarlo.",
        },
        { status: 409 },
      )
    }
    if (anfitrion && /anfitrion/i.test(error.message)) {
      return NextResponse.json(
        {
          error:
            "El encuentro no se creó porque falta la columna del anfitrión en la base de datos. " +
            "Corre docs/sql/encuentros_anfitrion.sql, o borra ese campo y vuelve a intentarlo.",
        },
        { status: 409 },
      )
    }

    // La RLS rechaza a quien no tiene el rol vigente. No es un fallo del
    // servidor: es el permiso haciendo su trabajo.
    if (error.code === "42501" || /row-level security/i.test(error.message)) {
      // Ser administrador son DOS banderas: app_metadata.is_admin, que mira
      // esta aplicación, y profiles.is_admin, que mira la policy. Si la
      // primera está puesta y la segunda no, el botón aparece y el guardado
      // se rechaza. Decirle a un administrador que le falta el rol de
      // Organizador manda a buscar en el sitio equivocado.
      return NextResponse.json(
        {
          error: isAdmin(user)
            ? "La base de datos no te reconoce como administradora: revisa que profiles.is_admin esté en true para tu cuenta."
            : "Necesitas la función de Organizador para convocar encuentros.",
        },
        { status: 403 },
      )
    }
    console.error("[/api/red/encuentros] POST", error.message)
    return NextResponse.json({ error: "No se pudo crear el encuentro" }, { status: 500 })
  }

  return NextResponse.json({ ok: true, id: data.id, estado: data.estado }, { status: 201 })
}
