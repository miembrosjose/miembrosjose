// EL BANNER DE UN ENCUENTRO — SERVER ONLY.
//
// Una sola regla, y está aquí para que el POST y el PATCH no puedan
// aplicarla distinto: el banner tiene que ser una imagen NUESTRA.
//
// POR QUÉ NO SE ACEPTA CUALQUIER DIRECCIÓN
// Un banner se pinta como <img src> dentro de la plataforma. Si la dirección
// pudiera apuntar a cualquier sitio, quien la pusiera estaría recogiendo la
// dirección IP de todo el que abriera la portada, sin que nadie se enterara.
// Y una imagen alojada fuera desaparece el día que el otro sitio la borra, y
// la tarjeta se rompe sin que nadie haya tocado nada.
//
// Por eso la única manera de poner un banner es subirlo: /api/red/encuentros/
// portada devuelve una dirección de nuestro almacenamiento, y es la única que
// esta función deja pasar.

const BASE = process.env.R2_PUBLIC_URL

/** Lo que se devuelve cuando la dirección no vale. El texto se le enseña. */
export class BannerInvalido extends Error {}

/**
 * Normaliza lo que llega del cliente.
 *
 *   · null, "" o ausente  → null, que significa «quítale el banner».
 *   · una dirección nuestra → esa misma, recortada.
 *   · cualquier otra cosa → lanza BannerInvalido.
 *
 * Si no hay almacenamiento configurado no se acepta ninguna dirección: ante la
 * duda, ninguna imagen, nunca una de procedencia desconocida.
 */
export function limpiarBanner(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === "") return null
  if (typeof valor !== "string") {
    throw new BannerInvalido("El banner tiene que ser una dirección de imagen.")
  }

  const url = valor.trim()
  if (!url) return null
  if (url.length > 600) {
    throw new BannerInvalido("Esa dirección de imagen es demasiado larga.")
  }

  if (!BASE) {
    throw new BannerInvalido(
      "El almacenamiento de imágenes no está configurado, así que no se puede guardar un banner.",
    )
  }

  // Se compara contra la base con una barra al final a propósito. Sin ella,
  // "https://micdn.example.com.de-otro.com/x" empezaría por la base y pasaría.
  const prefijo = BASE.replace(/\/+$/, "") + "/"
  if (!url.startsWith(prefijo)) {
    throw new BannerInvalido(
      "El banner tiene que ser una imagen subida aquí. Usa el botón de subir en vez de pegar una dirección.",
    )
  }

  return url
}
