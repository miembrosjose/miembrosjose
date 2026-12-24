"use client"

// EL DETALLE DE UN ENCUENTRO — lo que se abre al pulsar su tarjeta.
//
// ── POR QUÉ EXISTE ────────────────────────────────────────────────────────
// La tarjeta de la portada es un anuncio: cabe el título, con quién es,
// cuándo y poco más. Todo lo demás —la descripción entera, el enlace de la
// sala, quién va a ir— no cabía en ninguna parte, así que no existía para
// quien miraba. Confirmar asistencia era lo único que se podía hacer, y
// confirmar a ciegas no es una decisión, es un acto de fe.
//
// Aquí está lo que la tarjeta no puede decir.
//
// ── EL ENLACE SE ENSEÑA ANTES DE LA HORA, A PROPÓSITO ─────────────────────
// En la tarjeta el botón de entrar solo aparece un cuarto de hora antes: ahí
// el espacio es poco y lo que toca es confirmar, no entrar. Dentro del
// detalle no hay esa prisa, y esconder el enlace obligaba a volver justo a la
// hora para descubrir por dónde se entra. Se enseña siempre, diciendo cuándo
// abre.
//
// ── QUIÉN VA SE PIDE AL ABRIR, NO ANTES ───────────────────────────────────
// La lista entera es una consulta por encuentro. En la portada hay tres
// tarjetas: pedirla para las tres al cargar serían tres viajes para algo que
// casi nadie mira. Las primeras caras ya vienen con el anuncio; el resto se
// pide solo si alguien abre esto.

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  CalendarDays, Check, Clock, MapPin, UserRound, Video, Loader2, MessageCircle,
} from "lucide-react"
import { Modal } from "./Modal"
import { AgregarACalendario } from "./AgregarACalendario"
import s from "./detalle-encuentro.module.css"

export type EncuentroDetalle = {
  id: number
  titulo: string
  descripcion: string
  empiezaEn: string
  terminaEn: string | null
  online: boolean
  enlace: string | null
  donde: string
  portada: string | null
  anfitrion: string | null
  cupo: number | null
  confirmados: number
  caras: Array<{ id: string; nombre: string; avatar: string | null }>
  miAsistencia: string | null
}

type Asistente = {
  id: string
  estado: string
  full_name: string
  avatar_url: string | null
  is_self: boolean
}

/** Fecha larga con el día de la semana. */
function fechaLarga(iso: string): string {
  return new Date(iso).toLocaleDateString("es-419", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  })
}

/** La hora, diciendo de qué reloj es: la que sale es la del aparato. */
function horaConReloj(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-419", {
    hour: "2-digit", minute: "2-digit", timeZoneName: "shortGeneric",
  })
}

function yaEmpezo(iso: string): boolean {
  return new Date(iso).getTime() - Date.now() <= 0
}

export function DetalleEncuentro({
  encuentro: e, onClose, onResponder, guardando,
}: {
  encuentro: EncuentroDetalle | null
  onClose: () => void
  onResponder: (e: EncuentroDetalle) => void
  guardando: boolean
}) {
  const [gente, setGente] = useState<Asistente[] | null>(null)

  const id = e?.id ?? null
  useEffect(() => {
    if (id === null) { setGente(null); return }
    let vivo = true
    setGente(null)
    void fetch(`/api/red/encuentros/${id}/asistentes`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo) setGente(d?.asistentes ?? []) })
      .catch(() => { if (vivo) setGente([]) })
    return () => { vivo = false }
  }, [id])

  if (!e) return null

  const confirmado = e.miAsistencia === "voy"
  const van = (gente ?? []).filter((g) => g.estado === "voy")
  const quizas = (gente ?? []).filter((g) => g.estado === "quizas")

  return (
    <Modal open onClose={onClose} title={e.titulo} maxWidth={620}>
      {e.portada && (
        <div className={s.bannerCaja}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={e.portada} alt="" className={s.banner} />
        </div>
      )}

      <div className={s.datos}>
        {e.anfitrion && (
          <p className={s.anfitrion}>
            <UserRound size={15} aria-hidden /> Con {e.anfitrion}
          </p>
        )}
        <p className={s.dato}>
          <CalendarDays size={15} aria-hidden />
          <span>{fechaLarga(e.empiezaEn)} · {horaConReloj(e.empiezaEn)}</span>
        </p>
        {e.donde && (
          <p className={s.dato}>
            {e.online ? <Video size={15} aria-hidden /> : <MapPin size={15} aria-hidden />}
            <span>{e.donde}</span>
          </p>
        )}
      </div>

      {e.descripcion?.trim() && <p className={s.descripcion}>{e.descripcion}</p>}

      <div className={s.acciones}>
        {e.online && e.enlace && (
          <a
            href={e.enlace}
            target="_blank"
            rel="noopener noreferrer"
            className={s.entrar}
          >
            <Video size={15} aria-hidden /> Entrar a la transmisión
          </a>
        )}
        <button
          type="button"
          className={confirmado ? s.confirmado : s.confirmar}
          onClick={() => onResponder(e)}
          disabled={guardando}
          aria-pressed={confirmado}
        >
          {confirmado
            ? <><Check size={14} aria-hidden /> Asistirás</>
            : <><Clock size={14} aria-hidden /> Confirmar asistencia</>}
        </button>
        <AgregarACalendario id={e.id} />
      </div>

      {e.online && e.enlace && !yaEmpezo(e.empiezaEn) && (
        <p className={s.cuandoAbre}>
          La sala abre el {fechaLarga(e.empiezaEn)} a las {horaConReloj(e.empiezaEn)}.
        </p>
      )}

      <section className={s.quienVa}>
        <h3 className={s.quienVaTitulo}>Quién va</h3>

        {gente === null && (
          <p className={s.cargando}><Loader2 size={14} className={s.gira} aria-hidden /> Cargando…</p>
        )}

        {gente !== null && van.length === 0 && quizas.length === 0 && (
          <p className={s.nadie}>
            Todavía no se ha apuntado nadie. Sé la primera y las demás verán que hay plan.
          </p>
        )}

        {van.length > 0 && <Lista gente={van} />}

        {quizas.length > 0 && (
          <>
            <h4 className={s.quizasTitulo}>Quizás</h4>
            <Lista gente={quizas} />
          </>
        )}
      </section>
    </Modal>
  )
}

/** Una tira de personas con su retrato y su nombre. */
function Lista({ gente }: { gente: Asistente[] }) {
  return (
    <ul className={s.lista}>
      {gente.map((g) => (
        <li key={g.id} className={s.persona}>
          {g.avatar_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={g.avatar_url} alt="" className={s.retrato} />
            : <span className={s.retrato}>{g.full_name.slice(0, 1).toUpperCase()}</span>}
          <span className={s.nombre}>
            {g.full_name}
            {g.is_self && <em className={s.tu}> · tú</em>}
          </span>
          {/* Escribirle es el gesto que sigue a reconocer a alguien en una
              lista. A uno mismo no, que no tiene sentido. */}
          {!g.is_self && (
            <Link
              href={`/miembros/mensajes/${g.id}`}
              className={s.escribir}
              aria-label={`Escribir a ${g.full_name}`}
            >
              <MessageCircle size={13} aria-hidden />
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}
