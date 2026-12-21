// GET /api/red/encuentros/<id>/ics  → el encuentro como archivo de calendario
//
// Devuelve un .ics, que es el formato que entienden todos los calendarios:
// iPhone, Android, Google, Outlook, Apple Calendar. El navegador lo descarga y
// el sistema operativo ofrece añadirlo.
//
// POR QUÉ ES UNA RUTA Y NO SE GENERA EN EL NAVEGADOR
// Podría armarse con un Blob en el cliente, pero entonces en iPhone se abre
// como texto plano en vez de ofrecer "Añadir al calendario": Safari necesita
// que la cabecera Content-Type venga del servidor diciendo text/calendar.
//
// PERMISOS
// Se usa el cliente de SESIÓN, así que la RLS decide qué encuentro se puede
// leer: un borrador ajeno no existe para quien no lo creó. El ENLACE de una
// transmisión sigue la misma regla que en el listado — solo a quien organiza,
// modera o ya confirmó que va. Un .ics es un archivo que se reenvía por
// WhatsApp sin pensarlo, y con el enlace dentro la convocatoria y el cupo
// dejarían de significar nada.

import { NextRequest, NextResponse } from "next/server"
import { getSupabaseServer } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/admin"
import { construirIcs, nombreArchivoIcs, finRazonable } from "@/lib/calendario/ics"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

const BASE =
  "id, created_by, titulo, descripcion, lugar, starts_at, ends_at, estado, updated_at, network_cities(name, admin1)"
const CAMPOS = BASE + ", modalidad, enlace, anfitrion"

type Fila = {
  id: number
  created_by: string
  titulo: string
  descripcion: string | null
  lugar: string | null
  starts_at: string
  ends_at: string | null
  estado: string
  updated_at: string | null
  network_cities: { name: string; admin1: string | null } | null
  modalidad?: string | null
  enlace?: string | null
  anfitrion?: string | null
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const supabase = await getSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })

  const id = Number((await ctx.params).id)
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Id inválido" }, { status: 400 })
  }

  // Reintento sin las columnas de encuentros_online.sql, igual que en el
  // listado: mientras esa migración no esté corrida, pedirlas hace fallar la
  // consulta entera.
  let r = await supabase.from("network_meetings").select(CAMPOS).eq("id", id).maybeSingle()
  if (r.error && /anfitrion|modalidad|enlace/i.test(r.error.message)) {
    r = await supabase.from("network_meetings").select(BASE).eq("id", id).maybeSingle()
  }
  if (r.error) {
    console.error("[/api/red/encuentros/ics]", r.error.message)
    return NextResponse.json({ error: "Database error" }, { status: 500 })
  }
  const f = r.data as unknown as Fila | null
  if (!f) return NextResponse.json({ error: "No existe ese encuentro" }, { status: 404 })

  // ¿Puede ver el enlace? Organiza, modera, o va.
  let puedeVerEnlace = f.created_by === user.id || isAdmin(user)
  if (!puedeVerEnlace) {
    const { data: mia } = await supabase
      .from("network_meeting_participants")
      .select("user_id")
      .eq("meeting_id", id)
      .eq("user_id", user.id)
      .maybeSingle()
    puedeVerEnlace = !!mia
  }

  const online = f.modalidad === "online"
  const inicio = new Date(f.starts_at)
  if (Number.isNaN(inicio.getTime())) {
    return NextResponse.json({ error: "Ese encuentro no tiene fecha válida" }, { status: 500 })
  }
  const enlace = online && puedeVerEnlace ? f.enlace || null : null

  // Dónde. Para un presencial, el sitio y la ciudad, que es lo que uno quiere
  // leer en la notificación del móvil. Para uno en línea, el enlace si se
  // tiene derecho a él: iPhone y Google lo vuelven un botón para entrar.
  const ciudad = f.network_cities
    ? [f.network_cities.name, f.network_cities.admin1].filter(Boolean).join(", ")
    : ""
  const lugar = online
    ? enlace || f.lugar || "En línea"
    : [f.lugar, ciudad].filter(Boolean).join(" · ")

  const ics = construirIcs({
    // Estable: el mismo encuentro añadido dos veces se actualiza en vez de
    // duplicarse. El dominio no tiene que existir, solo ser nuestro.
    uid: `encuentro-${f.id}@los144000`,
    titulo: f.titulo,
    // Si es en línea y quien lo pide todavía no tiene derecho al enlace, la
    // cita se guarda igual pero sin él. Dejarla muda sería peor: a la hora
    // señalada sonaría el aviso sin decir dónde ir.
    descripcion: [
      // El anfitrión va el primero: es lo que se lee en la notificación del
      // móvil cuando salta el aviso, y «con quién» ancla más que el tema.
      f.anfitrion ? `Con ${f.anfitrion}.` : "",
      f.descripcion || "",
      online && !enlace
        ? "El enlace aparece en Los 144000 → La Red → Encuentros en cuanto confirmes que vas."
        : "",
    ].filter(Boolean).join("\n\n"),
    lugar,
    url: enlace,
    inicio,
    fin: finRazonable(inicio, f.ends_at),
    cancelado: f.estado === "cancelado",
    // Cada guardado mueve updated_at; eso basta para que el calendario trate
    // el archivo como una versión más nueva de la misma cita.
    secuencia: f.updated_at ? Math.floor(new Date(f.updated_at).getTime() / 1000) % 2_000_000_000 : 0,
    avisoMinutos: 60,
  })

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nombreArchivoIcs(f.titulo, f.id)}"`,
      // Nunca se guarda en caché: lleva el enlace de la transmisión y depende
      // de quién lo pida.
      "Cache-Control": "private, no-store",
    },
  })
}
