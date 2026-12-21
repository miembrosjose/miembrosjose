"use client"

// «Añadir a mi calendario» — el botón que mete el encuentro en el calendario
// del móvil o del ordenador de quien lo pulse.
//
// TRES CAMINOS, Y POR QUÉ
//   · Archivo .ics  — el universal. Lo entienden iPhone, Android, Apple
//     Calendar, Outlook de escritorio y Thunderbird. Es el primero de la lista
//     porque funciona para todo el mundo sin preguntar de quién es la cuenta.
//     Lo genera el servidor (/api/red/encuentros/<id>/ics): hecho con un Blob
//     en el navegador, Safari lo abriría como texto en vez de ofrecer
//     "Añadir al calendario".
//   · Google Calendar — un enlace con el evento dentro. Un clic menos para
//     quien use Google en el ordenador.
//   · Outlook — lo mismo para quien use Hotmail u Outlook.
//
// LO QUE NO HACE: no suscribe. Si después se cambia la hora del encuentro, el
// calendario de quien ya lo añadió no se entera solo; hay que avisar.

import { useEffect, useRef, useState } from "react"
import { CalendarPlus, Check } from "lucide-react"
import {
  urlGoogleCalendar,
  urlOutlook,
  finRazonable,
  type EventoCalendario,
} from "@/lib/calendario/ics"
import styles from "./agregar-calendario.module.css"

type Props = {
  id: number
  titulo: string
  descripcion?: string | null
  /** El sitio, o la plataforma si es en línea. */
  lugar?: string | null
  /** Quién lo sostiene. Va al principio de la descripción de la cita. */
  anfitrion?: string | null
  starts_at: string
  ends_at?: string | null
  /** Solo llega a quien organiza, modera o va. Si es null, no se incluye. */
  enlace?: string | null
  cancelado?: boolean
  /** Compacto: solo el icono y menos relleno, para tarjetas apretadas. */
  compacto?: boolean
}

export function AgregarACalendario({
  id, titulo, descripcion, anfitrion, lugar, starts_at, ends_at, enlace, cancelado, compacto,
}: Props) {
  const [abierto, setAbierto] = useState(false)
  const [hecho, setHecho] = useState(false)
  const caja = useRef<HTMLDivElement>(null)

  // Cerrar al pulsar fuera o con Escape. Sin esto, en el móvil el menú se
  // queda abierto encima de la tarjeta siguiente y hay que adivinar cómo
  // quitarlo.
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false)
    }
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false) }
    document.addEventListener("mousedown", fuera)
    document.addEventListener("keydown", escape)
    return () => {
      document.removeEventListener("mousedown", fuera)
      document.removeEventListener("keydown", escape)
    }
  }, [abierto])

  const inicio = new Date(starts_at)
  if (Number.isNaN(inicio.getTime())) return null

  const evento: EventoCalendario = {
    uid: `encuentro-${id}@los144000`,
    titulo,
    // El anfitrión el primero: es lo que se lee en la notificación del móvil
    // cuando salta el aviso. El .ics que hace el servidor lo compone igual.
    descripcion: [anfitrion ? `Con ${anfitrion}.` : "", descripcion || ""]
      .filter(Boolean)
      .join("\n\n"),
    lugar: lugar || "",
    url: enlace || null,
    inicio,
    fin: finRazonable(inicio, ends_at),
    cancelado,
  }

  // Marcar "Añadido" es una cortesía, no una certeza: el navegador no nos
  // cuenta si la persona llegó a confirmar en su calendario. Por eso dice
  // "Añadido" y no "Guardado en tu calendario".
  const confirmar = () => {
    setHecho(true)
    setAbierto(false)
    window.setTimeout(() => setHecho(false), 4000)
  }

  return (
    <div className={styles.caja} ref={caja}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className={`${styles.boton} ${compacto ? styles.botonCompacto : ""}`}
        aria-expanded={abierto}
        aria-haspopup="menu"
      >
        {hecho ? <Check size={13} aria-hidden /> : <CalendarPlus size={13} aria-hidden />}
        {hecho ? "Añadido" : compacto ? "Calendario" : "Añadir a mi calendario"}
      </button>

      {abierto && (
        <div className={styles.menu} role="menu">
          <a
            href={`/api/red/encuentros/${id}/ics`}
            download
            role="menuitem"
            className={styles.opcion}
            onClick={confirmar}
          >
            <span className={styles.opcionTitulo}>iPhone, Android o escritorio</span>
            <span className={styles.opcionPie}>Descarga la cita y tu móvil la añade</span>
          </a>
          <a
            href={urlGoogleCalendar(evento)}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            className={styles.opcion}
            onClick={confirmar}
          >
            <span className={styles.opcionTitulo}>Google Calendar</span>
            <span className={styles.opcionPie}>Se abre con todo relleno</span>
          </a>
          <a
            href={urlOutlook(evento)}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            className={styles.opcion}
            onClick={confirmar}
          >
            <span className={styles.opcionTitulo}>Outlook</span>
            <span className={styles.opcionPie}>Para quien use Hotmail u Outlook</span>
          </a>
        </div>
      )}
    </div>
  )
}
