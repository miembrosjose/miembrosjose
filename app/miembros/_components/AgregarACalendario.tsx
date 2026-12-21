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
// POR QUÉ EL MENÚ VA EN UN PORTAL
//   Las tarjetas que llevan este botón (la del calendario y la del próximo
//   encuentro) tienen `overflow: hidden` para recortar el banner, así que un
//   menú colocado dentro salía CORTADO: se veía la primera línea y nada más.
//   Por eso se dibuja en <body> y se coloca a mano desde la posición del
//   botón. Quitar el overflow de las tarjetas no valía: es lo que redondea
//   las esquinas del banner.
//
// LO QUE NO HACE: no suscribe. Si después se cambia la hora del encuentro, el
// calendario de quien ya lo añadió no se entera solo; hay que avisar.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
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
  const [sitio, setSitio] = useState<{ top: number; left: number } | null>(null)
  const caja = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  // Dónde cae el menú. Se calcula desde el botón porque el menú ya no vive
  // dentro de él: está en <body>.
  const colocar = useCallback(() => {
    const r = boton.current?.getBoundingClientRect()
    if (r) setSitio({ top: r.bottom + 6, left: r.left })
  }, [])

  // Cerrar al pulsar fuera o con Escape. Sin esto, en el móvil el menú se
  // queda abierto encima de la tarjeta siguiente y hay que adivinar cómo
  // quitarlo.
  useEffect(() => {
    if (!abierto) return
    // El menú ya no está dentro de `caja`, así que hay que preguntar también
    // por él. Sin esto, el mousedown sobre una opción cerraba el menú, React
    // quitaba el <a> y el clic no llegaba a ocurrir: la descarga no pasaba.
    const fuera = (e: MouseEvent) => {
      const d = e.target as Node
      if (caja.current?.contains(d) || menu.current?.contains(d)) return
      setAbierto(false)
    }
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false) }
    document.addEventListener("mousedown", fuera)
    document.addEventListener("keydown", escape)
    window.addEventListener("scroll", colocar, true)
    window.addEventListener("resize", colocar)
    return () => {
      document.removeEventListener("mousedown", fuera)
      document.removeEventListener("keydown", escape)
      window.removeEventListener("scroll", colocar, true)
      window.removeEventListener("resize", colocar)
    }
  }, [abierto, colocar])

  // Ya colocado y medido: si se sale por la derecha o por abajo, se recoloca.
  // Se mide en vez de suponer el ancho porque el menú crece con el texto y con
  // el tamaño de letra del navegador.
  useLayoutEffect(() => {
    if (!abierto || !sitio) return
    const m = menu.current
    const r = m?.getBoundingClientRect()
    const b = boton.current?.getBoundingClientRect()
    if (!r || !b) return
    const MARGEN = 12
    let { top, left } = sitio
    if (r.right > window.innerWidth - MARGEN) {
      left = Math.max(MARGEN, window.innerWidth - MARGEN - r.width)
    }
    // Sin sitio debajo, se abre hacia arriba. Pasa en el móvil cuando la
    // tarjeta está al final de la pantalla.
    if (r.bottom > window.innerHeight - MARGEN && b.top - r.height - 6 > MARGEN) {
      top = b.top - r.height - 6
    }
    if (top !== sitio.top || left !== sitio.left) setSitio({ top, left })
  }, [abierto, sitio])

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
        ref={boton}
        onClick={() => { colocar(); setAbierto((v) => !v) }}
        className={`${styles.boton} ${compacto ? styles.botonCompacto : ""}`}
        aria-expanded={abierto}
        aria-haspopup="menu"
      >
        {hecho ? <Check size={13} aria-hidden /> : <CalendarPlus size={13} aria-hidden />}
        {hecho ? "Añadido" : compacto ? "Calendario" : "Añadir a mi calendario"}
      </button>

      {abierto && createPortal(
        <div className={styles.menu} role="menu" ref={menu} style={{ top: sitio?.top ?? 0, left: sitio?.left ?? 0 }}>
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
        </div>,
        document.body,
      )}
    </div>
  )
}
