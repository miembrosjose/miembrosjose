// ═══════════════════════════════════════════════════════════════════════════
//  ¿ESTA SUSCRIPCIÓN DA ACCESO? · la prueba
// ═══════════════════════════════════════════════════════════════════════════
//
//   npm run probar:acceso-pagado
//
// POR QUÉ ESTA PRUEBA EXISTE
//   Esta función es ahora la ÚNICA que decide quién entra a /miembros, quién
//   puede oír los audios privados y quién sale en los listados de la Red. Un
//   error hacia un lado deja fuera a quien paga y nadie se entera hasta que
//   escribe; hacia el otro, deja dentro a quien ya no paga.
//
//   El caso que la motivó: 'past_due' con el periodo pagado por delante se
//   quedaba fuera, mientras que 'canceled' con el periodo pagado entraba. O
//   sea que darse de baja conservaba lo pagado y que te fallara un cobro del
//   mes siguiente lo perdía. Pasó dos veces con la misma persona, en
//   diciembre de 2026.
//
//   Lo que importa igual de comprobar es el otro lado: que cuando el periodo
//   se acaba, 'past_due' NO entra.

import { fileURLToPath, pathToFileURL } from "node:url"
import { dirname, join } from "node:path"

const aqui = dirname(fileURLToPath(import.meta.url))
const ruta = join(aqui, "..", "lib", "acceso-pagado.ts")
const { tieneAccesoPagado } = await import(pathToFileURL(ruta).href)

const AHORA = Date.parse("2026-12-22T12:00:00Z")
const MANANA = "2027-01-09T00:00:00Z"
const AYER = "2026-12-21T00:00:00Z"

let pasadas = 0
let fallos = 0

function esperar(que, status, fin, esperado) {
  const obtenido = tieneAccesoPagado(status, fin, AHORA)
  if (obtenido === esperado) {
    pasadas++
  } else {
    fallos++
    console.error(`  ✗ ${que}\n      esperado: ${esperado}\n      obtenido: ${obtenido}`)
  }
}

console.log("\n── Activa: entra pase lo que pase con la fecha ──")
esperar("active con periodo vivo", "active", MANANA, true)
esperar("active con periodo acabado", "active", AYER, true)
esperar("active sin fecha ninguna", "active", null, true)

console.log("\n── Atrasada: entra SOLO si queda pagado (el cambio) ──")
esperar("past_due con periodo vivo → ENTRA", "past_due", MANANA, true)
esperar("past_due con periodo acabado → fuera", "past_due", AYER, false)
esperar("past_due sin fecha → fuera", "past_due", null, false)

console.log("\n── Cancelada: como siempre ──")
esperar("canceled con periodo vivo", "canceled", MANANA, true)
esperar("canceled con periodo acabado", "canceled", AYER, false)

console.log("\n── Los que nunca llegaron a pagar: ni con fecha futura ──")
esperar("inactive con fecha futura", "inactive", MANANA, false)
esperar("pending con fecha futura", "pending", MANANA, false)
esperar("unpaid con fecha futura", "unpaid", MANANA, false)
esperar("sin estado", null, MANANA, false)
esperar("sin fila ninguna", undefined, undefined, false)

console.log("\n── Basura que no debe tumbar nada ──")
esperar("fecha ilegible con past_due", "past_due", "cualquier cosa", false)
esperar("fecha ilegible con canceled", "canceled", "", false)
esperar("estado con mayúsculas no cuela", "ACTIVE", MANANA, false)

console.log("\n── El límite exacto ──")
esperar("acaba justo ahora → fuera", "past_due", new Date(AHORA).toISOString(), false)
esperar("acaba un segundo después → entra", "past_due", new Date(AHORA + 1000).toISOString(), true)

console.log("\n── Acepta Date además de texto ──")
esperar("Date con periodo vivo", "past_due", new Date(AHORA + 86400000), true)

console.log(`\n${fallos === 0 ? "✓" : "✗"} ${pasadas} pasadas, ${fallos} fallos\n`)
process.exit(fallos === 0 ? 0 : 1)
