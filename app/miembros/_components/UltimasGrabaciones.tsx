"use client"

// ÚLTIMOS ENCUENTROS DE LA RED — las tres grabaciones más recientes, en la
// portada.
//
// ── POR QUÉ ESTÁN AQUÍ Y NO SOLO EN LA RED ────────────────────────────────
// El archivo entero vive en La Red, y ahí seguirá: esto no lo sustituye. Lo
// que resuelve es otra cosa. Una grabación vale sobre todo los días
// siguientes a la reunión, que es justo cuando quien no pudo ir se acuerda de
// que la hubo. Si para encontrarla hay que saber que existe una pestaña y
// entrar en ella, esa persona no la ve.
//
// Tres y no más: esto es un recordatorio, no el archivo. Quien quiera el
// archivo tiene el botón de la cabecera.
//
// ── SE DIBUJA SOLO SI HAY ALGO ────────────────────────────────────────────
// Sin grabaciones no aparece nada: ni el título, ni un hueco, ni un aviso de
// que algún día habrá. Mientras carga tampoco reserva sitio, porque un
// esqueleto gris que casi siempre acaba vacío es peor que la nada.

import Link from "next/link"
import { CalendarDays, Play, Video } from "lucide-react"
import { useGrabaciones } from "../_lib/use-grabaciones"
import s from "./ultimas-grabaciones.module.css"

/** Cuántas caben en una fila sin que la portada se convierta en el archivo. */
const CUANTAS = 3

/**
 * La fecha de una grabación es un día del calendario, no un instante: en la
 * base viene como `2026-12-27`, sin hora.
 *
 * `new Date("2026-12-27")` NO es el 27 a secas: es la medianoche en UTC. En
 * México, seis horas por detrás, esa medianoche cae a las seis de la tarde
 * del 26, y la tarjeta anunciaba el día anterior al que ocurrió el encuentro.
 * Pasaba en todas, no solo en la última.
 *
 * Anclarla al mediodía la deja en el día correcto en cualquier huso del
 * mundo, que es lo mismo que ya hacía la lista de La Red.
 */
function fechaCorta(iso: string): string {
  try {
    const d = new Date(`${iso}T12:00:00`)
    if (Number.isNaN(d.getTime())) return ""
    return d.toLocaleDateString("es-419", { day: "numeric", month: "short" })
  } catch { return "" }
}

export function UltimasGrabaciones({ onVerTodas }: { onVerTodas?: () => void }) {
  const { grabaciones, cargando } = useGrabaciones()

  if (cargando || grabaciones.length === 0) return null

  const ultimas = grabaciones.slice(0, CUANTAS)

  return (
    <section className={s.bloque}>
      <header className={s.cabecera}>
        <h2 className={s.titulo}>
          <span className={s.raya} aria-hidden />
          <span className={s.acento}>Últimos encuentros</span> de la Red
        </h2>
        {onVerTodas && (
          <button type="button" className={s.verTodas} onClick={onVerTodas}>
            <Video size={15} aria-hidden />
            Ver grabaciones
          </button>
        )}
      </header>

      <ul className={s.rejilla}>
        {ultimas.map((g) => (
          <li key={g.id} className={s.tarjeta}>
            <Link
              href={`/miembros/encuentro/${g.id}`}
              className={s.abrir}
              aria-label={`Ver «${g.titulo}»`}
            >
              <span className={s.lienzo}>
                {g.miniatura ? (
                  /* Imagen de otro dominio y de tamaño desconocido: va con
                     <img> normal y no con el componente de Next, que exigiría
                     declarar el dominio de VTurb en la configuración y
                     rompería el despliegue el día que lo cambien. Es la misma
                     decisión que en GrabacionesRed. */
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={g.miniatura}
                    alt=""
                    className={s.miniatura}
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <span className={s.sinMiniatura} aria-hidden />
                )}
                <span className={s.play} aria-hidden>
                  <Play size={18} fill="currentColor" />
                </span>
                {/* Quién la sostuvo, sobre la imagen. La miniatura de VTurb
                    suele llevar el nombre quemado en el propio vídeo, pero eso
                    es un fotograma: no se puede buscar, no se puede filtrar y
                    cambia el día que se cambia la portada. */}
                {g.anfitrion && (
                  <span className={s.anfitrion}>Con {g.anfitrion}</span>
                )}
              </span>

              <span className={s.cuerpo}>
                <span className={s.tarjetaTitulo}>{g.titulo}</span>
                <span className={s.meta}>
                  <CalendarDays size={13} aria-hidden />
                  {fechaCorta(g.fecha)}
                </span>
                {/* Dos líneas y corte. Sin esto la tarjeta era un título y una
                    fecha flotando sobre un hueco: no decía de qué iba el
                    encuentro, que es lo único que hace falta para decidir si se
                    abre. */}
                {g.descripcion?.trim() && (
                  <span className={s.resumen}>{g.descripcion}</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
