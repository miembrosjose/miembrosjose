// ¿ESTA SUSCRIPCIÓN DA ACCESO AHORA MISMO? · una sola respuesta, un solo sitio
//
// La regla vivía copiada en tres archivos: la puerta de /miembros
// (app/miembros/_lib/auth-server.ts), el permiso de los audios privados
// (lib/membership.ts) y quién sale en los listados de la Red (lib/membresia.ts).
// Copiada quiere decir que se desincronizan, y la cabecera de membresia.ts ya
// cuenta que eso pasó con la comprobación de Telegram: tres copias, tres
// comportamientos distintos. Aquí está una vez.
//
// ── LA REGLA ──────────────────────────────────────────────────────────────
// Entra quien tiene la suscripción 'active'. Y entra también quien tiene
// 'canceled' o 'past_due' CON PERIODO PAGADO POR DELANTE.
//
// ── POR QUÉ 'past_due' TAMBIÉN, DESDE EL 22-12-2026 ───────────────────────
// Antes 'canceled' con periodo vivo entraba y 'past_due' con periodo vivo no.
// Eso dejaba fuera a quien se había dado de alta, había pagado el mes, y
// simplemente tenía un cobro del mes SIGUIENTE que no había salido todavía:
// perdía en el acto un mes que ya estaba pagado. Quien se daba de baja, en
// cambio, lo conservaba hasta el final. Al revés de como debería ser.
//
// Pasó de verdad, dos veces, con la misma persona (13 y 21 de diciembre de
// 2026) — y la consulta que lo midió sacó ocho filas en 'past_due' con el
// periodo vivo el mismo día. No era un caso raro: era la regla.
//
// Lo que NO cambia: en cuanto se acaba el periodo pagado, fuera. 'past_due'
// no es una puerta abierta, es el derecho a terminar lo que ya se pagó.
//
// ── LO QUE SIGUE DECIDIENDO ESTO EN OTRO SITIO ────────────────────────────
// El acceso al grupo de Telegram vive en Edge Functions
// (supabase/functions/_shared/acceso.ts) y mira `subscription_status`, el valor
// que manda Stripe, no `status`. Es otro mecanismo y ya era más permisivo:
// deja pasar active, trialing y canceled. No se toca desde aquí.

/**
 * @param status          `member_subscriptions.status` — lo que escribe el embudo.
 * @param finDePeriodo    `current_period_end`, hasta cuándo está pagado.
 * @param ahora           Inyectable para poder probarlo sin depender del reloj.
 */
export function tieneAccesoPagado(
  status: string | null | undefined,
  finDePeriodo: string | Date | null | undefined,
  ahora: number = Date.now(),
): boolean {
  if (status === "active") return true
  // Cualquier otro estado necesita periodo pagado por delante. 'inactive',
  // 'pending' y una fila que no existe no entran ni con fecha futura: nunca
  // llegaron a pagar nada.
  if (status !== "canceled" && status !== "past_due") return false

  if (!finDePeriodo) return false
  const fin = finDePeriodo instanceof Date
    ? finDePeriodo.getTime()
    : new Date(finDePeriodo).getTime()

  return Number.isFinite(fin) && fin > ahora
}
