// AÑADIR UN ENCUENTRO AL CALENDARIO DEL MÓVIL O DEL ORDENADOR
//
// Hay exactamente dos maneras de meter una cita en el calendario de otra
// persona, y conviene no confundirlas:
//
//   1. UN ARCHIVO .ics. Es un formato de texto (RFC 5545) que entienden TODOS
//      los calendarios: el de iPhone, el de Android, Google, Outlook, Apple
//      Calendar, Thunderbird. Se descarga y el sistema operativo ofrece
//      "Añadir al calendario". Es el camino universal: no pide cuenta de nada
//      ni sabe de qué servicio es cada quien. Es lo que usamos por defecto.
//
//   2. UN ENLACE AL SERVICIO. Google y Outlook aceptan una URL con los datos
//      del evento dentro; abre su web con el formulario ya relleno. Es un clic
//      menos para quien use ese servicio en el ordenador, pero solo funciona
//      con ese servicio.
//
// Damos las dos. El .ics manda porque funciona siempre.
//
// LO QUE ESTO NO ES: no es una suscripción. Si el encuentro cambia de hora
// después, el calendario de quien ya lo añadió NO se entera solo. Para eso
// haría falta publicar un feed suscribible (webcal://) con un identificador
// propio por miembro, que es otra cosa y más grande. Mientras tanto, un cambio
// de hora hay que avisarlo por el Centro de Comunicaciones.
//
// Este archivo no importa nada del servidor a propósito: lo usan la ruta que
// genera el .ics y también el botón, que es de navegador.

export type EventoCalendario = {
  /** Identificador estable y único. Mismo encuentro = mismo uid, siempre. */
  uid: string
  titulo: string
  descripcion?: string
  /** Dónde: el sitio físico, o la plataforma si es en línea. */
  lugar?: string
  /** El enlace de la transmisión, si quien pide tiene derecho a verlo. */
  url?: string | null
  inicio: Date
  fin: Date
  cancelado?: boolean
  /** Sube con cada cambio para que el calendario lo trate como actualización. */
  secuencia?: number
  /** Minutos antes del aviso. 0 o sin valor = sin aviso. */
  avisoMinutos?: number
}

/** AAAAMMDDTHHMMSSZ — siempre en UTC, que es lo que todos entienden sin discutir. */
function utc(d: Date): string {
  const p = (n: number, a = 2) => String(n).padStart(a, "0")
  return (
    `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}` +
    `T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`
  )
}

/**
 * Escapa un valor de texto. En iCalendar la coma y el punto y coma separan
 * campos: sin escapar, un título con una coma parte el evento en dos y el
 * archivo entero deja de abrirse.
 */
function escapar(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n")
}

/**
 * Parte las líneas largas a 75 octetos, con un espacio al principio de cada
 * continuación. Lo exige la norma y Outlook lo aplica de verdad: una
 * descripción larga sin plegar le hace rechazar el archivo.
 *
 * Se cuentan OCTETOS, no letras: en UTF-8 una tilde ocupa dos, y partir por la
 * mitad un carácter de dos bytes produce basura. Por eso se recorre por puntos
 * de código y se mide cada uno.
 */
function plegar(linea: string): string {
  const LIMITE = 73 // 75 menos el CRLF que viene después
  const trozos: string[] = []
  let actual = ""
  let bytes = 0
  for (const ch of linea) {
    const n = new TextEncoder().encode(ch).length
    if (bytes + n > LIMITE) {
      trozos.push(actual)
      actual = ch
      bytes = n
    } else {
      actual += ch
      bytes += n
    }
  }
  trozos.push(actual)
  return trozos.join("\r\n ")
}

/**
 * El archivo .ics de un encuentro.
 *
 * Las líneas van separadas por CRLF porque la norma lo exige y porque Outlook
 * es estricto: con saltos de línea de Unix importa mal o no importa.
 */
export function construirIcs(ev: EventoCalendario): string {
  const descripcion = [ev.descripcion?.trim(), ev.url ? `Enlace: ${ev.url}` : null]
    .filter(Boolean)
    .join("\n\n")

  const lineas: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Los 144000//Encuentros//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${ev.uid}`,
    `DTSTAMP:${utc(new Date())}`,
    `DTSTART:${utc(ev.inicio)}`,
    `DTEND:${utc(ev.fin)}`,
    `SEQUENCE:${ev.secuencia ?? 0}`,
    `SUMMARY:${escapar(ev.cancelado ? `CANCELADO — ${ev.titulo}` : ev.titulo)}`,
  ]

  if (descripcion) lineas.push(`DESCRIPTION:${escapar(descripcion)}`)
  // Para un encuentro en línea, el "lugar" que sirve es el enlace: iPhone y
  // Google lo convierten en un botón para entrar desde la propia cita.
  if (ev.lugar) lineas.push(`LOCATION:${escapar(ev.lugar)}`)
  if (ev.url) lineas.push(`URL:${escapar(ev.url)}`)

  // Un encuentro cancelado no se borra del calendario de quien lo añadió: se
  // marca. Así quien había reservado la tarde ve por qué ya no hay nada.
  lineas.push(`STATUS:${ev.cancelado ? "CANCELLED" : "CONFIRMED"}`)
  lineas.push("TRANSP:OPAQUE")

  if (ev.avisoMinutos && ev.avisoMinutos > 0) {
    lineas.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapar(ev.titulo)}`,
      `TRIGGER:-PT${Math.round(ev.avisoMinutos)}M`,
      "END:VALARM",
    )
  }

  lineas.push("END:VEVENT", "END:VCALENDAR")

  return lineas.map(plegar).join("\r\n") + "\r\n"
}

/** Nombre de archivo sin acentos ni espacios: algunos navegadores lo estropean. */
export function nombreArchivoIcs(titulo: string, id: number | string): string {
  const base = titulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 48)
  return `${base || "encuentro"}-${id}.ics`
}

/** Un clic para quien use Google Calendar. Abre su web con todo relleno. */
export function urlGoogleCalendar(ev: EventoCalendario): string {
  const detalles = [ev.descripcion?.trim(), ev.url ? `Enlace: ${ev.url}` : null]
    .filter(Boolean)
    .join("\n\n")
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.cancelado ? `CANCELADO — ${ev.titulo}` : ev.titulo,
    dates: `${utc(ev.inicio)}/${utc(ev.fin)}`,
  })
  if (detalles) p.set("details", detalles)
  if (ev.lugar) p.set("location", ev.lugar)
  return `https://calendar.google.com/calendar/render?${p.toString()}`
}

/** Lo mismo para Outlook / Hotmail. */
export function urlOutlook(ev: EventoCalendario): string {
  const cuerpo = [ev.descripcion?.trim(), ev.url ? `Enlace: ${ev.url}` : null]
    .filter(Boolean)
    .join("\n\n")
  const p = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: ev.cancelado ? `CANCELADO — ${ev.titulo}` : ev.titulo,
    startdt: ev.inicio.toISOString(),
    enddt: ev.fin.toISOString(),
  })
  if (cuerpo) p.set("body", cuerpo)
  if (ev.lugar) p.set("location", ev.lugar)
  return `https://outlook.live.com/calendar/0/deeplink/compose?${p.toString()}`
}

/**
 * Cuándo termina un encuentro al que nadie le puso hora de fin. Una cita de
 * duración cero se pinta como una rayita invisible en el calendario; una hora
 * es lo que dura de verdad una meditación o un círculo.
 */
export function finRazonable(inicio: Date, fin: string | null | undefined): Date {
  if (fin) {
    const d = new Date(fin)
    if (!Number.isNaN(d.getTime()) && d > inicio) return d
  }
  return new Date(inicio.getTime() + 60 * 60 * 1000)
}
