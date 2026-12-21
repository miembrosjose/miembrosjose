"use client"

// EL CALENDARIO DEL MES — la rejilla que convierte una lista de encuentros en
// algo que se lee de un vistazo.
//
// No pide nada al servidor: se dibuja con los encuentros que la pestaña ya ha
// cargado. Por eso un mes sin encuentros aparece vacío y lo dice, en vez de
// fingir que está cargando algo.
//
// LA SEMANA EMPIEZA EN LUNES. `Date.getDay()` cuenta desde el domingo, que es
// la convención de Estados Unidos; en español la semana empieza el lunes y ver
// el domingo a la izquierda desorienta. De ahí el `(dia + 6) % 7` que aparece
// dos veces aquí.
//
// LAS FECHAS SE AGRUPAN EN HORA LOCAL, no en UTC. Un encuentro a las 20:00 en
// Ecuador es la una de la madrugada del día siguiente en UTC: agrupando por
// UTC aparecería en la casilla equivocada para casi toda América.

import { useMemo, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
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

export function CalendarioMes({
  eventos,
  diaSel,
  onDia,
}: {
  eventos: EventoMinimo[]
  diaSel: string | null
  onDia: (dia: string | null) => void
}) {
  // Se abre en el mes del primer encuentro que haya, no siempre en el actual:
  // si lo próximo es en febrero, abrir en diciembre enseña una rejilla vacía y
  // obliga a buscar.
  const primerMes = useMemo(() => {
    const fechas = eventos
      .map((e) => new Date(e.starts_at))
      .filter((d) => !Number.isNaN(d.getTime()))
      .sort((a, b) => a.getTime() - b.getTime())
    const base = fechas[0] ?? new Date()
    return new Date(base.getFullYear(), base.getMonth(), 1)
  }, [eventos])

  const [mesManual, setMesManual] = useState<Date | null>(null)
  const mes = mesManual ?? primerMes

  // Cuántos encuentros cae cada día. Se recalcula solo cuando cambia la lista.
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

  const nombreMes = mes.toLocaleDateString("es-419", { month: "long", year: "numeric" })
  const enEsteMes = Array.from({ length: diasDelMes }, (_, i) =>
    porDia.get(claveDia(new Date(anio, numMes, i + 1))) || 0,
  ).reduce((a, b) => a + b, 0)

  const mover = (delta: number) => {
    setMesManual(new Date(anio, numMes + delta, 1))
    onDia(null)
  }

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
        {/* La primera letra en mayúscula: toLocaleDateString devuelve
            "diciembre de 2026" en minúscula. */}
        <h4 className={styles.mes} aria-live="polite">
          {nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1)}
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

      <div className={styles.rejilla} role="grid" aria-label={`Encuentros de ${nombreMes}`}>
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

      {enEsteMes === 0 ? (
        <p className={styles.pie}>No hay nada convocado en este mes.</p>
      ) : diaSel ? (
        <button type="button" onClick={() => onDia(null)} className={styles.quitarFiltro}>
          Ver todo el mes
        </button>
      ) : (
        <p className={styles.pie}>
          Pulsa un día con punto para ver solo sus encuentros.
        </p>
      )}
    </div>
  )
}
