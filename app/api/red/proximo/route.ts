// API — el próximo encuentro, para anunciarlo en la portada.
//
//   GET /api/red/proximo
//
// Devuelve como mucho TRES. La portada no es un calendario; es un anuncio, y
// quien quiera la lista entera va a La Red. Eran dos cuando esto se dibujaba
// como un cartel grande más una línea debajo; ahora son tres tarjetas iguales
// en fila, y con dos la fila quedaba coja.
//
// Devuelve también si quien mira ya confirmó, para que el botón de la tarjeta
// diga la verdad en vez de ofrecer apuntarse a quien ya está apuntado.
//
// Devuelve `{ encuentros: [] }` cuando no hay ninguno. La portada entonces no
// pinta la sección: mejor ausente que vacía, sobre todo ahora que la
// plataforma está empezando y una rejilla vacía dice que aquí no pasa nada.

import { NextResponse } from "next/server"
import { getSupabaseServer } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

type Ciudad = { name: string | null; admin1: string | null } | null

type Fila = {
  id: number
  titulo: string
  descripcion: string
  starts_at: string
  ends_at: string | null
  lugar: string
  cupo: number | null
  modalidad: string | null
  enlace: string | null
  /** Ausente mientras no se haya corrido encuentros_portada.sql. */
  portada?: string | null
  /** Ausente mientras no se haya corrido encuentros_anfitrion.sql. */
  anfitrion?: string | null
  country_code: string | null
  network_cities: Ciudad | Ciudad[]
}

export async function GET() {
  const supabase = await getSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 })

  const ahora = new Date().toISOString()

  // Dos juegos de campos. `portada` llega con encuentros_portada.sql; si esa
  // migración no está corrida, se pide sin ella y los encuentros se anuncian
  // igual, con su degradado. Antes aquí cualquier error devolvía la lista
  // vacía, así que una columna por crear hacía DESAPARECER la sección entera
  // de la portada — un SQL pendiente borraba el anuncio de los encuentros.
  const COMUNES = "id, titulo, descripcion, starts_at, ends_at, lugar, cupo, modalidad, enlace, country_code, network_cities(name, admin1)"
  const CON_TODO = COMUNES + ", portada, anfitrion"
  const CON_PORTADA = COMUNES + ", portada"
  const SIN_PORTADA = COMUNES

  const pedir = (campos: string) =>
    supabase
      .from("network_meetings")
      .select(campos)
      .eq("estado", "publicado")
      .gte("starts_at", ahora)
      .order("starts_at", { ascending: true })
      .limit(3)

  // Del más completo al más viejo, bajando un escalón por cada migración que
  // falte por correr. Un SQL recién desplegado no debe borrar el anuncio.
  let { data, error } = await pedir(CON_TODO)
  if (error && /anfitrion/i.test(error.message)) {
    ;({ data, error } = await pedir(CON_PORTADA))
  }
  if (error && /portada/i.test(error.message)) {
    ;({ data, error } = await pedir(SIN_PORTADA))
  }

  if (error) {
    // La columna `modalidad` puede no existir todavía si no se ha corrido la
    // migración. No es motivo para romper la portada: se devuelve vacío y la
    // sección simplemente no aparece.
    return NextResponse.json({ encuentros: [] })
  }

  const filas = (data ?? []) as unknown as Fila[]
  if (filas.length === 0) return NextResponse.json({ encuentros: [] })

  // Cuántos han confirmado en cada uno. Una sola consulta para los dos.
  const ids = filas.map((f) => f.id)
  const { data: participantes } = await supabase
    .from("network_meeting_participants")
    .select("meeting_id, user_id, estado")
    .in("meeting_id", ids)

  const conteo = new Map<number, number>()
  // Lo de quien mira, de la misma consulta: pedir aparte su propia fila sería
  // un viaje más al servidor para un dato que ya viene aquí.
  const mia = new Map<number, string>()
  for (const p of participantes ?? []) {
    conteo.set(p.meeting_id, (conteo.get(p.meeting_id) ?? 0) + 1)
    if (p.user_id === user.id && p.estado) mia.set(p.meeting_id, p.estado)
  }

  return NextResponse.json({
    encuentros: filas.map((f) => {
      // Supabase devuelve la relación como objeto o como array de uno según
      // cómo infiera la cardinalidad. Se normaliza aquí.
      const c = Array.isArray(f.network_cities) ? f.network_cities[0] : f.network_cities
      const online = f.modalidad === "online"
      return {
        id: f.id,
        titulo: f.titulo,
        descripcion: f.descripcion,
        empiezaEn: f.starts_at,
        terminaEn: f.ends_at,
        online,
        enlace: online ? f.enlace : null,
        // Para un online, el "dónde" es la plataforma; para un presencial, la
        // ciudad. Nunca un domicilio: eso no se guarda.
        donde: online
          ? (f.lugar || "En línea")
          : [c?.name, c?.admin1].filter(Boolean).join(", ") || f.lugar || "",
        cupo: f.cupo,
        // El banner. Sin él, la tarjeta dibuja su degradado como siempre.
        portada: f.portada ?? null,
        anfitrion: f.anfitrion ?? null,
        confirmados: conteo.get(f.id) ?? 0,
        miAsistencia: mia.get(f.id) ?? null,
      }
    }),
  })
}
