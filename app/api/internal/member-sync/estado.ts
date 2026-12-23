// ═══════════════════════════════════════════════════════════════════════════
//  QUÉ ESTADO LE TOCA A LA FILA · la decisión, a solas
// ═══════════════════════════════════════════════════════════════════════════
//
// Esto decide lo único que mira la puerta: `member_subscriptions.status`.
// Vive aparte de `route.ts` porque es la regla de acceso y conviene poder
// leerla entera de una vez y probarla sin levantar nada (`probar:estado`).
//
// ── EL AVISO PUEDE CONTRADECIRSE A SÍ MISMO ───────────────────────────────
// Cada aviso del embudo trae DOS cosas que hablan del mismo miembro:
//
//   · `action`              — lo que el embudo concluye mirando la FACTURA.
//   · `subscription_status` — lo que Stripe dice de la SUSCRIPCIÓN.
//
// Normalmente coinciden. El 12-12-2026 no coincidieron: llegó un aviso con
// `action: "past_due"` y `subscription_status: "active"`. El embudo vio una
// factura caída; Stripe tenía la suscripción por buena. La plataforma hizo
// caso a la primera y dejó fuera a una miembro con el periodo pagado hasta
// el 9 de enero. Vio «Actualiza tu método de pago» sin deber nada, y lo
// supimos porque escribió.
//
// La regla, desde aquí: cuando en el MISMO sobre Stripe dice 'active', no
// se cierra la puerta. Stripe es quien cobra; su palabra sobre si una
// suscripción está viva pesa más que la deducción del embudo.
//
// ── LO QUE ESTE GUARDIA NO PUEDE VER ──────────────────────────────────────
// Solo compara lo que viene DENTRO DEL MISMO SOBRE. Si el embudo manda
// `past_due` y no adjunta `subscription_status`, aquí llega un null, no hay
// nada que comparar y la fila se va a 'past_due'. Pasó el 17-12-2026, a la
// misma persona del 12-12 y con este guardia ya desplegado.
//
// Eso dejó de dejar a nadie fuera el 23-12-2026: la puerta ya no mira solo
// `status`, sino también si el periodo pagado sigue vivo (`lib/acceso-pagado.ts`).
// Este guardia sigue siendo útil —evita escribir un 'past_due' que Stripe
// desmiente—, pero ya no es lo único que separa a una miembro de la puerta.
//
// ── Y LO QUE ESTO NO HACE ─────────────────────────────────────────────────
// No le abre la puerta a nadie que deba dinero. El mismo día había otras
// siete filas en 'past_due' y en todas Stripe decía 'past_due' también:
// ninguna entra por aquí. Tampoco toca 'cancel' ni inventa un periodo —
// quien no tenga fila sigue sin tenerla, y el fin de periodo lo siguen
// escribiendo solo 'activate' y 'renew'.
//
// Solo se respeta el 'active' literal de Stripe. 'trialing', 'unpaid' o
// cualquier otro no sirven: si algún día hay que contemplarlos, se decide
// entonces y se escribe aquí, no se cuela por un `includes`.

export type Accion = "activate" | "renew" | "past_due" | "cancel"
export type EstadoDeFila = "active" | "past_due" | "canceled"

/** Lo que Stripe llama 'active' y nadie más. */
const STRIPE_LA_DA_POR_VIVA = "active"

/**
 * ¿El aviso se contradice? `action` dice que está atrasada y Stripe, en el
 * mismo aviso, dice que la suscripción está activa.
 */
export function avisoContradictorio(
  accion: Accion,
  subscriptionStatus: string | null | undefined,
): boolean {
  return accion === "past_due" && subscriptionStatus === STRIPE_LA_DA_POR_VIVA
}

/**
 * El estado que se guarda en la fila. `subscriptionStatus` es lo que venía
 * en el aviso; null cuando el embudo no lo mandó (entonces manda `accion`).
 */
export function estadoQueToca(
  accion: Accion,
  subscriptionStatus: string | null | undefined,
): EstadoDeFila {
  if (accion === "activate" || accion === "renew") return "active"
  if (accion === "past_due") {
    return avisoContradictorio(accion, subscriptionStatus) ? "active" : "past_due"
  }
  return "canceled"
}
