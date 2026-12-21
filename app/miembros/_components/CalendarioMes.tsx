"use client"

// EL CALENDARIO DEL MES — la rejilla, y el único control del tiempo que hay.
//
// Antes esta rejilla convivía con un interruptor de «Próximos / Ya ocurridos»,
// y eran dos formas de decir cuándo peleando entre sí: con «Próximos» puesto,
// retroceder un mes enseñaba la rejilla vacía aunque ese mes SÍ hubiera tenido
// encuentros. Mentía. Ahora el mes que se está mirando es lo que manda, y la
// pestaña pide al servidor justo ese mes.
//
// El mes vive FUERA de este componente, en quien lo usa: es él quien tiene que
// pedir los datos cuando cambia, así que no puede enterarse después.
//
// LA SEMANA EMPIEZA EN LUNES. `Date.getDay()` cuenta desde el domingo, que es
// la convención de Estados Unidos; en español la semana empieza el lunes y ver
// el domingo a la izquierda desorienta. De ahí el `(dia + 6) % 7`.
//
// LAS FECHAS SE AGRUPAN EN HORA LOCAL, no en UTC. Un encuentro a las 20:00 en
// Ecuador es la una de la madrugada del día siguiente en UTC: agrupando por
// UTC caería en la casilla equivocada para casi toda América.

import { useMemo } from "react"
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react"
import styles from "./calendario-mes.module.css"

type EventoMinimo = {
  id: number
  starts_at: string
  estado?: string
  modalidad?: string
}

const DIAS = ["L", "M", "X", "J", "V", "S", "D"]

/** AAAA-MM-DD en hora local. La clave con la que se agrupa todo aquí. */
export function claveDia(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** El primer instante de ese mes, en hora local. */
export function primeroDelMes(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

/** El primer instante del mes SIGUIENTE. Se usa como tope abierto. */
export function primeroDelSiguiente(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 1)
}

/** «febrero de 2027», con la inicial en mayúscula. */
export function nombreDelMes(d: Date): string {
  const t = d.toLocaleDateString("es-419", { month: "long", year: "numeric" })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Solo el nombre del mes, para los botones de salto: «Ir a febrero». */
function soloMes(d: Date): string {
  return d.toLocaleDateString("es-419", { month: "long" })
}

export function CalendarioMes({
  mes,
  onMes,
  eventos,
  diaSel,
  onDia,
  cargando,
  siguiente,
  anterior,
}: {
  /** Primer día del mes que se está mirando. */
  mes: Date
  onMes: (nuevo: Date) => void
  /** Los encuentros DE ESE MES, ya cargados. */
  eventos: EventoMinimo[]
  diaSel: string | null
  onDia: (dia: string | null) => void
  cargando?: boolean
  /** Cuándo es el encuentro más cercano por delante del mes, si hay alguno. */
  siguiente?: string | null
  /** Y por detrás. */
  anterior?: string | null
}) {
  // Cuántos encuentros cae cada día.
  const porDia = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of eventos) {
      const d = new Date(e.starts_at)
      if (Number.isNaN(d.getTime())) continue
      const k = claveDia(d)
      m.set(k, (m.get(k) || 0) + 1)
    }
    return m
  }, [eventos])

  const anio = mes.getFullYear()
  const numMes = mes.getMonth()
  const diasDelMes = new Date(anio, numMes + 1, 0).getDate()
  const huecoInicial = (new Date(anio, numMes, 1).getDay() + 6) % 7
  const hoy = claveDia(new Date())

  const mover = (delta: number) => {
    onMes(new Date(anio, numMes + delta, 1))
    onDia(null)
  }

  const saltarA = (iso: string) => {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return
    onMes(primeroDelMes(d))
    onDia(null)
  }

  const fechaSiguiente = siguiente ? new Date(siguiente) : null
  const fechaAnterior = anterior ? new Date(anterior) : null

  return (
    <div className={styles.cal}>
      <div className={styles.cabecera}>
        <button
          type="button"
          onClick={() => mover(-1)}
          className={styles.flecha}
          aria-label="Mes anterior"
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <h4 className={styles.mes} aria-live="polite">
          {nombreDelMes(mes)}
          {cargando && <Loader2 size={13} className={styles.gira} aria-hidden />}
        </h4>
        <button
          type="button"
          onClick={() => mover(1)}
          className={styles.flecha}
          aria-label="Mes siguiente"
        >
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>

      <div className={styles.semana} aria-hidden>
        {DIAS.map((d, i) => (
          <span key={`${d}${i}`} className={styles.diaSemana}>{d}</span>
        ))}
      </div>

      <div className={styles.rejilla} role="grid" aria-label={`Encuentros de ${nombreDelMes(mes)}`}>
        {Array.from({ length: huecoInicial }, (_, i) => (
          <span key={`hueco${i}`} className={styles.hueco} aria-hidden />
        ))}
        {Array.from({ length: diasDelMes }, (_, i) => {
          const num = i + 1
          const k = claveDia(new Date(anio, numMes, num))
          const cuantos = porDia.get(k) || 0
          const elegido = diaSel === k
          return (
            <button
              key={k}
              type="button"
              role="gridcell"
              // Un día sin nada no es un botón que hace nada: está apagado, y
              // así el teclado no se pasea por 31 casillas inertes.
              disabled={cuantos === 0}
              aria-pressed={elegido}
              aria-label={
                cuantos === 0
                  ? `${num}, sin encuentros`
                  : `${num}, ${cuantos === 1 ? "un encuentro" : `${cuantos} encuentros`}`
              }
              onClick={() => onDia(elegido ? null : k)}
              className={[
                styles.dia,
                cuantos > 0 ? styles.conEventos : "",
                elegido ? styles.diaElegido : "",
                k === hoy ? styles.diaHoy : "",
              ].filter(Boolean).join(" ")}
            >
              <span className={styles.numero}>{num}</span>
              {cuantos > 0 && (
                <span className={styles.puntos} aria-hidden>
                  {Array.from({ length: Math.min(cuantos, 3) }, (_, p) => (
                    <span key={p} className={styles.punto} />
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Un mes vacío no puede ser un callejón sin salida: se dice que no hay
          nada y se ofrece saltar a donde sí lo hay, en vez de dejar a la gente
          pulsando la flecha a ciegas mes tras mes. */}
      {eventos.length === 0 && !cargando ? (
        <div className={styles.vacioMes}>
          <p className={styles.pie}>Nada en {soloMes(mes)}.</p>
          {(fechaAnterior || fechaSiguiente) && (
            <div className={styles.saltos}>
              {fechaAnterior && (
                <button type="button" onClick={() => saltarA(anterior!)} className={styles.salto}>
                  ← {nombreDelMes(fechaAnterior)}
                </button>
              )}
              {fechaSiguiente && (
                <button type="button" onClick={() => saltarA(siguiente!)} className={styles.salto}>
                  {nombreDelMes(fechaSiguiente)} →
                </button>
              )}
            </div>
          )}
        </div>
      ) : diaSel ? (
        <button type="button" onClick={() => onDia(null)} className={styles.quitarFiltro}>
          Ver el mes entero
        </button>
      ) : (
        <p className={styles.pie}>Pulsa un día con punto para ver solo ese día.</p>
      )}
    </div>
  )
}
