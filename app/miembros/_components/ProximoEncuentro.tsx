"use client"

// PRÓXIMOS ENCUENTROS — el anuncio de la portada.
//
// Lo que viene en vivo: meditaciones globales, transmisiones, círculos. Va en
// la portada porque es lo que tiene fecha: si está enterrado en una pestaña,
// la gente se entera cuando ya pasó.
//
// ── POR QUÉ TRES TARJETAS IGUALES Y NO UN CARTEL ──────────────────────────
// Antes el primero ocupaba el ancho entero como un cartel y el segundo caía
// debajo en una línea pequeña. Eso se diseñó cuando no había ni un encuentro
// convocado y la idea era que uno solo no se viera huérfano.
//
// Ya hay agenda, y un cartel por encuentro significa que el tercero no cabe
// en la pantalla. Tres tarjetas del mismo tamaño caben en una fila, se
// comparan de un vistazo —que es lo que uno hace con unas fechas— y en el
// teléfono se apilan sin que ninguna pese más que las otras.
//
// ── LA TARJETA SE ABRE ────────────────────────────────────────────────────
// En una tarjeta de este tamaño no cabe la descripción, ni el enlace de la
// sala, ni quién va. Durante un tiempo eso significó que no existían: lo
// único que se podía hacer era confirmar asistencia a ciegas. Ahora el
// anuncio es un botón y lo demás está dentro (DetalleEncuentro.tsx).
//
// Se abre al pulsar el anuncio —imagen, título, fecha—, no la tarjeta entera:
// los botones del pie siguen siendo suyos. Un <button> que envuelve solo lo
// que no es interactivo evita anidar controles y deja el teclado funcionando
// sin trucos.
//
// ── CARAS EN VEZ DE UN NÚMERO ─────────────────────────────────────────────
// Decía «1 confirmada». Un número no convoca: no se sabe si son de la casa o
// desconocidas. Las caras sí, y al pulsarlas sale la lista entera. Vienen con
// el anuncio (las cinco primeras) para no pedir tres listas al cargar.
//
// ── SIGUE SIN DIBUJARSE CUANDO NO HAY NADA ────────────────────────────────
// Sin encuentros, la sección NO aparece. Una rejilla vacía dice que aquí no
// pasa nada, y eso es peor que no decir nada.

import { useCallback, useEffect, useState } from "react"
import { CalendarDays, Check, Clock, MapPin, Radio, Video, UserRound } from "lucide-react"
import { AgregarACalendario } from "./AgregarACalendario"
import { DetalleEncuentro, type EncuentroDetalle } from "./DetalleEncuentro"
import s from "./proximo-encuentro.module.css"

type Encuentro = EncuentroDetalle

/** Fecha en palabras, con el día de la semana: ancla mejor que una cifra. */
function fecha(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("es-419", {
      weekday: "long", day: "numeric", month: "long",
    })
  } catch { return "" }
}

function hora(iso: string): string {
  try {
    // Con el nombre del reloj: la hora que sale es la del aparato de quien
    // mira, y sin decirlo parece la del anuncio.
    return new Date(iso).toLocaleTimeString("es-419", {
      hour: "2-digit", minute: "2-digit", timeZoneName: "shortGeneric",
    })
  } catch { return "" }
}

/** Cuánto falta, en palabras. Da urgencia sin necesitar a nadie más. */
function cuantoFalta(iso: string): string | null {
  const dias = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)
  if (!Number.isFinite(dias)) return null
  if (dias <= 0) return "Hoy"
  if (dias === 1) return "Mañana"
  if (dias <= 14) return `En ${dias} días`
  return null
}

/**
 * ¿Toca ya entrar? Quince minutos antes de la hora el enlace deja de ser un
 * dato y pasa a ser la acción: a esa altura nadie quiere confirmar que va,
 * quiere entrar. Dentro del detalle el enlace se enseña siempre; aquí no,
 * porque el sitio es poco y confirmar es lo que toca.
 */
function esLaHora(iso: string): boolean {
  const falta = new Date(iso).getTime() - Date.now()
  return Number.isFinite(falta) && falta <= 15 * 60_000
}

/**
 * La ilustración de cada tarjeta cuando no tiene portada subida.
 *
 * Va por el id y no por la posición en la lista: si se dibujara por posición,
 * cada vez que pasa un encuentro todas las demás tarjetas cambiarían de color
 * de golpe, y la página se sentiría inestable sin motivo.
 */
const FONDOS = [
  "radial-gradient(52% 78% at 50% 108%, rgba(96,160,214,0.75), transparent 62%), radial-gradient(40% 60% at 22% 20%, rgba(109,74,155,0.5), transparent 64%), #070718",
  "radial-gradient(44% 70% at 50% 54%, rgba(217,184,102,0.55), transparent 64%), radial-gradient(70% 90% at 50% 120%, rgba(109,74,155,0.42), transparent 62%), #0b0a16",
  "linear-gradient(180deg, rgba(180,157,219,0.45), transparent 70%), radial-gradient(34% 56% at 50% 52%, rgba(138,99,184,0.85), transparent 66%), #08061a",
]

export function ProximoEncuentro({ onVerTodos }: { onVerTodos?: () => void }) {
  const [lista, setLista] = useState<Encuentro[] | null>(null)
  const [guardando, setGuardando] = useState<number | null>(null)
  const [abierto, setAbierto] = useState<number | null>(null)

  useEffect(() => {
    let vivo = true
    void fetch("/api/red/proximo", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : { encuentros: [] }))
      .then((j: { encuentros?: Encuentro[] }) => {
        if (vivo) setLista(j.encuentros ?? [])
      })
      .catch(() => { if (vivo) setLista([]) })
    return () => { vivo = false }
  }, [])

  // Confirmar o retirar la asistencia. Es el MISMO endpoint que usa la
  // pestaña de La Red, así que lo que se marque aquí se ve allí y al revés.
  const responder = useCallback(async (e: Encuentro) => {
    const quitar = e.miAsistencia === "voy"
    setGuardando(e.id)
    try {
      const r = await fetch(`/api/red/encuentros/${e.id}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asistencia: quitar ? null : "voy" }),
      })
      if (!r.ok) throw new Error("no")
      setLista((prev) =>
        (prev ?? []).map((x) =>
          x.id === e.id
            ? {
                ...x,
                miAsistencia: quitar ? null : "voy",
                confirmados: Math.max(0, x.confirmados + (quitar ? -1 : 1)),
              }
            : x,
        ),
      )
    } catch {
      // Sin red o rechazado: la tarjeta se queda como estaba. No se inventa
      // una confirmación que el servidor no ha guardado.
    } finally {
      setGuardando(null)
    }
  }, [])

  // Sin nada que anunciar, la sección no existe.
  if (!lista || lista.length === 0) return null

  // El detalle se saca de la lista por id, no se copia: así confirmar dentro
  // del detalle se ve al instante también en la tarjeta de debajo.
  const detalle = lista.find((x) => x.id === abierto) ?? null

  return (
    <section className={s.bloque}>
      <header className={s.cabecera}>
        <div>
          <p className={s.kicker}>
            <Radio size={13} /> En vivo, próximamente
          </p>
          <h2 className={s.titulo}>
            <span className={s.raya} aria-hidden />
            Próximos encuentros
          </h2>
        </div>
        {onVerTodos && (
          <button type="button" className={s.verTodos} onClick={onVerTodos}>
            <CalendarDays size={15} aria-hidden />
            Ver el calendario
          </button>
        )}
      </header>

      <div className={s.rejilla}>
        {lista.map((e) => {
          const confirmado = e.miAsistencia === "voy"
          const entrarYa = e.online && e.enlace && esLaHora(e.empiezaEn)
          return (
            <article key={e.id} className={s.tarjeta}>
              <button
                type="button"
                className={s.abrir}
                onClick={() => setAbierto(e.id)}
                aria-label={`Ver los detalles de ${e.titulo}`}
              >
                {/* Con banner se enseña el banner; sin él, el degradado de
                    siempre. El degradado se queda de fondo también cuando hay
                    imagen: mientras carga, el hueco tiene color en vez de ser
                    un rectángulo negro. */}
                <div className={s.arte} style={{ background: FONDOS[e.id % FONDOS.length] }}>
                  {e.portada && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={e.portada} alt="" className={s.banner} />
                  )}
                  <div className={s.etiquetas}>
                    <span className={e.online ? s.etiquetaOnline : s.etiquetaPresencial}>
                      {e.online ? <><Video size={11} /> En línea</> : <><MapPin size={11} /> Presencial</>}
                    </span>
                    {cuantoFalta(e.empiezaEn) && (
                      <span className={s.cuenta}>{cuantoFalta(e.empiezaEn)}</span>
                    )}
                  </div>
                </div>

                <div className={s.cuerpo}>
                  <h3 className={s.tarjetaTitulo}>{e.titulo}</h3>

                  {/* Con quién, antes que cuándo: en una tarjeta de anuncio es
                      lo que decide si se sigue leyendo. */}
                  {e.anfitrion && (
                    <p className={s.anfitrion}>
                      <UserRound size={13} aria-hidden />
                      <span>Con {e.anfitrion}</span>
                    </p>
                  )}

                  <p className={s.dato}>
                    <CalendarDays size={14} aria-hidden />
                    <span>{fecha(e.empiezaEn)} · {hora(e.empiezaEn)}</span>
                  </p>
                  {e.donde && (
                    <p className={s.dato}>
                      {e.online ? <Video size={14} aria-hidden /> : <MapPin size={14} aria-hidden />}
                      <span>{e.donde}</span>
                    </p>
                  )}

                  {/* Dos líneas de la descripción, cortadas. Lo justo para
                      saber de qué va; el resto está al abrirla. */}
                  {e.descripcion?.trim() && (
                    <p className={s.resumen}>{e.descripcion}</p>
                  )}
                </div>
              </button>

              <div className={s.pie}>
                {entrarYa ? (
                  <a
                    href={e.enlace as string}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={s.botonEntrar}
                  >
                    Entrar a la transmisión
                  </a>
                ) : (
                  <button
                    type="button"
                    className={confirmado ? s.botonConfirmado : s.boton}
                    onClick={() => responder(e)}
                    disabled={guardando === e.id}
                    aria-pressed={confirmado}
                  >
                    {confirmado ? <><Check size={13} aria-hidden /> Asistirás</> : <><Clock size={13} aria-hidden /> Confirmar asistencia</>}
                  </button>
                )}

                {/* Para que no se le olvide. Está aquí además de en La Red
                    porque esta es la tarjeta que la gente ve de verdad: a la
                    pestaña entra mucha menos. */}
                <AgregarACalendario id={e.id} compacto />

                <Caras
                  caras={e.caras ?? []}
                  total={e.confirmados}
                  onAbrir={() => setAbierto(e.id)}
                />
              </div>
            </article>
          )
        })}
      </div>

      {/* Uno solo para toda la sección, y fuera de las tarjetas: .tarjeta se
          mueve con transform al pasar por encima, y dentro de un elemento
          transformado un position:fixed deja de medirse contra la pantalla. */}
      <DetalleEncuentro
        encuentro={detalle}
        onClose={() => setAbierto(null)}
        onResponder={responder}
        guardando={guardando === detalle?.id}
      />
    </section>
  )
}

/**
 * Las caras de quienes van, unas sobre otras.
 *
 * Sin nadie apuntado no se dibuja nada: una pila vacía, o un «0 confirmadas»,
 * espanta más de lo que convoca.
 */
function Caras({
  caras, total, onAbrir,
}: {
  caras: Array<{ id: string; nombre: string; avatar: string | null }>
  total: number
  onAbrir: () => void
}) {
  if (total <= 0 || caras.length === 0) return null
  const restantes = total - caras.length

  return (
    <button
      type="button"
      className={s.pila}
      onClick={onAbrir}
      aria-label={`Ver quién va: ${total === 1 ? "una persona" : `${total} personas`}`}
    >
      {caras.map((c) =>
        c.avatar ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img key={c.id} src={c.avatar} alt="" title={c.nombre} className={s.cara} />
        ) : (
          <span key={c.id} title={c.nombre} className={s.cara}>
            {c.nombre.slice(0, 1).toUpperCase()}
          </span>
        ),
      )}
      {restantes > 0 && <span className={`${s.cara} ${s.caraMas}`}>+{restantes}</span>}
    </button>
  )
}
