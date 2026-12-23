// Conexión interna segura: el webhook del EMBUDO (otro Supabase) reenvía aquí
// los eventos de Stripe para activar/actualizar miembros en ESTA plataforma.
//
// Seguridad:
//  - POST únicamente. Autenticación por `Authorization: Bearer <EMBUDO_SYNC_SECRET>`.
//  - EMBUDO_SYNC_SECRET es un SECRETO de servidor (Cloudflare `wrangler secret put`),
//    nunca NEXT_PUBLIC_, nunca en el repo. Comparación en tiempo constante.
//  - Escribe con el service_role existente (getSupabaseAdmin) — solo server-side.
//
// Idempotencia: tabla public.member_sync_events (una fila por source_event_id).
// Orden de eventos: member_subscriptions.last_status_event_created_at.
//
// ── CAMPOS DESCONOCIDOS: SE IGNORAN, NUNCA RECHAZAN ───────────────────────
// La validación de abajo LEE las claves que conoce de un objeto suelto; no
// compara el aviso contra un esquema cerrado. Así que el embudo puede añadir
// campos nuevos y empezar a enviarlos antes de que esta plataforma los
// entienda: lo que sobra se ignora y la persona se activa igual.
//
// Es a propósito y conviene no cambiarlo. Si esto validara estrictamente, un
// campo nuevo en el embudo dejaría a todo el mundo fuera de la plataforma.
// Lo comprueba `scripts/probar-regalo.mjs`.
//
// Nunca se registran emails completos, Authorization ni secretos. Errores al
// cliente siempre genéricos.

import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { getSupabaseAdmin } from "@/lib/supabase/admin"
import { invitarAActivarCuenta } from "@/lib/activacion"
import {
  leerCamposDeRegalo,
  cambiosDeRegalo,
  esColumnaQueNoExiste,
  COLUMNAS_DE_REGALO,
  type CamposDeRegalo,
} from "./regalo"
import { estadoQueToca, avisoContradictorio } from "./estado"

const MAX_BODY_BYTES = 8 * 1024 // 8 KB — el payload es pequeño
const ACTIONS = new Set(["activate", "renew", "past_due", "cancel"] as const)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Action = "activate" | "renew" | "past_due" | "cancel"

// Respuesta JSON genérica (sin detalles internos).
function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status })
}

// Comparación en tiempo constante, sin dependencias de runtime (Node/workerd).
// Recorre siempre la longitud del secreto esperado para no filtrar por timing.
function safeEqual(provided: string, expected: string): boolean {
  const enc = new TextEncoder()
  const a = enc.encode(provided)
  const b = enc.encode(expected)
  let diff = a.length ^ b.length
  for (let i = 0; i < b.length; i++) {
    diff |= (a[i] ?? 0) ^ b[i]
  }
  return diff === 0
}

export async function POST(req: NextRequest) {
  // ── 1. Autenticación (antes de tocar el body o Supabase) ─────────────────
  const expected = process.env.EMBUDO_SYNC_SECRET
  if (!expected) {
    // Fail-closed: sin secreto configurado, nadie entra. No revelamos el motivo.
    console.error("[member-sync] stage=auth code=secret_not_configured")
    return json(401, { error: "unauthorized" })
  }
  const authHeader = req.headers.get("authorization") || ""
  const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : ""
  if (!provided || !safeEqual(provided, expected)) {
    return json(401, { error: "unauthorized" })
  }

  // ── 2. Límite de tamaño + parseo ─────────────────────────────────────────
  const declaredLen = Number(req.headers.get("content-length") || "0")
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
    return json(400, { error: "invalid_request" })
  }
  const raw = await req.text()
  if (raw.length > MAX_BODY_BYTES) {
    return json(400, { error: "invalid_request" })
  }
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return json(400, { error: "invalid_request" })
  }

  // ── 3. Validación ────────────────────────────────────────────────────────
  const action = payload.action as Action
  if (!ACTIONS.has(action)) return json(400, { error: "invalid_request" })

  const email = String(payload.email ?? "").trim().toLowerCase()
  if (!EMAIL_RE.test(email) || email.length > 320) {
    return json(400, { error: "invalid_request" })
  }

  const sourceEventId = String(payload.source_event_id ?? "").trim()
  if (!sourceEventId || sourceEventId.length > 255) {
    return json(400, { error: "invalid_request" })
  }

  const sourceEventType =
    payload.source_event_type != null ? String(payload.source_event_type).slice(0, 255) : null

  const rawCreatedAt = payload.source_event_created_at
  const eventCreatedAt =
    typeof rawCreatedAt === "number" && Number.isFinite(rawCreatedAt)
      ? Math.floor(rawCreatedAt)
      : null

  const subscriptionStatus =
    payload.subscription_status != null ? String(payload.subscription_status).slice(0, 64) : null

  const stripeCustomerId =
    payload.stripe_customer_id != null ? String(payload.stripe_customer_id).slice(0, 255) : null
  const stripeSubscriptionId =
    payload.stripe_subscription_id != null
      ? String(payload.stripe_subscription_id).slice(0, 255)
      : null

  let currentPeriodEnd: string | null = null
  if (payload.current_period_end != null) {
    const d = new Date(String(payload.current_period_end))
    if (!Number.isNaN(d.getTime())) currentPeriodEnd = d.toISOString()
  }

  // ── Cómo entró: regalo o pago ──────────────────────────────────────────
  // Campos opcionales. Si el aviso no los trae —como hoy—, esto devuelve
  // «el embudo no ha dicho nada» y no se escribe ninguna columna nueva.
  // Un valor con el tipo equivocado tampoco rechaza la petición: ver regalo.ts.
  const regalo = leerCamposDeRegalo(payload)

  const admin = getSupabaseAdmin()

  // ── 4. Idempotencia: reclamar el evento ──────────────────────────────────
  // INSERT 'processing'. Si choca (23505) → ya existe: revisamos su estado.
  let claimed = false
  const { data: claimRow, error: claimErr } = await admin
    .from("member_sync_events")
    .insert({
      source_event_id: sourceEventId,
      source_event_type: sourceEventType,
      action,
      processing_status: "processing",
    })
    .select("source_event_id")
    .maybeSingle()

  if (!claimErr && claimRow) {
    claimed = true
  } else if (claimErr && claimErr.code === "23505") {
    const { data: existing } = await admin
      .from("member_sync_events")
      .select("processing_status")
      .eq("source_event_id", sourceEventId)
      .maybeSingle()
    const st = existing?.processing_status
    if (st === "completed") {
      // Ya procesado → no repetir acciones.
      return json(200, { ok: true, duplicate: true })
    }
    if (st === "failed") {
      // Reintento seguro: reclamamos solo si sigue 'failed'.
      const { data: reclaimed } = await admin
        .from("member_sync_events")
        .update({ processing_status: "processing", error_at: null })
        .eq("source_event_id", sourceEventId)
        .eq("processing_status", "failed")
        .select("source_event_id")
        .maybeSingle()
      if (reclaimed) claimed = true
      else return json(409, { error: "processing" }) // otro proceso lo tomó
    } else {
      // 'processing' (u otro) → en curso, reintentable sin duplicar.
      return json(409, { error: "processing" })
    }
  } else {
    console.error("[member-sync] stage=claim code=db_error")
    return json(500, { error: "internal_error" })
  }

  if (!claimed) return json(500, { error: "internal_error" })

  // ── 5. Procesamiento ─────────────────────────────────────────────────────
  try {
    await applyMembership(admin, {
      action,
      email,
      eventCreatedAt,
      subscriptionStatus,
      stripeCustomerId,
      stripeSubscriptionId,
      currentPeriodEnd,
      regalo,
    })

    // La invitación se envía SOLO en 'activate' (aunque el evento de estado sea
    // más viejo que otro ya aplicado — el chequeo de invitación es independiente).
    if (action === "activate") {
      await ensureInvite(admin, email)
    }

    await admin
      .from("member_sync_events")
      .update({ processing_status: "completed", completed_at: new Date().toISOString() })
      .eq("source_event_id", sourceEventId)

    return json(200, { ok: true })
  } catch (e) {
    const code = e instanceof Error ? e.message.slice(0, 40) : "error"
    console.error(
      "[member-sync] stage=process action=%s type=%s code=%s",
      action,
      sourceEventType ?? "",
      code,
    )
    await admin
      .from("member_sync_events")
      .update({ processing_status: "failed", error_at: new Date().toISOString() })
      .eq("source_event_id", sourceEventId)
      .then(() => {}, () => {})
    return json(500, { error: "internal_error" })
  }
}

// ── Upsert de membresía con orden de eventos + unicidad case-insensitive ────
async function applyMembership(
  admin: ReturnType<typeof getSupabaseAdmin>,
  p: {
    action: Action
    email: string
    eventCreatedAt: number | null
    subscriptionStatus: string | null
    stripeCustomerId: string | null
    stripeSubscriptionId: string | null
    currentPeriodEnd: string | null
    regalo: CamposDeRegalo
  },
) {
  // El estado de la fila se decide en `estado.ts`, que explica por qué un
  // aviso puede contradecirse a sí mismo y por qué, cuando eso pasa, manda
  // Stripe. Aquí solo se registra que ocurrió — sin el correo — para que el
  // día que se repita se vea en los logs y no haya que esperar a que alguien
  // escriba diciendo que no puede entrar.
  const desiredStatus = estadoQueToca(p.action, p.subscriptionStatus)
  if (avisoContradictorio(p.action, p.subscriptionStatus)) {
    console.warn("[member-sync] stage=estado code=past_due_con_stripe_active — se respeta Stripe")
  }

  // El email ya viene normalizado a minúsculas y SIEMPRE se guarda así, por lo
  // que .eq() coincide; el índice UNIQUE sobre lower(email) es la garantía final.
  const { fila: existing, columnasDeRegalo } = await leerFila(admin, p.email)

  // ¿El evento entrante es igual o posterior al último de estado aplicado?
  const shouldApplyState = (last: number | null | undefined) =>
    last == null || p.eventCreatedAt == null || p.eventCreatedAt >= last

  const buildUpdates = () => {
    const u: Record<string, unknown> = {
      status: desiredStatus,
      updated_at: new Date().toISOString(),
    }
    // SIEMPRE, también cuando el aviso llega sin ello. Antes se escribía solo
    // si venía (`if (p.subscriptionStatus != null)`) y eso dejaba el valor de un
    // aviso ANTERIOR pegado a la fila. El 17-12-2026 una fila acabó diciendo
    // `status: past_due` junto a `subscription_status: active` sin que los dos
    // hubieran viajado nunca en el mismo sobre: el 'active' era un fósil de
    // días atrás. Parecía el caso contradictorio que `estado.ts` sabe resolver
    // y no lo era, así que no había forma de diagnosticarlo mirando la fila.
    //
    // Un null aquí significa «el último aviso no lo dijo», que es la verdad.
    // Un valor rancio significa algo que nadie ha afirmado nunca.
    u.subscription_status = p.subscriptionStatus
    if (p.eventCreatedAt != null) u.last_status_event_created_at = p.eventCreatedAt
    if (p.action === "activate" || p.action === "renew") {
      if (p.currentPeriodEnd != null) u.current_period_end = p.currentPeriodEnd
    }
    if (p.action === "activate") {
      if (p.stripeCustomerId != null) u.stripe_customer_id = p.stripeCustomerId
      if (p.stripeSubscriptionId != null) u.stripe_subscription_id = p.stripeSubscriptionId
    }
    // La etiqueta de cómo entró. Solo si la base de datos ya tiene las
    // columnas; si no, se escribe el resto y la etiqueta se pierde.
    if (columnasDeRegalo) Object.assign(u, cambiosDeRegalo(p.regalo, existing))
    return u
  }

  if (existing) {
    // Evento fuera de orden (más viejo) → no reemplazamos el estado actual.
    if (!shouldApplyState(existing.last_status_event_created_at)) return
    const error = await escribir(
      (fila) => admin.from("member_subscriptions").update(fila).eq("id", existing.id),
      buildUpdates(),
    )
    if (error) throw new Error(`update:${error.code || "err"}`)
    return
  }

  // No existe → insertar. Ante carrera 23505, re-buscar y actualizar.
  const insertRow: Record<string, unknown> = {
    email: p.email,
    status: desiredStatus,
    subscription_status: p.subscriptionStatus,
    current_period_end:
      p.action === "activate" || p.action === "renew" ? p.currentPeriodEnd : null,
    stripe_customer_id: p.action === "activate" ? p.stripeCustomerId : null,
    stripe_subscription_id: p.action === "activate" ? p.stripeSubscriptionId : null,
    last_status_event_created_at: p.eventCreatedAt,
  }
  if (columnasDeRegalo) Object.assign(insertRow, cambiosDeRegalo(p.regalo, null))

  const insErr = await escribir(
    (fila) => admin.from("member_subscriptions").insert(fila),
    insertRow,
  )
  if (!insErr) return

  if (insErr.code === "23505") {
    // Carrera: otra request insertó primero → re-buscar y actualizar con orden.
    const { data: raced } = await admin
      .from("member_subscriptions")
      .select("id, last_status_event_created_at")
      .eq("email", p.email)
      .maybeSingle()
    if (!raced) throw new Error("race_no_row")
    if (!shouldApplyState(raced.last_status_event_created_at)) return
    const error = await escribir(
      (fila) => admin.from("member_subscriptions").update(fila).eq("id", raced.id),
      buildUpdates(),
    )
    if (error) throw new Error(`update_race:${error.code || "err"}`)
    return
  }
  throw new Error(`insert:${insErr.code || "err"}`)
}

// ── La fila del miembro, con o sin las columnas de regalo ───────────────────
//
// Entre que se publica el código y que se corre la migración hay una ventana
// en la que las columnas nuevas no existen todavía. Si se pidieran a pelo, el
// SELECT fallaría y el miembro parecería no existir.
type FilaExistente = {
  id: string
  last_status_event_created_at: number | null
  tipo_acceso?: string | null
  pago_real_at?: string | null
}

async function leerFila(
  admin: ReturnType<typeof getSupabaseAdmin>,
  email: string,
): Promise<{ fila: FilaExistente | null; columnasDeRegalo: boolean }> {
  const { data, error } = await admin
    .from("member_subscriptions")
    .select("id, last_status_event_created_at, tipo_acceso, pago_real_at")
    .eq("email", email)
    .maybeSingle()

  if (!error) return { fila: (data as FilaExistente) ?? null, columnasDeRegalo: true }

  if (!esColumnaQueNoExiste(error)) {
    // Cualquier otro error se trata como antes de todo esto: se sigue como si
    // no hubiera fila. El INSERT de más abajo choca con 23505 y se recupera.
    return { fila: null, columnasDeRegalo: true }
  }

  // La migración no está aplicada. Se lee sin las columnas nuevas y se avisa
  // a quien escriba después de que no las incluya.
  console.error("[member-sync] stage=leer code=columnas_de_regalo_sin_migrar")
  const { data: basica } = await admin
    .from("member_subscriptions")
    .select("id, last_status_event_created_at")
    .eq("email", email)
    .maybeSingle()
  return { fila: (basica as FilaExistente) ?? null, columnasDeRegalo: false }
}

// ── Escribir sin que una columna que falta impida entrar ────────────────────
//
// Última red de seguridad del mismo problema: si pese a todo la escritura
// choca con una columna de regalo que no existe, se repite sin ellas. Se
// pierde la etiqueta —que es decorativa— y la persona entra, que es lo que
// no se puede perder.
async function escribir(
  ejecutar: (fila: Record<string, unknown>) => PromiseLike<{ error: { code?: string; message?: string } | null }>,
  fila: Record<string, unknown>,
): Promise<{ code?: string; message?: string } | null> {
  const { error } = await ejecutar(fila)
  if (!error) return null
  if (!esColumnaQueNoExiste(error)) return error

  console.error("[member-sync] stage=escribir code=columnas_de_regalo_sin_migrar")
  const sinRegalo: Record<string, unknown> = { ...fila }
  for (const c of COLUMNAS_DE_REGALO) delete sinRegalo[c]
  const { error: segundo } = await ejecutar(sinRegalo)
  return segundo ?? null
}

// ── Invitación (solo activate). Usuario ya existente = no-op correcto ───────
//
// ── POR QUÉ YA NO LA MANDA SUPABASE ───────────────────────────────────────
// Esto llamaba a `inviteUserByEmail`, que manda el correo de fábrica de
// Supabase. Ese correo trae un enlace que se GASTA nada más abrirlo, así que
// los escáneres de Gmail lo consumían antes que la persona y ella se
// encontraba con «este enlace ha expirado» en el primer intento. Además salía
// por un servidor limitado a dos correos por hora que falla callado.
//
// Ahora lo manda la plataforma por Resend, con un enlace que solo se gasta al
// pulsar un botón, y queda registrado. El porqué entero: lib/activacion.ts.
async function ensureInvite(_admin: ReturnType<typeof getSupabaseAdmin>, email: string) {
  const r = await invitarAActivarCuenta(email)

  // Ya tiene cuenta: la membresía queda activa y no se reenvía nada. Es el
  // caso normal de una renovación o de alguien que vuelve.
  if (r.estado === "ya_tiene_cuenta") return
  if (r.estado === "enviada") return

  // No salió. Se lanza para que el evento quede como `failed` y se pueda
  // reintentar reenviándolo desde Stripe: la persona ya tiene su cuenta
  // creada, lo que le falta es el correo.
  console.error("[member-sync] stage=invite estado=%s", r.estado)
  throw new Error(`invite:${r.estado}`)
}
