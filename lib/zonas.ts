// ═══════════════════════════════════════════════════════════════════════════
//  LAS ZONAS HORARIAS · una hora solo significa algo si se dice de dónde es
// ═══════════════════════════════════════════════════════════════════════════
//
// ── POR QUÉ ESTO VIVE SOLO Y SIN IMPORTAR NADA ────────────────────────────
// Porque de aquí sale la hora a la que la gente se presenta. Un error no se
// ve al guardarlo: se ve el domingo, cuando media Red entra siete horas tarde
// y la otra media ya se fue. Sin dependencias se puede probar con un objeto,
// y las pruebas están en scripts/probar-zonas.mjs.
//
// ── EL FALLO QUE ESTO EVITA ───────────────────────────────────────────────
// `<input type="datetime-local">` devuelve «2026-11-29T10:00»: una hora de
// reloj de pared, SIN zona. `new Date()` la interpreta en la zona del aparato
// desde el que se escribe. O sea que «las 10:00» significaba «las 10:00 de
// quien publica», y eso cambia según quién publique y desde dónde.
//
// Aquí la zona se elige a mano y se guarda. Deja de depender del aparato.

/** La de casa. México es donde está la mayor parte de la Red y donde se emite. */
export const ZONA_POR_DEFECTO = "America/Mexico_City"

/**
 * Las zonas que se ofrecen en el panel.
 *
 * No son todas las del mundo: son donde está La Red. Una lista de
 * cuatrocientas zonas obliga a buscar; una de doce se lee. Si algún día hace
 * falta otra, se añade aquí y aparece en los dos sitios a la vez.
 */
export const ZONAS_HORARIAS: Array<{ id: string; etiqueta: string; corto: string }> = [
  { id: "America/Mexico_City", etiqueta: "México (Ciudad de México)", corto: "México" },
  { id: "America/Bogota", etiqueta: "Colombia · Ecuador (Bogotá)", corto: "Colombia" },
  { id: "America/Lima", etiqueta: "Perú (Lima)", corto: "Perú" },
  { id: "America/Santiago", etiqueta: "Chile (Santiago)", corto: "Chile" },
  { id: "America/Argentina/Buenos_Aires", etiqueta: "Argentina (Buenos Aires)", corto: "Argentina" },
  { id: "America/Caracas", etiqueta: "Venezuela (Caracas)", corto: "Venezuela" },
  { id: "America/Guatemala", etiqueta: "Guatemala · El Salvador", corto: "Guatemala" },
  { id: "America/Santo_Domingo", etiqueta: "República Dominicana", corto: "Rep. Dominicana" },
  { id: "America/New_York", etiqueta: "Estados Unidos (Este)", corto: "Nueva York" },
  { id: "America/Los_Angeles", etiqueta: "Estados Unidos (Pacífico)", corto: "Los Ángeles" },
  { id: "Europe/Madrid", etiqueta: "España (Madrid)", corto: "España" },
  { id: "UTC", etiqueta: "UTC", corto: "UTC" },
]

/** ¿El entorno sabe de esta zona? Lo pregunta, no lo supone. */
export function zonaConocida(zona: string): boolean {
  try {
    new Intl.DateTimeFormat("es-ES", { timeZone: zona })
    return true
  } catch {
    return false
  }
}

/**
 * Cómo se nombra una zona delante de alguien.
 *
 * «America/Mexico_City» no se le enseña a nadie. Y partir por la barra deja
 * «Mexico City», sin acento y con el nombre de la ciudad en vez del país.
 * Las que no están en la lista caen al apaño, que es mejor que nada.
 */
export function nombreDeZona(zona: string | null | undefined): string {
  if (!zona) return ""
  const z = ZONAS_HORARIAS.find((x) => x.id === zona)
  if (z) return z.corto
  return zona.split("/").pop()?.replace(/_/g, " ") || zona
}

/**
 * Cuánto se adelanta una zona respecto a la hora universal, en ese instante.
 *
 * Hay que preguntarlo instante a instante y no una vez: Santiago y Madrid
 * cambian de hora dos veces al año, y el desfase de enero no vale en julio.
 */
function desfase(instante: number, zona: string): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
  }).formatToParts(new Date(instante))
  const g = (t: string) => Number(f.find((p) => p.type === t)?.value ?? "0")
  // `hour` puede venir como 24 a medianoche en algunos entornos.
  const hh = g("hour") % 24
  const comoZona = Date.UTC(g("year"), g("month") - 1, g("day"), hh, g("minute"), g("second"))
  return comoZona - instante
}

/**
 * De «fecha + hora + zona» al instante exacto.
 *
 * ── POR QUÉ NO BASTA new Date("2026-11-29T10:00") ──────────────────────────
 * Esa cadena la interpreta el navegador en SU zona horaria, no en la elegida.
 * Convocar «las 10:00 de México» desde un portátil en Madrid daría las 10:00
 * de Madrid: siete horas antes de lo que se quería, y sin ningún aviso.
 *
 * Se calcula al revés: se toma una hora tentativa, se pregunta qué marca el
 * reloj de la zona de destino, y se corrige por la diferencia. Dos pasadas
 * bastan incluso cuando el ajuste cruza un cambio de horario de verano.
 */
export function instanteEnZona(fecha: string, hora: string, zona: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha)
  const h = /^(\d{1,2}):(\d{2})$/.exec(hora)
  if (!m || !h) return null
  if (!zonaConocida(zona)) return null

  const deseado = Date.UTC(+m[1], +m[2] - 1, +m[3], +h[1], +h[2], 0, 0)

  let resultado = deseado - desfase(deseado, zona)
  resultado = deseado - desfase(resultado, zona)

  const d = new Date(resultado)
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

/**
 * Lo contrario: qué marca el reloj de pared de esa zona en ese instante.
 *
 * Hace falta para RELLENAR el formulario al editar. Sin esto, abrir una
 * convocatoria de «10:00 México» desde cualquier otro sitio enseñaría otra
 * hora en la casilla, y guardar sin tocar nada la movería.
 */
export function paredEnZona(
  iso: string,
  zona: string,
): { fecha: string; hora: string } | null {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return null
  if (!zonaConocida(zona)) return null

  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
    hour12: false,
  }).formatToParts(d)
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? ""
  const hh = String(Number(g("hour")) % 24).padStart(2, "0")

  return { fecha: `${g("year")}-${g("month")}-${g("day")}`, hora: `${hh}:${g("minute")}` }
}

/**
 * La misma hora, contada en varios sitios. Para enseñarla ANTES de publicar.
 *
 * Quien convoca escribe una hora y no tiene forma de saber qué le llega a
 * quien la lee desde Madrid. Enseñárselo mientras escribe es la única manera
 * de que se dé cuenta a tiempo de que son las cinco de la tarde.
 */
export function mismaHoraEn(
  iso: string,
  zonas: string[],
): Array<{ zona: string; nombre: string; cuando: string }> {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return []
  return zonas.flatMap((zona) => {
    if (!zonaConocida(zona)) return []
    const cuando = new Intl.DateTimeFormat("es-ES", {
      timeZone: zona, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(d)
    return [{ zona, nombre: nombreDeZona(zona), cuando }]
  })
}
