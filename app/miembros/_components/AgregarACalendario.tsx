"use client"

// «Añadir a mi calendario» — un botón, un gesto, sin preguntar nada.
//
// ── POR QUÉ UN SOLO CAMINO Y NO UN MENÚ ───────────────────────────────────
// Antes esto desplegaba tres opciones: archivo .ics, Google Calendar y
// Outlook. Era una pregunta que nadie quiere responder —«¿de qué marca es tu
// calendario?»— puesta justo donde la persona solo quería apuntarse una
// fecha. Y la respuesta correcta era casi siempre la misma.
//
// Ahora el botón lleva directo al .ics que genera el servidor, y es el
// sistema operativo quien decide a qué calendario va:
//
//   · iPhone y iPad — Safari abre la hoja «Añadir al calendario».
//   · Android       — se abre con Google Calendar o con el calendario del
//                     fabricante, el que tenga puesto por defecto.
//   · Mac           — lo recoge Calendario.
//   · Windows       — lo recoge Outlook o la app de Calendario.
//
// Eso es «detectar e ir directo» de verdad: no adivinamos nosotros, lo sabe
// el aparato. Un enlace a Google Calendar habría mandado a su pantalla de
// identificación a quien no use Google.
//
// ── POR QUÉ EL ARCHIVO LO HACE EL SERVIDOR ────────────────────────────────
// Hecho con un Blob en el navegador, Safari lo abriría como texto plano en
// vez de ofrecer el calendario: necesita que la cabecera Content-Type venga
// del servidor diciendo text/calendar. El servidor además compone el evento
// con los datos de verdad —incluido el enlace de la sala, solo para quien
// tenga derecho a verlo—, así que el botón no necesita saber nada del
// encuentro salvo cuál es.
//
// ── SIN ATRIBUTO `download`, A PROPÓSITO ──────────────────────────────────
// La respuesta ya viene con Content-Disposition: attachment, así que el
// atributo no añade nada. Y en iPhone es peor: con `download` Safari guarda
// el archivo en Archivos en vez de ofrecer añadirlo al calendario.
//
// ── LO QUE NO HACE: NO SUSCRIBE ───────────────────────────────────────────
// Si después se cambia la hora del encuentro, el calendario de quien ya lo
// añadió no se entera solo. Un cambio de hora hay que avisarlo por el Centro
// de Comunicaciones.

import { useState } from "react"
import { CalendarPlus, Check } from "lucide-react"
import styles from "./agregar-calendario.module.css"

type Props = {
  id: number
  /** Compacto: menos relleno y texto corto, para tarjetas apretadas. */
  compacto?: boolean
}

export function AgregarACalendario({ id, compacto }: Props) {
  const [hecho, setHecho] = useState(false)

  // Decir «Añadido» es una cortesía, no una certeza: el navegador no nos
  // cuenta si la persona llegó a confirmar en su calendario. Por eso dice
  // «Añadido» y no «Guardado en tu calendario».
  const confirmar = () => {
    setHecho(true)
    window.setTimeout(() => setHecho(false), 4000)
  }

  return (
    <a
      href={`/api/red/encuentros/${id}/ics`}
      onClick={confirmar}
      className={`${styles.boton} ${compacto ? styles.botonCompacto : ""}`}
    >
      {hecho ? <Check size={13} aria-hidden /> : <CalendarPlus size={13} aria-hidden />}
      {hecho ? "Añadido" : compacto ? "Calendario" : "Añadir a mi calendario"}
    </a>
  )
}
