// POST /api/red/encuentros/portada — sube el banner de un encuentro.
//
// Existe aparte de /api/admin/upload porque aquella exige ser administrador, y
// un encuentro también lo puede convocar quien tenga la función de Organizador
// sin administrar nada. Ampliar la ruta de administración para que la usaran
// más personas habría abierto de paso la subida de vídeos de 500 MB a todas
// las secciones; esta solo acepta una imagen pequeña.
//
// NO GUARDA NADA EN LA BASE. Devuelve la dirección y ya; quien la asocia al
// encuentro es el PATCH de siempre, con sus permisos de siempre. Así subir una
// imagen nunca puede modificar un encuentro ajeno.
//
// Esta ruta convive con /api/red/encuentros/<id>: Next resuelve antes los
// tramos fijos que los dinámicos, y además ningún identificador puede ser la
// palabra "portada" —son números—, así que no hay ambigüedad posible.

import { NextResponse } from "next/server"
import { getSupabaseServer } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/admin"
import { hasNetworkRole } from "@/lib/red/roles"
import { uploadToR2, generateKey } from "@/lib/r2"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Un banner no necesita más. El navegador ya lo convierte a WebP y lo reduce
// a 2400 px antes de enviarlo; este tope es la red de seguridad por si llega
// algo sin convertir.
const MAX_BYTES = 8 * 1024 * 1024

const TIPOS: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/avif": "avif",
}

export async function POST(req: Request) {
  const supabase = await getSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })

  const puede = isAdmin(user) || (await hasNetworkRole(user.id, "organizador"))
  if (!puede) {
    return NextResponse.json(
      { error: "Solo quien convoca encuentros puede subir su banner." },
      { status: 403 },
    )
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: "Formulario inválido" }, { status: 400 })
  }

  const file = formData.get("file")
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Falta la imagen" }, { status: 400 })
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "Esa imagen está vacía" }, { status: 400 })
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: `La imagen pesa ${Math.round(file.size / 1024 / 1024)} MB; el tope son 8 MB.` },
      { status: 413 },
    )
  }

  // Solo imágenes, y solo de los formatos que sabemos servir. Se mira el tipo
  // declarado y no la extensión del nombre: el nombre lo pone quien sube.
  const ext = TIPOS[file.type]
  if (!ext) {
    return NextResponse.json(
      { error: "Tiene que ser una imagen (WebP, JPG, PNG o AVIF)." },
      { status: 415 },
    )
  }

  try {
    const { url, key } = await uploadToR2({
      key: generateKey("misc", ext),
      body: Buffer.from(await file.arrayBuffer()),
      contentType: file.type,
    })
    return NextResponse.json({ url, key, size: file.size, contentType: file.type })
  } catch (e) {
    console.error("[/api/red/encuentros/portada]", e instanceof Error ? e.message : e)
    return NextResponse.json({ error: "No se pudo subir la imagen" }, { status: 500 })
  }
}
