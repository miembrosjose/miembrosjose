// ═══════════════════════════════════════════════════════════════════════════
//  QUÉ ESTADO LE TOCA A LA FILA · la prueba
// ═══════════════════════════════════════════════════════════════════════════
//
//   npm run probar:estado
//
// POR QUÉ ESTA PRUEBA EXISTE
//   Esta función decide lo único que mira la puerta de /miembros. Si se
//   equivoca hacia un lado, alguien que paga no entra —y no se entera nadie
//   hasta que escribe—. Si se equivoca hacia el otro, entra quien debe
//   dinero.
//
//   El 12-12-2026 se equivocó hacia el primero: un aviso con la factura
//   caída y la suscripción viva en Stripe dejó fuera a una miembro con el
//   periodo pagado hasta enero. Lo que se comprueba aquí es que ese caso
//   ahora respeta a Stripe, Y —lo que importa igual— que las otras siete
//   filas de aquel mismo día siguen sin entrar.

import { fileURLToPath, pathToFileURL } from "node:url"
import { dirname, join } from "node:path"

const aqui = dirname(fileURLToPath(import.meta.url))
const ruta = join(aqui, "..", "app", "api", "internal", "member-sync", "estado.ts")
const { estadoQueToca, avisoContradictorio } = await import(pathToFileURL(ruta).href)

let pasadas = 0
let fallos = 0

function esperar(que, accion, stripe, esperado) {
  const obtenido = estadoQueToca(accion, stripe)
  if (obtenido === esperado) {
    pasadas++
  } else {
    fallos++
    console.error(`  ✗ ${que}\n      esperado: ${esperado}\n      obtenido: ${obtenido}`)
  }
}

console.log("\n── Lo de siempre: acción y Stripe de acuerdo ──")
esperar("activate + active → entra", "activate", "active", "active")
esperar("renew + active → entra", "renew", "active", "active")
esperar("past_due + past_due → fuera", "past_due", "past_due", "past_due")
esperar("cancel + canceled → fuera", "cancel", "canceled", "canceled")

console.log("── El caso del 12-12-2026: el aviso se contradice ──")
esperar("past_due + active → MANDA STRIPE, entra", "past_due", "active", "active")

console.log("── Y lo que NO puede abrir la puerta ──")
esperar("past_due sin estado de Stripe → fuera", "past_due", null, "past_due")
esperar("past_due + undefined → fuera", "past_due", undefined, "past_due")
esperar("past_due + unpaid → fuera", "past_due", "unpaid", "past_due")
esperar("past_due + incomplete → fuera", "past_due", "incomplete", "past_due")
esperar("past_due + trialing → fuera (hoy no se contempla)", "past_due", "trialing", "past_due")
esperar("past_due + 'ACTIVE' en mayúsculas → fuera", "past_due", "ACTIVE", "past_due")
esperar("past_due + ' active ' con espacios → fuera", "past_due", " active ", "past_due")
esperar("past_due + 'activo' en español → fuera", "past_due", "activo", "past_due")

console.log("── Un cancel NO se salva por lo que diga Stripe ──")
esperar("cancel + active → fuera igual", "cancel", "active", "canceled")
esperar("cancel + null → fuera", "cancel", null, "canceled")

console.log("── Y la contradicción se reconoce por su nombre ──")
const casosDeContradiccion = [
  [["past_due", "active"], true],
  [["past_due", "past_due"], false],
  [["past_due", null], false],
  [["activate", "active"], false],
  [["cancel", "active"], false],
]
for (const [[accion, stripe], esperado] of casosDeContradiccion) {
  const obtenido = avisoContradictorio(accion, stripe)
  if (obtenido === esperado) {
    pasadas++
  } else {
    fallos++
    console.error(`  ✗ avisoContradictorio(${accion}, ${stripe}) → ${obtenido}, esperaba ${esperado}`)
  }
}

console.log(`\n${fallos === 0 ? "✓" : "✗"} ${pasadas} pasadas, ${fallos} fallos\n`)
process.exit(fallos === 0 ? 0 : 1)
