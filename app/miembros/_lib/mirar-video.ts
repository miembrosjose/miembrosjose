// ═══════════════════════════════════════════════════════════════════════════
//  MIRAR UN VÍDEO SIN SUBIRLO · fotogramas y caras, en el navegador
// ═══════════════════════════════════════════════════════════════════════════
//
// ── POR QUÉ EN EL NAVEGADOR Y NO EN EL SERVIDOR ───────────────────────────
// Porque un encuentro pesa uno o dos gigabytes y no tiene ningún motivo para
// viajar dos veces. El vídeo ya está en VTurb; aquí solo hace falta MIRARLO
// para sacar un fotograma. El archivo se abre con `URL.createObjectURL`, que
// no sube nada: es una dirección que solo existe dentro de esta pestaña.
//
// Lo único que sale de este ordenador es la imagen elegida, unos 60 KB.
//
// ── POR QUÉ EL MODELO ESTÁ EN /public Y NO EN UN CDN ──────────────────────
// Por la política de contenidos. `connect-src` solo deja hablar con el
// propio dominio, y eso está bien: traerse código o pesos de un servidor
// ajeno para ejecutarlos en la sesión de administración es justo lo que esa
// lista impide. Los 456 KB del modelo viven en /public/modelos/cara.
//
// Añadir el CDN a la lista blanca habría sido una línea, y habría abierto un
// agujero permanente para ahorrarse una descarga que se hace una vez.
//
// ── CUÁNDO SE CARGA ───────────────────────────────────────────────────────
// Nunca, hasta que alguien suelta un vídeo. TensorFlow son unos 800 KB y no
// los paga quien entra a leer el foro: `import()` está dentro de la función.

import type { Fotograma, Cara } from "@/lib/red/portada"
import { planDeMuestreo } from "@/lib/red/portada"

/** Dónde viven los pesos. Mismo origen, por la política de contenidos. */
const MODELO = "/modelos/cara/model.json"

/** Ancho al que se reduce cada fotograma para mirarlo. */
// El detector trabaja a 128×128 por dentro, así que darle más que esto es
// gastar tiempo sin ganar precisión. Y en 320 píxeles una cara de plano
// medio sigue teniendo 80 de alto: de sobra.
const ANCHO_DE_ANALISIS = 320

/** Ancho de la miniatura que se enseña en las propuestas. */
const ANCHO_DE_MUESTRA = 320

/** Ancho de la portada definitiva. El mismo que usa VTurb: 640×360. */
const ANCHO_DE_PORTADA = 1280

export type FotogramaMirado = Fotograma & {
  /** Una miniatura para enseñarla ya, sin volver a buscar en el vídeo. */
  muestra: string
}

export type Avance = {
  fase: "abriendo" | "cargando_modelo" | "mirando" | "listo"
  /** De 0 a 1. Solo tiene sentido en «mirando». */
  parte: number
}

/**
 * Lo que el detector devuelve por cada cara.
 *
 * Su tipo declara `topLeft` como «un par de números O un tensor», porque el
 * mismo método puede devolver las dos cosas. Pidiéndolo sin tensores son
 * siempre números, y se lee así en un solo sitio —`leerCara`— en vez de
 * comprobarlo en cada uso.
 */
type CaraCruda = {
  topLeft: number[]
  bottomRight: number[]
  probability?: number[] | number
}

type Detector = Awaited<ReturnType<typeof import("@tensorflow-models/blazeface").load>>

// El modelo se carga una vez por pestaña: analizar un segundo vídeo es
// inmediato.
let modeloCargado: Detector | null = null

async function cargarModelo(): Promise<Detector> {
  if (modeloCargado) return modeloCargado

  const [tf, blazeface] = await Promise.all([
    import("@tensorflow/tfjs-core"),
    import("@tensorflow-models/blazeface"),
  ])
  // El backend va aparte: se registra solo al importarse.
  await import("@tensorflow/tfjs-backend-webgl")

  try {
    await tf.setBackend("webgl")
  } catch {
    // Sin aceleración gráfica —una máquina vieja, un navegador con WebGL
    // desactivado— no se abandona: se mira igual, más despacio.
  }
  await tf.ready()

  modeloCargado = await blazeface.load({
    modelUrl: MODELO,
    // Más de seis caras en una portada no cambia ninguna decisión.
    maxFaces: 6,
    // Por debajo de esto son cuadros, reflejos y caras dibujadas en una
    // diapositiva. Dejarlo en el valor de fábrica llenaba de falsos
    // positivos justo los fotogramas que hay que descartar.
    scoreThreshold: 0.80,
  })
  return modeloCargado
}

/**
 * Deja el vídeo parado en ese segundo, con el fotograma ya pintado.
 *
 * ── POR QUÉ NO BASTA CON ESPERAR A «seeked» ───────────────────────────────
 * `seeked` dice que el reloj ya está en su sitio, no que la imagen se haya
 * dibujado. Pintar en ese momento copia a veces el fotograma ANTERIOR, y
 * entonces la cara que se encontró no está donde se guarda la imagen.
 *
 * `requestVideoFrameCallback` sí avisa cuando hay imagen nueva. Donde no
 * exista, dos vueltas de animación son una aproximación razonable.
 */
function irAlSegundo(video: HTMLVideoElement, segundo: number): Promise<void> {
  return new Promise((resolve) => {
    let resuelto = false
    const acabar = () => {
      if (resuelto) return
      resuelto = true
      resolve()
    }

    const conFotograma = (
      video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }
    ).requestVideoFrameCallback?.bind(video)

    const alSaltar = () => {
      video.removeEventListener("seeked", alSaltar)
      if (conFotograma) conFotograma(acabar)
      else requestAnimationFrame(() => requestAnimationFrame(acabar))
    }

    video.addEventListener("seeked", alSaltar, { once: true })
    // Un vídeo con el índice roto puede no saltar nunca. Antes un fotograma
    // repetido que una pantalla colgada para siempre.
    setTimeout(acabar, 3000)

    try {
      video.currentTime = Math.max(0, segundo)
    } catch {
      acabar()
    }
  })
}

/**
 * Lo claro que es y cuánto color tiene.
 *
 * Distingue una carátula —negro con letras blancas, casi sin color— de una
 * habitación con alguien dentro. Se mira uno de cada dieciséis píxeles:
 * sobra para una media y es dieciséis veces más rápido.
 */
function luzYVariedad(datos: Uint8ClampedArray): { luz: number; variedad: number } {
  let suma = 0
  let sumaCuadrados = 0
  let cuenta = 0
  let sumaColor = 0

  for (let i = 0; i < datos.length; i += 4 * 16) {
    const r = datos[i], g = datos[i + 1], b = datos[i + 2]
    const y = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    suma += y
    sumaCuadrados += y * y
    // Lo lejos que está del gris. Una carátula en blanco y negro da cero.
    sumaColor += (Math.max(r, g, b) - Math.min(r, g, b)) / 255
    cuenta++
  }
  if (cuenta === 0) return { luz: 0, variedad: 0 }

  const luz = suma / cuenta
  const desviacion = Math.sqrt(Math.max(0, sumaCuadrados / cuenta - luz * luz))
  const color = sumaColor / cuenta

  // Contraste y color pesan igual: una diapositiva tiene mucho contraste y
  // ningún color; un paisaje, los dos.
  const variedad = Math.min(1, desviacion * 2 * 0.5 + color * 2 * 0.5)
  return { luz, variedad }
}

/** El recuadro del detector, pasado a proporciones del fotograma. */
function leerCara(c: CaraCruda, ancho: number, alto: number): Cara | null {
  const [x1, y1] = c.topLeft as number[]
  const [x2, y2] = c.bottomRight as number[]
  if (![x1, y1, x2, y2].every((n) => Number.isFinite(n))) return null

  const p = Array.isArray(c.probability) ? c.probability[0] : c.probability
  const izq = Math.min(x1, x2) / ancho
  const arr = Math.min(y1, y2) / alto

  return {
    x: Math.max(0, Math.min(1, izq)),
    y: Math.max(0, Math.min(1, arr)),
    ancho: Math.max(0, Math.min(1, Math.abs(x2 - x1) / ancho)),
    alto: Math.max(0, Math.min(1, Math.abs(y2 - y1) / alto)),
    certeza: typeof p === "number" && Number.isFinite(p) ? p : 0.8,
  }
}

export type Mirada = {
  fotogramas: FotogramaMirado[]
  duracion: number
  /** Para sacar después la portada definitiva del segundo elegido. */
  sacarPortada: (segundo: number) => Promise<Blob | null>
  /** Suelta el vídeo y la dirección temporal. Hay que llamarlo siempre. */
  soltar: () => void
}

/**
 * Mira el vídeo entero y devuelve los fotogramas con sus caras.
 *
 * El archivo NO se sube. Se abre con una dirección local que solo existe en
 * esta pestaña y se cierra al terminar.
 */
export async function mirarVideo(
  archivo: File,
  avisar?: (a: Avance) => void,
): Promise<Mirada> {
  avisar?.({ fase: "abriendo", parte: 0 })

  const direccion = URL.createObjectURL(archivo)
  const video = document.createElement("video")
  video.muted = true
  video.playsInline = true
  video.preload = "auto"
  // ── NADA DE crossOrigin AQUÍ ────────────────────────────────────────
  // Una dirección `blob:` ya es del mismo origen, así que el lienzo no se
  // mancha y `toBlob` funciona. Poner `crossOrigin` encima no aporta nada
  // y en Safari hace fallar la carga del vídeo.
  video.src = direccion

  const soltar = () => {
    try { video.pause() } catch { /* ya estaba */ }
    video.removeAttribute("src")
    try { video.load() } catch { /* da igual */ }
    URL.revokeObjectURL(direccion)
  }

  try {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener("loadedmetadata", () => resolve(), { once: true })
      video.addEventListener("error", () => reject(new Error("no_se_puede_leer")), { once: true })
      setTimeout(() => reject(new Error("tardo_demasiado")), 30000)
    })
  } catch (e) {
    soltar()
    throw e
  }

  const duracion = Number.isFinite(video.duration) ? video.duration : 0
  const anchoReal = video.videoWidth || 1280
  const altoReal = video.videoHeight || 720
  if (duracion <= 0 || !video.videoWidth) {
    soltar()
    throw new Error("no_se_puede_leer")
  }

  avisar?.({ fase: "cargando_modelo", parte: 0 })
  let modelo: Detector
  try {
    modelo = await cargarModelo()
  } catch (e) {
    soltar()
    throw e instanceof Error ? e : new Error("modelo")
  }

  // ── El lienzo de trabajo ────────────────────────────────────────────────
  const escala = Math.min(1, ANCHO_DE_ANALISIS / anchoReal)
  const ancho = Math.max(2, Math.round(anchoReal * escala))
  const alto = Math.max(2, Math.round(altoReal * escala))
  const lienzo = document.createElement("canvas")
  lienzo.width = ancho
  lienzo.height = alto
  const pincel = lienzo.getContext("2d", { willReadFrequently: true })
  if (!pincel) {
    soltar()
    throw new Error("sin_lienzo")
  }

  const segundos = planDeMuestreo(duracion)
  const fotogramas: FotogramaMirado[] = []

  for (let i = 0; i < segundos.length; i++) {
    avisar?.({ fase: "mirando", parte: i / segundos.length })
    await irAlSegundo(video, segundos[i])
    try {
      pincel.drawImage(video, 0, 0, ancho, alto)
    } catch {
      continue // un fotograma ilegible no tumba el análisis entero
    }

    const pixeles = pincel.getImageData(0, 0, ancho, alto).data
    const { luz, variedad } = luzYVariedad(pixeles)

    let caras: Cara[] = []
    try {
      // `false` = sin tensores: devuelve números y no hay que liberar nada.
      const crudas = (await modelo.estimateFaces(lienzo, false)) as unknown as CaraCruda[]
      caras = (crudas || [])
        .map((c) => leerCara(c, ancho, alto))
        .filter((c): c is Cara => c !== null)
    } catch {
      // Si el detector falla en un fotograma se sigue: ese se queda sin
      // caras y los demás deciden.
    }

    fotogramas.push({
      segundo: segundos[i],
      caras,
      luz,
      variedad,
      muestra: aMiniatura(video, anchoReal, altoReal),
    })
  }

  avisar?.({ fase: "listo", parte: 1 })

  const sacarPortada = async (segundo: number): Promise<Blob | null> => {
    await irAlSegundo(video, segundo)
    const e = Math.min(1, ANCHO_DE_PORTADA / anchoReal)
    const c = document.createElement("canvas")
    c.width = Math.round(anchoReal * e)
    c.height = Math.round(altoReal * e)
    const p = c.getContext("2d")
    if (!p) return null
    try {
      p.drawImage(video, 0, 0, c.width, c.height)
    } catch {
      return null
    }
    return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/jpeg", 0.85))
  }

  return { fotogramas, duracion, sacarPortada, soltar }
}

/** Una miniatura pequeña del fotograma que hay ahora mismo en pantalla. */
function aMiniatura(video: HTMLVideoElement, anchoReal: number, altoReal: number): string {
  const e = Math.min(1, ANCHO_DE_MUESTRA / anchoReal)
  const c = document.createElement("canvas")
  c.width = Math.max(2, Math.round(anchoReal * e))
  c.height = Math.max(2, Math.round(altoReal * e))
  const p = c.getContext("2d")
  if (!p) return ""
  try {
    p.drawImage(video, 0, 0, c.width, c.height)
    return c.toDataURL("image/jpeg", 0.7)
  } catch {
    return ""
  }
}
