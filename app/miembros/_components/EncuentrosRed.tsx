"use client"

// ENCUENTROS PRESENCIALES — la tercera pestaña de La Red.
//
// Quién puede convocar lo decide la BASE DE DATOS, no esta pantalla: la policy
// de INSERT sobre network_meetings exige el rol de Organizador vigente. Aquí el
// formulario se oculta por comodidad, pero si alguien lo forzara, la base lo
// rechazaría igual. Por eso el botón se muestra según `puedo_convocar`, que
// viene del servidor, y no según nada que se guarde en el navegador.
//
// PRIVACIDAD: un encuentro se ancla a una CIUDAD del catálogo. El lugar es
// texto libre pensado para un sitio público. No se geocodifica ni se guardan
// coordenadas propias.

import { useCallback, useEffect, useRef, useState } from "react"
import { CalendarPlus, MapPin, Users, Loader2, X, Check, Clock, Pencil, MessageCircle, ChevronDown, Video, Trash2, UserRound, Film } from "lucide-react"
import Link from "next/link"
import { useView } from "../_lib/view-context"
import {
  CalendarioMes,
  claveDia,
  primeroDelMes,
  primeroDelSiguiente,
} from "./CalendarioMes"
import { AgregarACalendario } from "./AgregarACalendario"
import { SubirBanner } from "./SubirBanner"
import styles from "./encuentros-red.module.css"

type Encuentro = {
  id: number
  titulo: string
  descripcion: string
  lugar: string
  starts_at: string
  ends_at: string | null
  cupo: number | null
  estado: "borrador" | "publicado" | "cancelado"
  modalidad: "online" | "presencial"
  /** La imagen que lo anuncia. Null = la tarjeta dibuja su degradado. */
  portada: string | null
  /** Quién lo sostiene. No es quien lo dio de alta. */
  anfitrion: string | null
  /** Solo llega a quien organiza, modera o confirmó asistencia. */
  enlace: string | null
  soy_organizador: boolean
  /** Un administrador puede moderar cualquier encuentro, no solo los suyos. */
  puedo_moderar?: boolean
  ciudad: { id: number; name: string; admin1: string | null } | null
  country: string
  asistentes: number
  mi_asistencia: "voy" | "quizas" | null
}

/**
 * Una grabación del archivo, tal como la lee el calendario.
 *
 * El pasado NO se guarda dos veces. Los encuentros que ya ocurrieron viven en
 * `network_recordings` —ahí está su fecha, su título y su portada— y el
 * calendario los lee de allí. Copiarlos a `network_meetings` habría creado un
 * duplicado que se separa del original en cuanto alguien corrige un título.
 */
type Grabacion = {
  id: number
  titulo: string
  descripcion: string
  /** AAAA-MM-DD, sin hora: una grabación tiene día, no hora. */
  fecha: string
  miniatura: string | null
  estado: string
}

/**
 * AAAA-MM-DD → «lunes, 15 de noviembre».
 *
 * Se parte a mano en vez de pasárselo a `new Date`: una cadena de solo fecha
 * se interpreta como medianoche UTC, que en Ecuador es el día ANTERIOR a las
 * siete de la tarde. Cada grabación saldría con un día de menos.
 */
function fechaDeDia(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number)
  if (!a || !m || !d) return dia
  return new Date(a, m - 1, d).toLocaleDateString("es-419", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  })
}

type Asistente = {
  id: string
  estado: string
  full_name: string
  username: string | null
  avatar_url: string | null
  is_self: boolean
}

type Pais = { code: string; name: string; flag: string }
type Ciudad = { id: number; name: string; label: string }

/** Cuánto falta, en palabras. La urgencia no depende de cuánta gente vaya. */
function faltan(iso: string): string | null {
  const dias = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)
  if (!Number.isFinite(dias) || dias < 0) return null
  if (dias === 0) return "Hoy"
  if (dias === 1) return "Mañana"
  if (dias <= 14) return `En ${dias} días`
  return null
}

/**
 * ¿Ya ocurrió?
 *
 * Se mide contra el COMIENZO, no contra el final. Un encuentro que empezó hace
 * diez minutos ya no se puede «confirmar», y ofrecerlo sería prometer algo que
 * no se puede cumplir. Para entrar a una transmisión en marcha está el enlace,
 * que sigue ahí.
 */
function yaPaso(iso: string): boolean {
  const d = new Date(iso).getTime()
  return Number.isFinite(d) && d < Date.now()
}

function cuando(iso: string): string {
  const d = new Date(iso)
  // `shortGeneric` dice «hora de España», «hora de Ciudad de México». Con
  // `short` saldría «GMT+1», que no le dice nada a nadie. Va porque la hora
  // que se pinta es la DEL APARATO de quien mira: sin nombrarla, alguien en
  // España ve las 18:00 en un encuentro anunciado «11 a. m. hora de México» y
  // cree que hay un error.
  return d.toLocaleString("es-419", {
    weekday: "long", day: "numeric", month: "long",
    hour: "2-digit", minute: "2-digit", timeZoneName: "shortGeneric",
  })
}

/** El nombre del reloj de este aparato: «hora de Ecuador», «hora de España». */
function zonaDeAqui(d: Date): string {
  const p = new Intl.DateTimeFormat("es-419", { timeZoneName: "shortGeneric" })
    .formatToParts(d)
    .find((x) => x.type === "timeZoneName")
  return p?.value ?? Intl.DateTimeFormat().resolvedOptions().timeZone
}

const RELOJ_MX = "America/Mexico_City"

/** La misma hora leída en Ciudad de México. Con el día si allí ya es otro. */
function enMexico(d: Date): string {
  const hora = new Intl.DateTimeFormat("es-MX", {
    timeZone: RELOJ_MX, hour: "2-digit", minute: "2-digit",
  }).format(d)
  const dia = (tz?: string) =>
    new Intl.DateTimeFormat("es-MX", { timeZone: tz, day: "numeric", month: "long" }).format(d)
  return dia(RELOJ_MX) === dia() ? hora : `${hora} del ${dia(RELOJ_MX)}`
}

/**
 * Cómo funciona un encuentro, en tres pasos.
 *
 * En el boceto eran cuatro e incluían "conoce a otros miembros". Con la Red
 * empezando, ese paso no se puede cumplir: prometerlo sería mentir. Los tres
 * que quedan funcionan desde el primer encuentro con una sola persona.
 */
const PASOS_ENCUENTRO = [
  { n: "1", titulo: "Descubre", texto: "Mira lo que se ha convocado y elige uno." },
  { n: "2", titulo: "Confirma", texto: "Di que vas. Quien organiza sabe con quién cuenta." },
  { n: "3", titulo: "Vive y comparte", texto: "Después del encuentro, cuenta qué te llevaste." },
]

/** La descripción de una tarjeta, con «Leer más» si no cabe entera.
 *
 * El recorte solo se anuncia cuando de verdad sobra texto, y eso no se puede
 * saber contando letras: depende del ancho de la tarjeta, del tamaño de la
 * fuente y de los saltos de línea que haya escrito quien convoca. Así que se
 * mide el párrafo ya dibujado y se compara su alto real con el visible.
 *
 * La destacada no se recorta: su trabajo es contarlo entero.
 */
function Descripcion({ texto, recortable }: { texto: string; recortable: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [abierta, setAbierta] = useState(false)
  const [sobra, setSobra] = useState(false)

  useEffect(() => {
    // Abierta no se mide: sin recorte el alto real y el visible coinciden, y
    // volver a medir apagaría el botón de «Leer menos» justo al pulsarlo.
    if (!recortable || abierta) return
    const el = ref.current
    if (!el) return
    const medir = () => setSobra(el.scrollHeight > el.clientHeight + 1)
    medir()
    window.addEventListener("resize", medir)
    return () => window.removeEventListener("resize", medir)
  }, [texto, recortable, abierta])

  const recortada = recortable && !abierta

  return (
    <>
      <p
        ref={ref}
        className={[styles.desc, recortada ? styles.descRecortada : ""]
          .filter(Boolean)
          .join(" ")}
      >
        {texto}
      </p>
      {recortable && sobra && (
        <button
          type="button"
          onClick={() => setAbierta((v) => !v)}
          className={styles.leerMas}
          aria-expanded={abierta}
        >
          {abierta ? "Leer menos" : "Leer más"}
        </button>
      )}
    </>
  )
}

export function EncuentrosRed() {
  const [encuentros, setEncuentros] = useState<Encuentro[]>([])
  const [grabaciones, setGrabaciones] = useState<Grabacion[]>([])
  const [puedoConvocar, setPuedoConvocar] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [formAbierto, setFormAbierto] = useState(false)
  const [guardando, setGuardando] = useState<string | null>(null)

  // Encuentro que se está editando, y encuentro cuya lista de asistentes está
  // desplegada. Solo uno de cada a la vez: son paneles, no ventanas.
  const [editando, setEditando] = useState<Encuentro | null>(null)
  const [verAsistentes, setVerAsistentes] = useState<number | null>(null)
  // El mes que se está mirando. Es el ÚNICO control del tiempo que hay: antes
  // convivía con un interruptor de «Próximos / Ya ocurridos» y eran dos formas
  // de decir cuándo peleando entre sí.
  const [mes, setMes] = useState<Date>(() => primeroDelMes(new Date()))

  // Dónde está lo más cercano fuera de este mes, para poder saltar allí.
  const [siguiente, setSiguiente] = useState<string | null>(null)
  const [anterior, setAnterior] = useState<string | null>(null)

  // Día elegido en la rejilla del mes, como AAAA-MM-DD en hora local.
  // null = se ven todos los del mes.
  const [diaSel, setDiaSel] = useState<string | null>(null)

  // Para saltar al mes del próximo encuentro UNA sola vez, al entrar. Después
  // no: moverse solo mientras alguien navega es desorientador.
  const yaSalto = useRef(false)

  const { setView } = useView()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      // Los dos extremos del mes se calculan AQUÍ, en hora local, y se mandan
      // como instantes. El servidor adivinando el huso horario se equivocaría
      // en las primeras y últimas horas de cada mes para media América.
      // Los instantes para los encuentros y los días sueltos para las
      // grabaciones, que guardan fecha sin hora. Los dos se calculan aquí, en
      // hora local: el servidor adivinando el huso desplazaría un día entero
      // la primera y la última de cada mes.
      const params = new URLSearchParams({
        desde: primeroDelMes(mes).toISOString(),
        hasta: primeroDelSiguiente(mes).toISOString(),
        dia_desde: claveDia(primeroDelMes(mes)),
        dia_hasta: claveDia(primeroDelSiguiente(mes)),
      })
      const r = await fetch(`/api/red/encuentros?${params}`, { credentials: "include" })
      if (!r.ok) throw new Error("No se pudieron cargar los encuentros")
      const d = await r.json()
      setEncuentros(d.encuentros || [])
      setGrabaciones(d.grabaciones || [])
      setPuedoConvocar(d.puedo_convocar === true)
      setSiguiente(d.siguiente ?? null)
      setAnterior(d.anterior ?? null)
      // Un día elegido en el mes anterior no existe en este.
      setDiaSel(null)

      // Al entrar, si este mes está vacío se abre donde sí hay algo. Primero
      // hacia delante, porque lo que viene importa más; si no hay nada por
      // delante, hacia atrás, que es donde está la historia de una comunidad
      // que todavía no ha convocado su próximo encuentro. Quedarse en un
      // diciembre vacío obliga a pulsar la flecha a ciegas.
      //
      // Una sola vez: moverse solo mientras alguien navega desorienta.
      if (!yaSalto.current) {
        yaSalto.current = true
        const vacio =
          (d.encuentros || []).length === 0 && (d.grabaciones || []).length === 0
        const aDonde = d.siguiente ?? d.anterior
        if (vacio && aDonde) {
          const destino = new Date(aDonde)
          if (!Number.isNaN(destino.getTime())) setMes(primeroDelMes(destino))
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error")
    } finally {
      setCargando(false)
    }
  }, [mes])

  useEffect(() => { cargar() }, [cargar])

  const responder = useCallback(
    async (id: number, asistencia: "voy" | "quizas" | null) => {
      setGuardando(`a${id}`)
      try {
        const r = await fetch(`/api/red/encuentros/${id}`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ asistencia }),
        })
        const d = await r.json()
        if (!r.ok) throw new Error(d?.error || "No se pudo actualizar")
        setEncuentros((prev) =>
          prev.map((e) => {
            if (e.id !== id) return e
            const antes = e.mi_asistencia
            const delta = antes && !asistencia ? -1 : !antes && asistencia ? 1 : 0
            return { ...e, mi_asistencia: asistencia, asistentes: e.asistentes + delta }
          }),
        )
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error")
      } finally {
        setGuardando(null)
      }
    },
    [],
  )

  // Eliminar de verdad. Solo para administradores: un encuentro con gente
  // apuntada se cancela, no se borra. Pero la basura —pruebas, duplicados,
  // cancelados viejos— alguien tiene que poder quitarla.
  const eliminar = useCallback(async (id: number, titulo: string) => {
    if (!window.confirm(`¿Eliminar definitivamente "${titulo}"? No se puede deshacer.`)) return
    setGuardando(`d${id}`)
    try {
      const r = await fetch(`/api/red/encuentros/${id}`, { method: "DELETE", credentials: "include" })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d?.error || "No se pudo eliminar")
      setEncuentros((prev) => prev.filter((e) => e.id !== id))
    } catch (e) {
      alert(e instanceof Error ? e.message : "No se pudo eliminar")
    } finally {
      setGuardando(null)
    }
  }, [])

  const cancelar = useCallback(async (id: number) => {
    setGuardando(`c${id}`)
    try {
      const r = await fetch(`/api/red/encuentros/${id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado: "cancelado" }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d?.error || "No se pudo cancelar")
      setEncuentros((prev) => prev.map((e) => (e.id === id ? { ...e, estado: "cancelado" } : e)))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error")
    } finally {
      setGuardando(null)
    }
  }, [])

  // Los del mes que ESTA persona puede ver. Un encuentro cancelado solo lo ve
  // quien lo convocó o quien modera.
  //
  // La rejilla se dibuja con estos y no con la lista cruda: un cancelado ajeno
  // no sale en la lista, y si contara en la rejilla pintaría un punto en un
  // día que al pulsarlo aparece vacío.
  const delMes = encuentros.filter(
    (e) => e.estado !== "cancelado" || e.soy_organizador || e.puedo_moderar,
  )

  // Y de esos, los del día elegido. La rejilla NO se filtra por día: si se
  // construyera con esta lista, al pulsar un día desaparecerían los puntos de
  // todos los demás.
  const visibles = delMes.filter(
    (e) => !diaSel || claveDia(new Date(e.starts_at)) === diaSel,
  )

  // ── El archivo y el calendario, emparejados por DÍA ──────────────────────
  // No hay ninguna columna que una una grabación con su encuentro, así que se
  // juntan por la fecha: lo que se grabó el día que hubo un encuentro es la
  // grabación de ese encuentro. Para esta plataforma —un encuentro por día—
  // es cierto. El día que haya dos encuentros distintos en la misma fecha,
  // esto se queda corto y hará falta una columna `meeting_id` de verdad en
  // network_recordings.
  const diasConEncuentro = new Set(delMes.map((e) => claveDia(new Date(e.starts_at))))
  const grabacionDelDia = (iso: string) =>
    grabaciones.find((g) => g.fecha === claveDia(new Date(iso))) ?? null

  // Las que NO caen en un día que ya tiene tarjeta de encuentro: esas se
  // enseñan solas, porque si no el pasado del calendario estaría vacío. Las
  // que sí coinciden aparecen como un enlace DENTRO de la tarjeta del
  // encuentro, que es donde se entiende que son la misma cosa.
  const grabacionesSueltas = grabaciones
    .filter((g) => !diasConEncuentro.has(g.fecha))
    .filter((g) => !diaSel || g.fecha === diaSel)

  // ── Quién manda en la lista ──────────────────────────────────────────────
  // El primero que todavía no ha pasado ocupa el sitio grande; los demás van
  // detrás, más bajos. Con todas las tarjetas del mismo tamaño había que leer
  // seis fechas para saber cuál es el siguiente.
  const destacado = visibles.find((e) => !yaPaso(e.starts_at)) ?? null

  // ¿Se le puede llamar «el próximo» sin mentir? Solo si no hay otro antes.
  // `anterior` es lo más cercano por detrás de este mes: si cae en el futuro,
  // es que hay un encuentro por venir en un mes anterior al que se está
  // mirando, y entonces el destacado de aquí no es el próximo de nadie.
  const esElProximoDeVerdad =
    destacado !== null &&
    (!anterior || new Date(anterior).getTime() <= Date.now())

  // La rejilla cuenta las dos cosas: un día con grabación es un día en que
  // pasó algo, y sin punto no habría forma de llegar a él.
  const paraLaRejilla = [
    ...delMes.map((e) => ({ id: e.id, starts_at: e.starts_at })),
    // Mediodía: cualquier hora del día vale para agrupar, y las doce no se
    // escapa al día de al lado por mucho huso que haya.
    ...grabaciones
      .filter((g) => !diasConEncuentro.has(g.fecha))
      .map((g) => ({ id: -g.id, starts_at: `${g.fecha}T12:00:00` })),
  ]

  return (
    <div className={styles.wrap}>
      {puedoConvocar && (
        <button type="button" onClick={() => setFormAbierto((v) => !v)} className={styles.convocar}>
          <CalendarPlus size={14} aria-hidden />
          {formAbierto ? "Cerrar" : "Convocar un encuentro"}
        </button>
      )}

      {formAbierto && (
        <Formulario
          onListo={() => { setFormAbierto(false); cargar() }}
          onError={setError}
        />
      )}

      {/* Cómo funciona. Solo cuando no hay NADA en ningún mes: entonces es lo
          único que explica para qué sirve esta pestaña. Con encuentros ya
          convocados era un bloque de texto permanente entre la gente y lo que
          venía a ver. */}
      {!cargando && delMes.length === 0 && grabaciones.length === 0 && !siguiente && !anterior && (
      <div className={styles.pasosRitual}>
        {PASOS_ENCUENTRO.map((x) => (
          <div key={x.n} className={styles.pasoRitual}>
            <span className={styles.pasoRitualNum}>{x.n}</span>
            <span className={styles.pasoRitualTextos}>
              <span className={styles.pasoRitualTitulo}>{x.titulo}</span>
              <span className={styles.pasoRitualTexto}>{x.texto}</span>
            </span>
          </div>
        ))}
      </div>
      )}

      {error && (
        <p className={styles.error} role="status">
          {error}
          <button type="button" onClick={() => setError(null)} aria-label="Cerrar aviso">
            <X size={13} />
          </button>
        </p>
      )}

      {cargando ? (
        <p className={styles.cargando}><Loader2 size={14} className={styles.spin} /> Cargando encuentros…</p>
      ) : delMes.length === 0 && grabaciones.length === 0 && !siguiente && !anterior ? (
        /* Vacío de verdad: no hay nada en ningún mes. Si solo está vacío ESTE
           mes, no se corta la pantalla — la rejilla de abajo lo dice y ofrece
           saltar al mes donde sí hay algo. */
        <div className={styles.vacio}>
          <Users size={26} aria-hidden />
          <p>Todavía no hay encuentros convocados.</p>
          {!puedoConvocar && (
            <span>
              Los convoca quien sostiene la función de Organizador. Si quieres reunir
              a la Red en tu ciudad, escríbenos.
            </span>
          )}
        </div>
      ) : (
        <div className={styles.agenda}>
          <CalendarioMes
            mes={mes}
            onMes={setMes}
            eventos={paraLaRejilla}
            diaSel={diaSel}
            onDia={setDiaSel}
            cargando={cargando}
            siguiente={siguiente}
            anterior={anterior}
          />

          <ul className={styles.lista}>
          {visibles.map((e) => (
            <li
              key={e.id}
              className={[
                styles.card,
                e.estado === "cancelado" ? styles.cancelado : "",
                // Apagado, no escondido. Un encuentro de hace dos semanas
                // sigue contando qué pasó y quién fue; lo que no hace es
                // invitarte a confirmar.
                yaPaso(e.starts_at) ? styles.pasado : "",
                e.id === destacado?.id ? styles.destacada : styles.compacta,
              ].filter(Boolean).join(" ")}
            >
              {/* El banner, si lo tiene. Sale a sangre por arriba —de ahí los
                  márgenes negativos— porque una imagen con un marco de relleno
                  alrededor parece pegada encima de la tarjeta en vez de ser
                  parte de ella. */}
              {e.portada && (
                <div className={styles.bannerCaja}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={e.portada} alt="" className={styles.banner} />
                </div>
              )}

              <div className={styles.modalidad}>
                {e.modalidad === "online" ? (
                  <span className={styles.enLinea}><Video size={11} aria-hidden /> En línea</span>
                ) : (
                  <span className={styles.presencial}><MapPin size={11} aria-hidden /> Presencial</span>
                )}
                {/* El sello va el primero de la fila: es lo que hay que ver
                    antes que la modalidad o la cuenta atrás. */}
                {e.id === destacado?.id && esElProximoDeVerdad && (
                  <span className={styles.selloProximo}>Próximo encuentro</span>
                )}
                {faltan(e.starts_at) && <span className={styles.cuantoFalta}>{faltan(e.starts_at)}</span>}
                {/* Dicho con palabras, no solo insinuado con un color más
                    apagado: desde el calendario se navega al pasado a
                    propósito, y hay que saber dónde se está. */}
                {yaPaso(e.starts_at) && <span className={styles.yaFue}>Ya ocurrió</span>}
              </div>

              <div className={styles.cabecera}>
                <h3 className={styles.titulo}>{e.titulo}</h3>
                {e.estado === "cancelado" && <span className={styles.sello}>Cancelado</span>}
                {e.estado === "borrador" && <span className={styles.selloBorrador}>Borrador</span>}
                {/* Editar y Eliminar van en su propio grupo. Sueltos en la
                    cabecera, cada uno se colocaba por su cuenta y en móvil
                    acababan montados encima del título. */}
                {(e.soy_organizador || e.puedo_moderar) && (
                  <div className={styles.accionesCabecera}>
                    <button
                      type="button"
                      onClick={() => setEditando(editando?.id === e.id ? null : e)}
                      className={styles.editar}
                      aria-label={`Editar ${e.titulo}`}
                      title="Editar este encuentro"
                    >
                      <Pencil size={12} aria-hidden /> Editar
                    </button>
                    {/* Solo administración. Va aquí y no entre las acciones de
                        asistencia porque también hace falta sobre borradores y
                        cancelados, que no muestran ese bloque. */}
                    {e.puedo_moderar && (
                      <button
                        type="button"
                        disabled={guardando === `d${e.id}`}
                        onClick={() => eliminar(e.id, e.titulo)}
                        className={styles.eliminar}
                        aria-label={`Eliminar ${e.titulo}`}
                        title="Eliminar definitivamente (solo administración)"
                      >
                        {guardando === `d${e.id}`
                          ? <Loader2 size={12} className={styles.spin} aria-hidden />
                          : <Trash2 size={12} aria-hidden />}
                        Eliminar
                      </button>
                    )}
                  </div>
                )}
              </div>

              {editando?.id === e.id && (
                <Formulario
                  encuentro={e}
                  onListo={() => { setEditando(null); cargar() }}
                  onError={setError}
                />
              )}

              {/* Con quién. Va justo debajo del título, antes de la fecha:
                  para decidir si vas, quién lo sostiene pesa tanto como el
                  día. */}
              {e.anfitrion && (
                <p className={styles.anfitrion}>
                  <UserRound size={12} aria-hidden /> Con {e.anfitrion}
                </p>
              )}

              <p className={styles.meta}>
                <Clock size={12} aria-hidden /> {cuando(e.starts_at)}
                {e.ends_at ? ` — ${hasta(e.ends_at)}` : ""}
              </p>
              {/* Un encuentro en línea no ocurre en ninguna ciudad: ocurre
                  en una plataforma. Enseñar un alfiler de mapa vacío hacía
                  que pareciera un presencial al que le faltaba el sitio. */}
              {e.modalidad === "online" ? (
                <p className={styles.meta}>
                  <Video size={12} aria-hidden />
                  {e.lugar || "En línea"}
                </p>
              ) : (
                <p className={styles.meta}>
                  <MapPin size={12} aria-hidden />
                  {e.ciudad ? `${e.ciudad.name}, ${e.country}` : e.country}
                  {e.lugar ? ` · ${e.lugar}` : ""}
                </p>
              )}

              {/* El enlace solo llega desde el servidor a quien organiza,
                  modera o ya confirmó. Aquí basta con pintarlo si vino.

                  Se esconde en cuanto ese día TIENE GRABACIÓN. No se usa que
                  la hora ya pasó: un encuentro empezado hace diez minutos
                  sigue en marcha y quien llega tarde necesita el enlace. Pero
                  si hay grabación, la sesión terminó y ese botón solo lleva a
                  una sala vacía, justo al lado del vídeo que sí existe. */}
              {e.modalidad === "online" && e.enlace && e.estado !== "cancelado" &&
                !grabacionDelDia(e.starts_at) && (
                <a
                  href={e.enlace}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.entrar}
                >
                  <Video size={13} aria-hidden /> Entrar a la transmisión
                </a>
              )}

              {e.descripcion && (
                <Descripcion
                  texto={e.descripcion}
                  recortable={e.id !== destacado?.id}
                />
              )}

              {/* Si ese día se grabó algo, desde aquí se llega al vídeo. Es el
                  enlace entre el calendario y el archivo, y va dentro de la
                  tarjeta porque son la misma cosa vista dos veces. */}
              {grabacionDelDia(e.starts_at) && (
                <Link
                  href={`/miembros/encuentro/${grabacionDelDia(e.starts_at)!.id}`}
                  className={styles.verGrabacion}
                >
                  <Film size={13} aria-hidden /> Ver la grabación
                </Link>
              )}

              <button
                type="button"
                onClick={() => setVerAsistentes(verAsistentes === e.id ? null : e.id)}
                className={styles.asistentes}
                aria-expanded={verAsistentes === e.id}
                disabled={e.asistentes === 0}
              >
                <Users size={12} aria-hidden />
                {e.asistentes === 1 ? "1 persona" : `${e.asistentes} personas`}
                {e.cupo ? ` de ${e.cupo}` : ""}
                {e.asistentes > 0 && (
                  <ChevronDown
                    size={12}
                    aria-hidden
                    style={{ transform: verAsistentes === e.id ? "rotate(180deg)" : undefined }}
                  />
                )}
              </button>

              {verAsistentes === e.id && (
                <Asistentes
                  meetingId={e.id}
                  puedeEscribir={e.soy_organizador}
                  onAbrirMensaje={(uid) => setView("messages", null, { withUserId: uid })}
                />
              )}

              {e.estado === "publicado" && !yaPaso(e.starts_at) && (
                <div className={styles.acciones}>
                  <button
                    type="button"
                    disabled={guardando === `a${e.id}`}
                    onClick={() => responder(e.id, e.mi_asistencia === "voy" ? null : "voy")}
                    className={`${styles.btn} ${e.mi_asistencia === "voy" ? styles.btnOn : ""}`}
                  >
                    {guardando === `a${e.id}`
                      ? <Loader2 size={12} className={styles.spin} />
                      : e.mi_asistencia === "voy" ? <Check size={12} /> : null}
                    Voy
                  </button>
                  <button
                    type="button"
                    disabled={guardando === `a${e.id}`}
                    onClick={() => responder(e.id, e.mi_asistencia === "quizas" ? null : "quizas")}
                    className={`${styles.btn} ${e.mi_asistencia === "quizas" ? styles.btnOn : ""}`}
                  >
                    Quizás
                  </button>
                  {/* Añadirlo al calendario del móvil o del ordenador. Va al
                      lado de «Voy» porque es el gesto siguiente: he dicho que
                      voy, ahora que no se me olvide. */}
                  <AgregarACalendario id={e.id} compacto />
                  {(e.soy_organizador || e.puedo_moderar) && (
                    <button
                      type="button"
                      disabled={guardando === `c${e.id}`}
                      onClick={() => cancelar(e.id)}
                      className={styles.btnCancelar}
                      title="Un encuentro publicado se cancela; no se borra, porque hay gente apuntada"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}

          {/* Los días que solo dejaron grabación. Se pintan distinto a
              propósito: no son una convocatoria —no tienen hora, ni cupo, ni
              nadie apuntado— son lo que quedó. Pulsar lleva al vídeo. */}
          {grabacionesSueltas.map((g) => (
            <li key={`g${g.id}`} className={styles.grabacion}>
              <Link href={`/miembros/encuentro/${g.id}`} className={styles.grabacionEnlace}>
                {g.miniatura ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={g.miniatura} alt="" className={styles.grabacionMiniatura} />
                ) : (
                  <span className={styles.grabacionSinMiniatura} aria-hidden>
                    <Film size={18} />
                  </span>
                )}
                <span className={styles.grabacionTextos}>
                  <span className={styles.grabacionSello}>
                    Grabación
                    {g.estado !== "publicado" && " · borrador"}
                  </span>
                  <span className={styles.grabacionTitulo}>{g.titulo}</span>
                  <span className={styles.grabacionFecha}>{fechaDeDia(g.fecha)}</span>
                </span>
              </Link>
            </li>
          ))}

          {visibles.length === 0 && grabacionesSueltas.length === 0 && (
            <li className={styles.sinEseDia}>
              {diaSel ? "No hay nada ese día." : "Nada este mes."}
            </li>
          )}
          </ul>
        </div>
      )}
    </div>
  )
}

// ── Formulario de convocatoria ──────────────────────────────────────────────
/**
 * Convoca un encuentro nuevo o edita uno existente. Es el mismo formulario: la
 * única diferencia es a dónde se envía y con qué valores arranca.
 */
function Formulario({
  encuentro, onListo, onError,
}: {
  encuentro?: Encuentro
  onListo: () => void
  onError: (s: string) => void
}) {
  const editar = encuentro !== undefined

  const [paises, setPaises] = useState<Pais[]>([])
  // En línea o presencial. Un encuentro en línea no tiene ciudad: tiene un
  // enlace. Sin esto no se podían convocar las meditaciones globales.
  //
  // Al EDITAR arrancan con lo que ya tiene el encuentro. Antes arrancaban
  // siempre en presencial y con el enlace en blanco: abrir una transmisión
  // para corregirle la hora la mostraba como presencial, y guardar borraba su
  // enlace. De ahí que "Publicar" no se activara nunca y que "Entrar a la
  // transmisión" no llevara a ninguna parte.
  const [esOnline, setEsOnline] = useState(encuentro?.modalidad === "online")
  const [enlace, setEnlace] = useState(encuentro?.enlace ?? "")
  const [ciudades, setCiudades] = useState<Ciudad[]>([])
  const [pais, setPais] = useState("")
  const [cityId, setCityId] = useState<number | "">(encuentro?.ciudad?.id ?? "")
  const [titulo, setTitulo] = useState(encuentro?.titulo ?? "")
  const [descripcion, setDescripcion] = useState(encuentro?.descripcion ?? "")
  const [lugar, setLugar] = useState(encuentro?.lugar ?? "")
  // El input datetime-local quiere hora LOCAL sin zona; lo que llega es UTC.
  const [inicio, setInicio] = useState(
    encuentro ? paraInput(encuentro.starts_at) : "",
  )
  const [fin, setFin] = useState(encuentro?.ends_at ? paraInput(encuentro.ends_at) : "")
  const [cupo, setCupo] = useState(encuentro?.cupo != null ? String(encuentro.cupo) : "")
  const [portada, setPortada] = useState<string | null>(encuentro?.portada ?? null)
  const [anfitrion, setAnfitrion] = useState(encuentro?.anfitrion ?? "")

  // El campo no deja elegir nada anterior a ahora. Es una comodidad: la regla
  // de verdad la aplica el servidor, que no se fía del navegador.
  const ahora = paraInput(new Date().toISOString())

  // Solo se puede hablar de zonas cuando hay una fecha escrita y es válida.
  const fechaValida = Boolean(inicio) && !Number.isNaN(new Date(inicio).getTime())
  const mismoRelojQueMexico =
    Intl.DateTimeFormat().resolvedOptions().timeZone === RELOJ_MX
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    fetch("/api/red/ciudades", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.paises) setPaises(d.paises) })
      .catch(() => { /* sin países no se puede elegir ciudad */ })
  }, [])

  useEffect(() => {
    if (!pais) { setCiudades([]); setCityId(""); return }
    fetch(`/api/red/ciudades?pais=${encodeURIComponent(pais)}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCiudades(d?.ciudades || []))
      .catch(() => setCiudades([]))
  }, [pais])

  // La gente escribe "meet.google.com/abc" o "zoom.us/j/123", sin https://.
  // Exigir el esquema dejaba el botón apagado para siempre sin explicar nada.
  const enlaceNormalizado = (() => {
    const t = enlace.trim()
    if (!t) return ""
    if (/^https?:\/\//i.test(t)) return t
    // Solo si parece un dominio: no convertimos cualquier texto en URL.
    if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(t)) return `https://${t}`
    return t
  })()

  const enviar = async (publicar: boolean) => {
    setEnviando(true)
    try {
      const cuerpo: Record<string, unknown> = {
        titulo, descripcion, lugar, anfitrion,
        starts_at: inicio ? new Date(inicio).toISOString() : "",
        ends_at: fin ? new Date(fin).toISOString() : null,
        cupo: cupo === "" ? null : Number(cupo),
      }
      cuerpo.modalidad = esOnline ? "online" : "presencial"
      if (esOnline) {
        cuerpo.enlace = enlaceNormalizado
      } else if (cityId !== "") {
        // Al editar, la ciudad solo se manda si se cambió: el servidor la
        // revalida contra el catálogo y de ella deriva el país.
        cuerpo.city_id = cityId
      }
      // Solo si cambió. Mandarla siempre haría fallar cada guardado mientras
      // la columna no exista en la base (encuentros_portada.sql sin correr):
      // corregir la hora de un encuentro dejaría de funcionar por culpa de una
      // imagen que nadie ha tocado.
      if (portada !== (encuentro?.portada ?? null)) cuerpo.portada = portada

      if (editar) cuerpo.estado = publicar ? "publicado" : "borrador"
      else cuerpo.publicar = publicar

      const r = await fetch(
        editar ? `/api/red/encuentros/${encuentro!.id}` : "/api/red/encuentros",
        {
          method: editar ? "PATCH" : "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cuerpo),
        },
      )
      const d = await r.json()
      if (!r.ok) throw new Error(d?.error || (editar ? "No se pudo guardar" : "No se pudo crear"))
      onListo()
    } catch (e) {
      onError(e instanceof Error ? e.message : "Error")
    } finally {
      setEnviando(false)
    }
  }

  const enElPasado = inicio !== "" && new Date(inicio).getTime() < Date.now()
  const finAntes = fin !== "" && inicio !== "" && new Date(fin) < new Date(inicio)
  // Un presencial necesita ciudad; un online, enlace. Antes se pedía ciudad
  // siempre, y por eso no había forma de convocar una transmisión.
  //
  // El enlace NO es opcional, y no es cosa de esta pantalla: la base tiene un
  // check (network_meetings_modalidad_coherente, en encuentros_online.sql) que
  // rechaza un online sin enlace. Si aquí se dejara pasar, el aviso llegaría
  // después y en bruto, con el mensaje de PostgreSQL.
  const listo = Boolean(titulo.trim()) && Boolean(inicio) &&
    (esOnline ? /^https?:\/\//i.test(enlaceNormalizado) : cityId !== "")
  const yaPublicado = encuentro?.estado === "publicado"

  // Un botón apagado que no dice por qué es un callejón sin salida. Esto
  // enumera lo que falta, y desaparece en cuanto está todo.
  const falta: string[] = []
  if (!titulo.trim()) falta.push("un título")
  if (!inicio) falta.push("la fecha y hora de inicio")
  if (esOnline && !/^https?:\/\//i.test(enlaceNormalizado)) falta.push("el enlace de la transmisión")
  if (!esOnline && cityId === "") falta.push("la ciudad")

  return (
    <form className={styles.form} onSubmit={(e) => { e.preventDefault(); if (listo) enviar(true) }}>
      {/* La modalidad va primero porque decide qué campos hacen falta
          después: una ciudad, o un enlace. */}
      <div className={styles.modalidadElegir} role="group" aria-label="Modalidad">
        <button
          type="button"
          onClick={() => setEsOnline(false)}
          className={!esOnline ? styles.modalidadOn : styles.modalidadOff}
          aria-pressed={!esOnline}
        >
          <MapPin size={13} aria-hidden /> Presencial
        </button>
        <button
          type="button"
          onClick={() => setEsOnline(true)}
          className={esOnline ? styles.modalidadOn : styles.modalidadOff}
          aria-pressed={esOnline}
        >
          <Video size={13} aria-hidden /> En línea
        </button>
      </div>

      <label className={styles.label}>
        Título
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} className={styles.input} />
      </label>

      {esOnline ? (
        <label className={styles.label}>
          Enlace de la transmisión
          <input
            value={enlace}
            onChange={(e) => setEnlace(e.target.value)}
            maxLength={600}
            placeholder="https://zoom.us/j/…"
            className={styles.input}
          />
          <span className={styles.ayuda}>
            Zoom, YouTube en vivo o donde vayas a transmitir. Quien confirme verá
            este enlace en la tarjeta del encuentro.
          </span>
        </label>
      ) : (
      <div className={styles.fila}>
        <label className={styles.label}>
          País
          <select value={pais} onChange={(e) => setPais(e.target.value)} className={styles.input}>
            <option value="">Elige un país</option>
            {paises.map((p) => <option key={p.code} value={p.code}>{p.flag} {p.name}</option>)}
          </select>
        </label>
        <label className={styles.label}>
          Ciudad
          <select
            value={cityId}
            onChange={(e) => setCityId(e.target.value ? Number(e.target.value) : "")}
            className={styles.input}
            disabled={!pais}
          >
            <option value="">{pais ? "Elige una ciudad" : "Elige antes un país"}</option>
            {ciudades.map((c) => <option key={c.id} value={c.id}>{c.label || c.name}</option>)}
          </select>
        </label>
      </div>
      )}

      <label className={styles.label}>
        Lugar
        <input
          value={lugar}
          onChange={(e) => setLugar(e.target.value)}
          maxLength={300}
          placeholder={esOnline ? "Zoom, YouTube en vivo…" : "Un sitio público: una plaza, un parque, un local"}
          className={styles.input}
        />
        <span className={styles.ayuda}>
          Nunca un domicilio. Este texto lo ve toda la Red.
        </span>
      </label>

      <div className={styles.fila}>
        <label className={styles.label}>
          Empieza
          <input
            type="datetime-local"
            value={inicio}
            min={ahora}
            onChange={(e) => setInicio(e.target.value)}
            className={styles.input}
          />
        </label>
        <label className={styles.label}>
          {/* El "opcional" va en la MISMA línea que el rótulo. Suelto dentro
              de un label en columna se colocaba debajo, y entonces el campo
              de la derecha quedaba un renglón más abajo que el de al lado. */}
          <span className={styles.rotulo}>Termina <span className={styles.ayuda}>opcional</span></span>
          <input
            type="datetime-local"
            value={fin}
            min={inicio || ahora}
            onChange={(e) => setFin(e.target.value)}
            className={styles.input}
          />
        </label>
      </div>

      {/* En qué reloj se está escribiendo. El <input datetime-local> no tiene
          zona: toma la del aparato de quien convoca. Quien organiza desde
          Ecuador y escribe «11:00» pensando en México se equivoca por una
          hora, y no hay forma de notarlo después. Por eso se dice aquí, y se
          da la hora de México hecha, que es con la que se anuncian los
          encuentros de esta comunidad. */}
      {fechaValida && (
        <p className={styles.zona}>
          Lo escribes en <strong>{zonaDeAqui(new Date(inicio))}</strong>, el reloj de este
          aparato. Cada miembro lo verá en el suyo.
          {!mismoRelojQueMexico && <> En Ciudad de México serán las {enMexico(new Date(inicio))}.</>}
        </p>
      )}

      <div className={styles.fila}>
        <label className={styles.label}>
          <span className={styles.rotulo}>Cupo <span className={styles.ayuda}>opcional</span></span>
          <input type="number" min={1} value={cupo} onChange={(e) => setCupo(e.target.value)} className={styles.input} />
        </label>
        <span />
      </div>

      {/* Después del título y antes de la descripción: es casi parte del
          título. Un nombre a mano y no una cuenta a propósito — el anfitrión
          puede ser alguien de fuera, o dos personas. */}
      <label className={styles.label}>
        Anfitrión
        <input
          value={anfitrion}
          onChange={(e) => setAnfitrion(e.target.value)}
          maxLength={120}
          className={styles.input}
          placeholder="Quién lo sostiene: «José», «José y Regi»…"
        />
      </label>

      <label className={styles.label}>
        Descripción
        <textarea
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          maxLength={4000}
          rows={4}
          className={styles.input}
        />
      </label>

      {/* Va después de la descripción: primero qué es esto, luego cómo se ve. */}
      <SubirBanner actual={portada} onCambio={setPortada} />

      {enElPasado && <p className={styles.aviso}>Esa fecha ya pasó.</p>}
      {finAntes && <p className={styles.aviso}>El final no puede ser anterior al comienzo.</p>}

      {falta.length > 0 && (
        <p className={styles.falta}>
          Para publicar falta {falta.length === 1 ? falta[0] : `${falta.slice(0, -1).join(", ")} y ${falta[falta.length - 1]}`}.
        </p>
      )}

      <div className={styles.acciones}>
        <button type="submit" disabled={!listo || enviando} className={styles.btnPrimario}>
          {enviando ? <Loader2 size={12} className={styles.spin} /> : null}
          {editar ? (yaPublicado ? "Guardar cambios" : "Guardar y publicar") : "Publicar"}
        </button>
        {!yaPublicado && (
          <button
            type="button"
            disabled={!listo || enviando}
            onClick={() => enviar(false)}
            className={styles.btn}
          >
            Guardar como borrador
          </button>
        )}
      </div>
    </form>
  )
}

/** ISO en UTC → el valor que quiere un <input type="datetime-local"> (hora local). */
function paraInput(iso: string): string {
  const d = new Date(iso)
  const p = (x: number) => String(x).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Quién va a un encuentro. Se pide solo al desplegarlo. */
function Asistentes({
  meetingId, puedeEscribir, onAbrirMensaje,
}: {
  meetingId: number
  puedeEscribir: boolean
  onAbrirMensaje: (userId: string) => void
}) {
  const [gente, setGente] = useState<Asistente[]>([])
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    let vivo = true
    fetch(`/api/red/encuentros/${meetingId}/asistentes`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo) setGente(d?.asistentes || []) })
      .catch(() => { if (vivo) setGente([]) })
      .finally(() => { if (vivo) setCargando(false) })
    return () => { vivo = false }
  }, [meetingId])

  if (cargando) {
    return <p className={styles.cargando}><Loader2 size={13} className={styles.spin} /> Cargando…</p>
  }
  if (gente.length === 0) {
    return <p className={styles.cargando}>Todavía no se ha apuntado nadie.</p>
  }

  return (
    <ul className={styles.gente}>
      {gente.map((g) => (
        <li key={g.id} className={styles.persona}>
          {g.avatar_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={g.avatar_url} alt="" className={styles.retrato} />
            : <span className={styles.retrato}>{g.full_name.slice(0, 1).toUpperCase()}</span>}
          <span className={styles.personaNombre}>
            {g.full_name}
            {g.estado === "quizas" && <em className={styles.quizas}> · quizás</em>}
          </span>
          {puedeEscribir && !g.is_self && (
            <Link
              href={`/miembros/mensajes/${g.id}`}
              onClick={(ev) => {
                if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return
                ev.preventDefault()
                onAbrirMensaje(g.id)
              }}
              className={styles.escribir}
              aria-label={`Escribir a ${g.full_name}`}
            >
              <MessageCircle size={12} aria-hidden />
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Solo la hora del final: la fecha ya la dice el comienzo. */
function hasta(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-419", { hour: "2-digit", minute: "2-digit" })
}
