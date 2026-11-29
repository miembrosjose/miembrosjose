// POST /api/admin/grabaciones/portada → guarda la portada elegida a mano
//
// ── QUÉ LLEGA AQUÍ, Y QUÉ NO ──────────────────────────────────────────────
// Llega UNA IMAGEN de unos 60 KB: el fotograma que administración eligió en
// el panel. El vídeo no llega nunca —pesa un gigabyte y ya está en VTurb—;
// se mira entero en el navegador y solo viaja el fotograma.
//
// ── POR QUÉ NO SE FÍA DE LO QUE DIGA EL NAVEGADOR ─────────────────────────
// `file.type` lo pone quien envía. Se comprueban los primeros bytes: un JPEG
// empieza por FF D8 FF y un PNG por 89 50 4E 47. Sin eso, este endpoint sería
// un sitio donde dejar cualquier archivo con nombre de imagen y servirlo
// desde nuestro dominio.
//
// Reusa el almacén que ya existe (AVATARS_BUCKET), con prefijo propio.

import { NextRequest, NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getCloudflareContext } from "@opennextjs/cloudflare"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PUBLIC_URL_BASE = process.env.R2_PUBLIC_URL || ""

/** Un fotograma a 1280 de ancho y calidad 85 ronda los 150 KB. Con 4 sobra. */
const MAXIMO = 4 * 1024 * 1024

/** La firma del archivo, que es lo único que no se puede falsear sin más. */
function tipoDeVerdad(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length < 12) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg"
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png"
  }
  // RIFF....WEBP
  const txt = (i: number, s: string) =>
    s.split("").every((c, k) => bytes[i + k] === c.charCodeAt(0))
  if (txt(0, "RIFF") && txt(8, "WEBP")) return "image/webp"
  return null
}

type R2BucketLike = {
  put: (
    key: string,
    value: ArrayBuffer | Uint8Array | Blob,
    options?: { httpMetadata?: { contentType?: string } },
  ) => Promise<unknown>
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  if (!PUBLIC_URL_BASE) {
    return NextResponse.json(
      { error: "Falta R2_PUBLIC_URL: no se sabe desde qué dirección se sirven las imágenes." },
      { status: 500 },
    )
  }

  let formulario: FormData
  try {
    formulario = await req.formData()
  } catch {
    return NextResponse.json({ error: "No se entiende el envío." }, { status: 400 })
  }

  const archivo = formulario.get("portada")
  if (!(archivo instanceof File)) {
    return NextResponse.json({ error: "No has mandado ninguna imagen." }, { status: 400 })
  }
  if (archivo.size === 0) {
    return NextResponse.json({ error: "La imagen llegó vacía." }, { status: 400 })
  }
  if (archivo.size > MAXIMO) {
    return NextResponse.json(
      { error: "La imagen pasa de 4 MB. Una portada no debería acercarse." },
      { status: 413 },
    )
  }

  const datos = new Uint8Array(await archivo.arrayBuffer())
  const tipo = tipoDeVerdad(datos)
  if (!tipo) {
    return NextResponse.json(
      { error: "Eso no es una imagen JPEG, PNG ni WebP." },
      { status: 415 },
    )
  }

  let cubo: R2BucketLike | undefined
  try {
    cubo = (getCloudflareContext() as { env?: { AVATARS_BUCKET?: R2BucketLike } }).env
      ?.AVATARS_BUCKET
  } catch {
    cubo = undefined
  }
  if (!cubo) {
    return NextResponse.json({ error: "El almacén de imágenes no responde." }, { status: 500 })
  }

  const extension = tipo === "image/jpeg" ? "jpg" : tipo === "image/png" ? "png" : "webp"
  // El nombre lleva un número al azar además de la hora: dos portadas
  // guardadas en el mismo milisegundo no se pisan, y la dirección no se
  // puede adivinar.
  const nombre = `portadas/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`

  try {
    await cubo.put(nombre, datos, { httpMetadata: { contentType: tipo } })
  } catch (e) {
    console.error("[admin/grabaciones/portada] R2:", e)
    return NextResponse.json({ error: "No se pudo guardar la imagen." }, { status: 500 })
  }

  return NextResponse.json({ url: `${PUBLIC_URL_BASE}/${nombre}` }, { status: 201 })
}
