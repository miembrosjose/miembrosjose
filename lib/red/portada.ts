// ═══════════════════════════════════════════════════════════════════════════
//  ELEGIR LA PORTADA DE UNA GRABACIÓN · qué fotograma vale
// ═══════════════════════════════════════════════════════════════════════════
//
// ── EL PROBLEMA ───────────────────────────────────────────────────────────
// Los vídeos viven en VTurb, y VTurb elige la portada por su cuenta. Suele
// coger algo del principio, y el principio de un encuentro es la carátula:
// fondo negro con el nombre escrito. En el archivo de la Red eso se ve como
// una tarjeta rota al lado de las que sí tienen cara.
//
// ── POR QUÉ ESTE ARCHIVO ESTÁ SOLO Y SIN IMPORTAR NADA ────────────────────
// Porque la decisión —cuál de veinticuatro fotogramas es la portada— es la
// parte que se puede equivocar en silencio. El detector de caras acierta o
// no, y eso se ve; que entre dos fotogramas con cara se elija el peor no se
// ve: sale una portada creíble y nadie vuelve a mirarla.
//
// Sin dependencias, se prueba con objetos. Las pruebas están en
// scripts/probar-portada.mjs.
//
// ── LO QUE ESTE MÓDULO NO HACE ────────────────────────────────────────────
// No detecta caras. Recibe las que haya encontrado el navegador y decide.
// Esa separación es a propósito: el detector necesita un navegador con
// tarjeta gráfica, y la decisión no.

/** Una cara encontrada en un fotograma, en proporción del ancho y el alto. */
export type Cara = {
  /** Borde izquierdo, de 0 a 1. */
  x: number
  /** Borde superior, de 0 a 1. */
  y: number
  /** Ancho, de 0 a 1. */
  ancho: number
  /** Alto, de 0 a 1. */
  alto: number
  /** Lo seguro que está el detector, de 0 a 1. */
  certeza: number
}

/** Un fotograma ya mirado. */
export type Fotograma = {
  /** En qué segundo del vídeo está. */
  segundo: number
  /** Las caras que se encontraron. Puede estar vacío. */
  caras: Cara[]
  /**
   * Lo claro u oscuro que es, de 0 (negro) a 1 (blanco).
   *
   * Hace falta porque una carátula sobre fondo negro y un fundido a negro no
   * tienen cara pero tampoco tienen nada; y porque una cara a contraluz, aun
   * siendo cara, es una portada mala.
   */
  luz: number
  /**
   * Cuánta variedad de color hay, de 0 a 1. Una carátula —negro con letras
   * blancas— tiene poquísima; una habitación con una persona, mucha.
   */
  variedad: number
}

/** Un fotograma con su nota puesta. */
export type Candidato = Fotograma & {
  puntos: number
  /** En palabras, para poder enseñarlo y para poder depurarlo. */
  porque: string
}

/**
 * Cuántos fotogramas se miran. Veinticuatro es el equilibrio que encontré:
 * con menos se escapa la única toma buena de una charla de una hora; con más
 * la espera se nota y no mejora la elección, porque los encuentros son planos
 * largos y los fotogramas vecinos se parecen demasiado.
 */
export const CUANTOS_SE_MIRAN = 24

/** Cuántos se le proponen a quien publica. Cuatro caben en una fila. */
export const CUANTOS_SE_PROPONEN = 4

/**
 * Los primeros segundos no se miran.
 *
 * Ahí está siempre la carátula. No es que puntúen mal: es que gastarían
 * cuatro de los veinticuatro asientos en lo único que seguro no queremos.
 *
 * Son segundos y no un porcentaje a propósito: la carátula dura lo que dura
 * —unos segundos— tanto en un vídeo de diez minutos como en uno de dos horas.
 */
export const SEGUNDOS_DE_CORTESIA = 12

/**
 * En qué segundos mirar.
 *
 * Reparte por toda la duración en vez de amontonar al principio, porque en
 * un encuentro la cámara no cambia: lo que cambia es si en ese momento se
 * está enseñando una diapositiva o se está hablando a cámara.
 *
 * Se deja también un margen al final: muchas grabaciones acaban en negro o
 * con una despedida ya cortada.
 */
export function planDeMuestreo(duracion: number, cuantos = CUANTOS_SE_MIRAN): number[] {
  if (!Number.isFinite(duracion) || duracion <= 0 || cuantos < 1) return []

  // Un vídeo muy corto no da para cortesías: se mira entero.
  const desde = duracion > SEGUNDOS_DE_CORTESIA * 3 ? SEGUNDOS_DE_CORTESIA : 0
  const hasta = duracion > 20 ? duracion * 0.95 : duracion
  const util = hasta - desde
  if (util <= 0) return [Math.max(0, duracion / 2)]

  if (cuantos === 1) return [desde + util / 2]

  const paso = util / (cuantos - 1)
  const segundos: number[] = []
  for (let i = 0; i < cuantos; i++) {
    // Redondeado a décimas: buscar un instante con más precisión que eso no
    // cambia el fotograma y sí complica comparar en las pruebas.
    segundos.push(Math.round((desde + paso * i) * 10) / 10)
  }
  return segundos
}

/** La cara más grande del fotograma. Es la que manda: es quien habla. */
export function caraPrincipal(caras: Cara[]): Cara | null {
  if (!caras || caras.length === 0) return null
  return caras.reduce((a, b) => (b.ancho * b.alto > a.ancho * a.alto ? b : a))
}

/**
 * La nota de un fotograma, de 0 a 100.
 *
 * ── QUÉ ES UNA BUENA PORTADA, EN ORDEN ────────────────────────────────────
 *   1. Que aparezca alguien. Sin cara no hay portada: es el encargo.
 *   2. Que la cara ocupe algo. Una cabeza del tamaño de una moneda en un
 *      plano general no dice quién habla, que es justo lo que la portada
 *      tiene que decir.
 *   3. Que no esté pegada al borde ni cortada.
 *   4. Que se vea. Ni un fundido a negro ni un contraluz quemado.
 *   5. Que el detector esté seguro. Una «cara» con poca certeza suele ser
 *      un cuadro, un reflejo o un dibujo de la diapositiva.
 *
 * Un fotograma sin cara NO se descarta aquí, se queda con pocos puntos. Si
 * un vídeo entero no tuviera ni una cara —una pantalla compartida, una
 * meditación con paisajes— hay que poder proponer algo igualmente, y lo
 * mejor entonces es lo que más se vea y más colorido sea.
 */
export function puntuar(f: Fotograma): Candidato {
  const cara = caraPrincipal(f.caras)

  // ── Sin cara ────────────────────────────────────────────────────────────
  // Techo de 30 puntos: por debajo de cualquier fotograma con cara de
  // verdad, por encima de la nada. Dentro de ese techo mandan la luz y el
  // color, que es lo único que distingue una carátula negra de un paisaje.
  if (!cara) {
    const visible = ventana(f.luz, 0.18, 0.80)
    const puntos = Math.round((visible * 0.6 + clamp01(f.variedad) * 0.4) * 30)
    return { ...f, puntos, porque: "sin cara" }
  }

  // ── El tamaño de la cara ────────────────────────────────────────────────
  // Se mide por el ALTO, no por el área: el ancho del recuadro cambia mucho
  // según el detector y el giro de la cabeza, el alto casi nada.
  //
  // El ideal está en torno a un cuarto del alto del fotograma: es el plano
  // medio de alguien hablando a cámara. Más grande es un primerísimo plano
  // —que en una tarjeta pequeña se lee como una mancha— y más pequeño deja
  // de distinguirse quién es.
  const tamano = campana(cara.alto, 0.26, 0.17)

  // ── Dónde está ──────────────────────────────────────────────────────────
  // Centrada en horizontal, y en el tercio de arriba en vertical, que es
  // donde cae una cabeza en un plano bien encuadrado. Y sin tocar los
  // bordes: la tarjeta recorta, y una cara pegada al borde se parte.
  const cx = cara.x + cara.ancho / 2
  const cy = cara.y + cara.alto / 2
  const centrada = campana(cx, 0.5, 0.30)
  const altura = campana(cy, 0.40, 0.30)
  const pegada =
    cara.x < 0.02 || cara.y < 0.02 ||
    cara.x + cara.ancho > 0.98 || cara.y + cara.alto > 0.98
  const encuadre = (centrada * 0.6 + altura * 0.4) * (pegada ? 0.55 : 1)

  // ── Que se vea ──────────────────────────────────────────────────────────
  const visible = ventana(f.luz, 0.18, 0.80)

  // ── Lo seguro que está el detector ──────────────────────────────────────
  const certeza = clamp01(cara.certeza)

  // ── Una sola persona, mejor ─────────────────────────────────────────────
  // No es un defecto que salgan dos, pero en una tarjeta de 440 píxeles una
  // cara sola se reconoce y tres no.
  const compania = f.caras.length === 1 ? 1 : f.caras.length === 2 ? 0.9 : 0.78

  const bruto =
    tamano * 0.34 +
    encuadre * 0.22 +
    visible * 0.18 +
    certeza * 0.18 +
    compania * 0.08

  // De 35 a 100: cualquier cara de verdad gana a cualquier fotograma sin ella.
  const puntos = Math.round(35 + clamp01(bruto) * 65)

  const notas: string[] = []
  if (cara.alto >= 0.18 && cara.alto <= 0.42) notas.push("buen plano")
  else if (cara.alto > 0.42) notas.push("muy cerca")
  else notas.push("de lejos")
  if (pegada) notas.push("pegada al borde")
  if (f.luz < 0.18) notas.push("oscuro")
  if (f.luz > 0.80) notas.push("quemado")
  if (f.caras.length > 1) notas.push(`${f.caras.length} personas`)

  return { ...f, puntos, porque: notas.join(" · ") }
}

/**
 * Los mejores, pero separados en el tiempo.
 *
 * ── POR QUÉ NO BASTA CON ORDENAR POR PUNTOS ───────────────────────────────
 * Porque en un plano fijo los fotogramas vecinos son casi el mismo, y los
 * cuatro mejores saldrían del mismo minuto. A quien publica se le estarían
 * enseñando cuatro veces la misma foto y llamándolo «elige».
 *
 * `separacion` es la distancia mínima entre dos propuestas, en segundos. Se
 * reduce sola si con ella no salen suficientes: es preferible proponer
 * cuatro parecidos que dos.
 */
export function elegirPropuestas(
  candidatos: Candidato[],
  cuantos = CUANTOS_SE_PROPONEN,
  separacion = 45,
): Candidato[] {
  const ordenados = [...candidatos].sort(
    (a, b) => b.puntos - a.puntos || a.segundo - b.segundo,
  )

  for (let margen = separacion; ; margen = Math.floor(margen / 2)) {
    const elegidos: Candidato[] = []
    for (const c of ordenados) {
      if (elegidos.length >= cuantos) break
      if (elegidos.every((e) => Math.abs(e.segundo - c.segundo) >= margen)) {
        elegidos.push(c)
      }
    }
    if (elegidos.length >= Math.min(cuantos, ordenados.length) || margen < 1) {
      // En pantalla van por orden de aparición, no de nota: así se reconoce
      // el momento del encuentro al que corresponde cada uno.
      return elegidos.sort((a, b) => a.segundo - b.segundo)
    }
  }
}

/** Todo junto: de los fotogramas mirados a lo que se le enseña a quien publica. */
export function proponerPortadas(
  fotogramas: Fotograma[],
  cuantos = CUANTOS_SE_PROPONEN,
): Candidato[] {
  return elegirPropuestas(fotogramas.map(puntuar), cuantos)
}

/** ¿Alguna de las propuestas tiene cara de verdad? Para poder decirlo. */
export function hayAlguienEn(candidatos: Candidato[]): boolean {
  return candidatos.some((c) => c.caras.length > 0)
}

// ── Las tres cuentas pequeñas ──────────────────────────────────────────────

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0
  return n < 0 ? 0 : n > 1 ? 1 : n
}

/** 1 en el ideal, bajando suave hacia los lados. `ancho` es cuánto perdona. */
function campana(valor: number, ideal: number, ancho: number): number {
  if (!Number.isFinite(valor)) return 0
  const d = (valor - ideal) / ancho
  return Math.exp(-(d * d))
}

/** 1 dentro de la franja, cayendo a 0 fuera de ella. */
function ventana(valor: number, min: number, max: number): number {
  if (!Number.isFinite(valor)) return 0
  if (valor >= min && valor <= max) return 1
  const fuera = valor < min ? min - valor : valor - max
  // Un cuarto de margen antes de valer cero: un fotograma un poco oscuro
  // sigue sirviendo, uno negro no.
  return clamp01(1 - fuera / 0.25)
}

// ═══════════════════════════════════════════════════════════════════════════
//  DE QUIÉN ES LA PORTADA · la propia manda sobre la de VTurb
// ═══════════════════════════════════════════════════════════════════════════
//
// ── EL FALLO QUE ESTO EVITA ───────────────────────────────────────────────
// Al guardar un código de VTurb nuevo, la portada se recalcula a partir de
// él. Es lo correcto mientras la portada la ponga VTurb: guardar el vídeo
// nuevo con la imagen del viejo sería peor.
//
// Pero en cuanto alguien elige un fotograma a mano, esa regla se vuelve en
// contra: corregir una errata en el código de VTurb borraría la portada
// elegida, y nadie relacionaría una cosa con la otra.
//
// ── POR QUÉ NO HAY UNA COLUMNA «ES_MANUAL» ────────────────────────────────
// Porque no hace falta: la dirección ya lo dice. Las de VTurb salen siempre
// de images.converteai.net; las nuestras, del almacén propio. Una columna
// más sería un dato que puede contradecir a la dirección, y entonces habría
// que decidir a cuál de los dos creer.

/** El servidor de imágenes de VTurb. De ahí salen las portadas automáticas. */
const SERVIDOR_DE_VTURB = "images.converteai.net"

/**
 * ¿Esta portada la pusimos nosotros, o la dedujo VTurb?
 *
 * Nada que no sea una dirección `https` cuenta como propia: un texto vacío,
 * una ruta relativa o un `javascript:` no son portadas de nadie.
 */
export function esPortadaPropia(url: string | null | undefined): boolean {
  if (!url) return false
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== "https:") return false
  return u.hostname !== SERVIDOR_DE_VTURB
}

/**
 * Qué portada queda cuando se cambia el código de VTurb.
 *
 * `actual` es la que hay guardada; `deVturb` la que sale del código nuevo
 * —o null si no existe—. Se respeta la elegida a mano; en cualquier otro
 * caso manda la nueva de VTurb, que es la del vídeo que de verdad se está
 * guardando.
 */
export function portadaTrasCambiarVideo(
  actual: string | null | undefined,
  deVturb: string | null,
): string | null {
  if (esPortadaPropia(actual)) return actual as string
  return deVturb
}

/**
 * Comprueba que una portada enviada desde el panel sale de NUESTRO almacén.
 *
 * ── POR QUÉ SE COMPRUEBA SI SOLO LO USA ADMINISTRACIÓN ────────────────────
 * Porque esta dirección acaba en la etiqueta de previsualización de la
 * página pública del encuentro: lo que se ve al pegar el enlace en Telegram
 * o en WhatsApp. Aceptar cualquier dirección sería dejar que el enlace de
 * un encuentro enseñe una imagen alojada en cualquier sitio, sin que nadie
 * lo note al mirar la plataforma.
 */
export function portadaAceptable(url: unknown, base: string): url is string {
  if (typeof url !== "string" || !url) return false
  if (!base) return false
  let u: URL
  let b: URL
  try {
    u = new URL(url)
    b = new URL(base)
  } catch {
    return false
  }
  return u.protocol === "https:" && u.hostname === b.hostname && u.pathname.startsWith("/portadas/")
}
