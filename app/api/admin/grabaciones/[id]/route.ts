// PATCH  /api/admin/grabaciones/<id>  → editar
// DELETE /api/admin/grabaciones/<id>  → borrar
//
// ── EDICIÓN PARCIAL ───────────────────────────────────────────────────────
// Solo se escribe lo que llega. Cambiar el título no debería poder vaciar la
// descripción, y con un cuerpo completo en cada guardado eso pasa en cuanto
// una pantalla se olvida de reenviar un campo.
//
// ── SI CAMBIA EL CÓDIGO, SE VUELVE A MIRAR TODO ───────────────────────────
// El código de VTurb es la fuente de la cuenta, del reproductor y de la
// miniatura. Si se sustituye, los tres se recalculan y la miniatura se vuelve
// a comprobar. Guardar el código nuevo dejando la miniatura del vídeo viejo
// es justo el error que no se nota: la tarjeta sigue enseñando una imagen
// plausible de otro vídeo.

import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getSupabaseServer } from "@/lib/supabase/server"
import { leerVturb, miniaturaExiste } from "@/lib/red/vturb"
import { portadaAceptable, portadaTrasCambiarVideo } from "@/lib/red/portada"
import { normalizarFecha, problemaConLosCampos } from "@/lib/red/grabaciones"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  const { id } = await ctx.params
  const numero = Number(id)
  if (!Number.isInteger(numero)) {
    return NextResponse.json({ error: "Identificador inválido" }, { status: 400 })
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const problema = problemaConLosCampos(body)
  if (problema) return NextResponse.json({ error: problema }, { status: 400 })

  const parche: Record<string, unknown> = {}
  let previsualizacion: {
    encontrada: boolean
    url: string | null
    origen: "codigo" | "deducida" | "propia"
  } | null = null

  // ── LA PORTADA ELEGIDA A MANO ───────────────────────────────────────
  const base = process.env.R2_PUBLIC_URL || ""
  let propia: string | null = null
  if (body.portada !== undefined && body.portada !== null && body.portada !== "") {
    if (!portadaAceptable(body.portada, base)) {
      return NextResponse.json(
        { error: "Esa portada no sale del almacén de la plataforma." },
        { status: 400 },
      )
    }
    propia = body.portada
    parche.miniatura = propia
    previsualizacion = { encontrada: true, url: propia, origen: "propia" }
  }

  if (typeof body.titulo === "string") parche.titulo = body.titulo.trim()
  // Vacío lo deja a null: quitarle el anfitrión a una grabación es una
  // decisión, no un olvido, y tiene que poder hacerse.
  if (typeof body.anfitrion === "string") {
    const a = body.anfitrion.trim().slice(0, 120)
    parche.anfitrion = a || null
  }
  if (typeof body.descripcion === "string") {
    parche.descripcion = body.descripcion.trim()
  }
  if (body.estado === "borrador" || body.estado === "publicado") {
    parche.estado = body.estado
  }
  if (body.sort_order !== undefined) {
    const n = Number(body.sort_order)
    if (!Number.isInteger(n)) {
      return NextResponse.json({ error: "El orden tiene que ser un número entero." }, { status: 400 })
    }
    parche.sort_order = n
  }
  if (body.fecha !== undefined) {
    const f = normalizarFecha(body.fecha)
    // `null` aquí significa «me mandaste vacío»: la fecha no se borra, porque
    // la columna no la admite nula y el archivo se ordena por ella.
    if (f && f !== "invalida") parche.fecha = f
  }

  if (typeof body.embed === "string" && body.embed.trim()) {
    const lectura = leerVturb(body.embed)
    if (!lectura.ok) {
      return NextResponse.json({ error: lectura.motivo }, { status: 400 })
    }
    const g = lectura.grabacion
    parche.embed = g.embed
    parche.cuenta_id = g.cuentaId
    parche.player_id = g.playerId

    if (propia) {
      // Se mandaron las dos cosas en el mismo guardado: manda la elegida.
      previsualizacion = { encontrada: true, url: propia, origen: "propia" }
    } else {
      // ── POR QUÉ HAY QUE LEER LA QUE YA HABÍA ──────────────────────────
      // Cambiar el código de VTurb recalcula la portada, y eso está bien
      // mientras la ponga VTurb. Pero si alguien eligió un fotograma a
      // mano, corregir aquí una errata se la borraría, y nadie
      // relacionaría una cosa con la otra.
      const previa = await (await getSupabaseServer())
        .from("network_recordings")
        .select("miniatura")
        .eq("id", numero)
        .maybeSingle()
      const actual = (previa.data?.miniatura as string | null) ?? null

      const hay = await miniaturaExiste(g.miniatura)
      const queda = portadaTrasCambiarVideo(actual, hay ? g.miniatura : null)
      parche.miniatura = queda
      previsualizacion = {
        encontrada: queda !== null,
        url: queda,
        origen: queda && queda === actual && queda !== g.miniatura
          ? "propia"
          : g.miniaturaDelCodigo ? "codigo" : "deducida",
      }
    }
  }

  if (Object.keys(parche).length === 0) {
    return NextResponse.json({ error: "No has cambiado nada." }, { status: 400 })
  }

  const supabase = await getSupabaseServer()
  const { data, error } = await supabase
    .from("network_recordings")
    .update(parche)
    .eq("id", numero)
    .select()
    .single()

  if (error) {
    // El mensaje crudo de Postgres —«column … does not exist»— manda a buscar
    // el fallo en el panel, que está bien. El problema es que falta correr un
    // SQL, y eso se dice con esas palabras.
    if (/anfitrion/i.test(error.message)) {
      return NextResponse.json(
        {
          error:
            "Falta la columna del anfitrión en la base de datos. Corre " +
            "docs/sql/grabaciones_anfitrion.sql, o deja ese campo vacío.",
        },
        { status: 409 },
      )
    }
    console.error("[admin/grabaciones PATCH]", error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (!data) {
    return NextResponse.json({ error: "Esa grabación no existe." }, { status: 404 })
  }

  return NextResponse.json({ grabacion: data, previsualizacion })
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  const { id } = await ctx.params
  const numero = Number(id)
  if (!Number.isInteger(numero)) {
    return NextResponse.json({ error: "Identificador inválido" }, { status: 400 })
  }

  const supabase = await getSupabaseServer()
  const { error } = await supabase
    .from("network_recordings")
    .delete()
    .eq("id", numero)

  if (error) {
    console.error("[admin/grabaciones DELETE]", error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // Borrar aquí NO borra el vídeo de VTurb: solo deja de enseñarse en la Red.
  // El original sigue en la cuenta de VTurb, que es lo que se quiere —un clic
  // de más no debería poder destruir una grabación irrepetible.
  return NextResponse.json({ ok: true })
}
