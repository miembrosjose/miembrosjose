// ═══════════════════════════════════════════════════════════════════════════
//  LA PORTADA DE UNA GRABACIÓN · la prueba
// ═══════════════════════════════════════════════════════════════════════════
//
//   npm run probar:portada
//
// POR QUÉ ESTA PRUEBA EXISTE
//   El detector de caras acierta o falla, y eso se ve de un vistazo. Lo que
//   no se ve es que, entre dos fotogramas con cara, se elija el peor: sale
//   una portada perfectamente creíble y nadie vuelve a mirarla.
//
//   Lo que más cuidado pide son dos cosas. Una, que la carátula del
//   principio —negro con letras— nunca gane a una cara. Y dos, que las
//   cuatro propuestas no salgan todas del mismo minuto: en un plano fijo
//   los mejores fotogramas son vecinos, y enseñar cuatro veces la misma
//   foto y llamarlo «elige» es no haber hecho nada.

import { fileURLToPath, pathToFileURL } from "node:url"
import { dirname, join } from "node:path"

const aqui = dirname(fileURLToPath(import.meta.url))
const ruta = join(aqui, "..", "lib", "red", "portada.ts")
const {
  planDeMuestreo, caraPrincipal, puntuar, elegirPropuestas, proponerPortadas,
  hayAlguienEn, CUANTOS_SE_MIRAN, CUANTOS_SE_PROPONEN, SEGUNDOS_DE_CORTESIA,
  esPortadaPropia, portadaTrasCambiarVideo, portadaAceptable,
} = await import(pathToFileURL(ruta).href)

let pasadas = 0
let fallos = 0
function comprobar(titulo, condicion, detalle = "") {
  if (condicion) { pasadas++; console.log(`  ok    ${titulo}`) }
  else { fallos++; console.log(`  FALLA ${titulo}${detalle ? "  → " + detalle : ""}`) }
}

// ── Atajos para escribir casos legibles ───────────────────────────────────
const cara = (o = {}) => ({ x: 0.40, y: 0.22, ancho: 0.20, alto: 0.26, certeza: 0.95, ...o })
const frame = (segundo, o = {}) => ({ segundo, caras: [], luz: 0.45, variedad: 0.5, ...o })
/** Un buen plano de alguien hablando a cámara. */
const hablando = (segundo, o = {}) => frame(segundo, { caras: [cara()], ...o })
/** La carátula: fondo negro, letras blancas, nadie. */
const caratula = (segundo) => frame(segundo, { caras: [], luz: 0.08, variedad: 0.06 })

console.log("\n═══ 1 · DÓNDE MIRAR ═══\n")
{
  const p = planDeMuestreo(3600)
  comprobar("salen los 24 previstos", p.length === CUANTOS_SE_MIRAN, `salieron ${p.length}`)
  comprobar("no se mira la carátula del principio", p[0] >= SEGUNDOS_DE_CORTESIA, `empieza en ${p[0]}`)
  comprobar("ni el negro del final", p[p.length - 1] <= 3600 * 0.95 + 0.1, `acaba en ${p[p.length - 1]}`)
  comprobar("van en orden", p.every((s, i) => i === 0 || s > p[i - 1]))
  comprobar("ninguno fuera del vídeo", p.every((s) => s >= 0 && s <= 3600))
  // Repartidos, no amontonados: en un encuentro la cámara no se mueve, lo
  // que cambia es si hay diapositiva o cara.
  const huecos = p.slice(1).map((s, i) => s - p[i])
  const max = Math.max(...huecos), min = Math.min(...huecos)
  comprobar("repartidos por igual", max - min < 0.3, `entre ${min} y ${max}`)
}

console.log("\n═══ 2 · VÍDEOS RAROS ═══\n")
// Un vídeo de 8 segundos no da para cortesías: o se mira entero o no se mira.
{
  const corto = planDeMuestreo(8)
  comprobar("uno de 8 segundos se mira entero", corto.length === CUANTOS_SE_MIRAN && corto[0] === 0, JSON.stringify(corto.slice(0, 2)))
  comprobar("y no se sale del final", corto.every((s) => s <= 8))
}
comprobar("duración cero no revienta", planDeMuestreo(0).length === 0)
comprobar("duración infinita tampoco", planDeMuestreo(Infinity).length === 0)
comprobar("duración negativa tampoco", planDeMuestreo(-5).length === 0)
comprobar("pedir uno solo da el de en medio", planDeMuestreo(600, 1).length === 1)
comprobar("pedir cero no da ninguno", planDeMuestreo(600, 0).length === 0)

console.log("\n═══ 3 · LA CARA QUE MANDA ES LA MÁS GRANDE ═══\n")
// Quien habla está delante; quien pasa por detrás sale pequeño.
{
  const grande = cara({ alto: 0.30, ancho: 0.22 })
  const chica = cara({ alto: 0.08, ancho: 0.06, x: 0.05 })
  comprobar("gana la grande", caraPrincipal([chica, grande]) === grande)
  comprobar("da igual el orden", caraPrincipal([grande, chica]) === grande)
  comprobar("una sola es la principal", caraPrincipal([chica]) === chica)
  comprobar("sin caras no hay principal", caraPrincipal([]) === null)
}

console.log("\n═══ 4 · LA CARÁTULA NUNCA GANA A UNA CARA ═══\n")
// Es el encargo entero. Si esto falla, no hemos hecho nada.
comprobar(
  "una carátula negra pierde contra alguien hablando",
  puntuar(caratula(5)).puntos < puntuar(hablando(600)).puntos,
  `${puntuar(caratula(5)).puntos} vs ${puntuar(hablando(600)).puntos}`,
)
comprobar(
  "y pierde incluso contra una cara pequeña y a contraluz",
  puntuar(caratula(5)).puntos <
    puntuar(frame(600, { caras: [cara({ alto: 0.07, certeza: 0.78 })], luz: 0.14 })).puntos,
)
comprobar(
  "ningún fotograma sin cara llega a 35",
  [caratula(5), frame(100), frame(200, { luz: 0.9, variedad: 0.9 })]
    .every((f) => puntuar(f).puntos < 35),
)
comprobar(
  "y ninguno con cara baja de 35",
  [hablando(100), frame(200, { caras: [cara({ alto: 0.03, certeza: 0.3 })], luz: 0.02 })]
    .every((f) => puntuar(f).puntos >= 35),
)

console.log("\n═══ 5 · QUÉ HACE MEJOR A UNA CARA QUE A OTRA ═══\n")
const puntos = (f) => puntuar(f).puntos
comprobar(
  "un plano medio gana a una cabeza diminuta",
  puntos(hablando(100)) > puntos(frame(100, { caras: [cara({ alto: 0.05, ancho: 0.04 })] })),
)
comprobar(
  "un plano medio gana a un primerísimo plano que llena el cuadro",
  puntos(hablando(100)) > puntos(frame(100, { caras: [cara({ y: 0.0, alto: 0.95, ancho: 0.7, x: 0.15 })] })),
)
comprobar(
  "centrada gana a pegada al borde",
  puntos(hablando(100)) > puntos(frame(100, { caras: [cara({ x: 0.0, ancho: 0.20 })] })),
)
comprobar(
  "bien iluminada gana a un fundido a negro",
  puntos(hablando(100)) > puntos(hablando(100, { luz: 0.03 })),
)
comprobar(
  "bien iluminada gana a un contraluz quemado",
  puntos(hablando(100)) > puntos(hablando(100, { luz: 0.97 })),
)
comprobar(
  "el detector seguro gana al dudoso",
  puntos(hablando(100)) > puntos(frame(100, { caras: [cara({ certeza: 0.40 })] })),
)
comprobar(
  "una persona gana a cuatro",
  puntos(hablando(100)) >
    puntos(frame(100, { caras: [cara(), cara({ x: 0.1 }), cara({ x: 0.7 }), cara({ x: 0.25 })] })),
)
comprobar("la nota nunca pasa de 100", puntos(hablando(100)) <= 100)
comprobar("ni baja de 0", [caratula(1), frame(1, { luz: -5, variedad: -5 })].every((f) => puntos(f) >= 0))
comprobar("datos corruptos no revientan", Number.isFinite(puntos(frame(1, { luz: NaN, variedad: NaN }))))

console.log("\n═══ 6 · CUATRO PROPUESTAS, NO CUATRO VECES LA MISMA ═══\n")
// En un plano fijo los mejores fotogramas son vecinos. Si no se separan,
// se enseñan cuatro fotos idénticas y se llama a eso «elige».
{
  const seguidos = [100, 102, 104, 106, 108, 400, 700, 1000].map((s) => hablando(s))
  const props = proponerPortadas(seguidos)
  comprobar("salen cuatro", props.length === CUANTOS_SE_PROPONEN, `salieron ${props.length}`)
  const minima = Math.min(...props.slice(1).map((p, i) => p.segundo - props[i].segundo))
  comprobar("separadas en el tiempo", minima >= 45, `la menor distancia fue ${minima}s`)
  comprobar("ordenadas por momento del encuentro", props.every((p, i) => i === 0 || p.segundo > props[i - 1].segundo))
}
{
  // Si TODO el vídeo es un plano de diez segundos, más vale proponer cuatro
  // parecidos que dos: el margen se relaja solo.
  const apinados = [100, 101, 102, 103, 104, 105].map((s) => hablando(s))
  const props = elegirPropuestas(apinados)
  comprobar("si no caben separadas, se relaja el margen", props.length === 4, `salieron ${props.length}`)
}
{
  const pocos = [hablando(100), hablando(500)]
  comprobar("con dos fotogramas se proponen dos", elegirPropuestas(pocos).length === 2)
  comprobar("sin ninguno, ninguna", elegirPropuestas([]).length === 0)
}

console.log("\n═══ 7 · UN ENCUENTRO DE VERDAD ═══\n")
// Como el del 29 de noviembre: carátula al principio, diapositivas en medio,
// y José hablando a cámara en varios tramos.
{
  const encuentro = [
    caratula(12), caratula(60), caratula(120),
    frame(300, { caras: [], luz: 0.75, variedad: 0.30 }),   // una diapositiva
    hablando(600),
    frame(900, { caras: [], luz: 0.75, variedad: 0.30 }),   // otra diapositiva
    hablando(1200, { luz: 0.50 }),
    frame(1500, { caras: [cara({ alto: 0.06 })] }),         // plano general
    hablando(1800),
    frame(2100, { caras: [], luz: 0.02, variedad: 0.01 }),  // negro del final
  ]
  const props = proponerPortadas(encuentro)
  comprobar("hay alguien en las propuestas", hayAlguienEn(props))
  comprobar("ninguna propuesta es la carátula", props.every((p) => p.segundo > 120), JSON.stringify(props.map((p) => p.segundo)))
  comprobar("ninguna es el negro del final", props.every((p) => p.segundo !== 2100))
  comprobar("ninguna es una diapositiva", props.every((p) => p.caras.length > 0))
  const mejor = [...props].sort((a, b) => b.puntos - a.puntos)[0]
  comprobar("la mejor es un plano de él hablando", [600, 1200, 1800].includes(mejor.segundo), `fue el segundo ${mejor.segundo}`)
}
{
  // Una meditación con paisajes: ni una cara en todo el vídeo. Hay que
  // proponer algo igualmente, y lo mejor es lo que más se vea.
  const paisajes = [
    frame(100, { luz: 0.02, variedad: 0.02 }),
    frame(400, { luz: 0.55, variedad: 0.80 }),
    frame(700, { luz: 0.50, variedad: 0.75 }),
    frame(1000, { luz: 0.99, variedad: 0.05 }),
  ]
  const props = proponerPortadas(paisajes)
  comprobar("sin ninguna cara se propone igual", props.length === 4)
  comprobar("y se puede decir que no hay nadie", hayAlguienEn(props) === false)
  const mejor = [...props].sort((a, b) => b.puntos - a.puntos)[0]
  comprobar("gana el más luminoso y colorido, no el negro", mejor.segundo === 400 || mejor.segundo === 700, `fue ${mejor.segundo}`)
}

console.log("\n═══ 8 · LO QUE SE LE DICE A QUIEN PUBLICA ═══\n")
comprobar("un plano bueno se describe como tal", puntuar(hablando(600)).porque.includes("buen plano"))
comprobar("un primerísimo plano se avisa", puntuar(frame(1, { caras: [cara({ alto: 0.8, y: 0.1 })] })).porque.includes("muy cerca"))
comprobar("un plano general se avisa", puntuar(frame(1, { caras: [cara({ alto: 0.06 })] })).porque.includes("de lejos"))
comprobar("lo oscuro se avisa", puntuar(hablando(1, { luz: 0.05 })).porque.includes("oscuro"))
comprobar("varias personas se cuentan", puntuar(frame(1, { caras: [cara(), cara({ x: 0.7 })] })).porque.includes("2 personas"))
comprobar("y sin cara se dice sin rodeos", puntuar(caratula(1)).porque === "sin cara")

console.log("\n═══ 9 · LA PORTADA ELEGIDA A MANO NO SE PIERDE ═══\n")
// Corregir una errata en el código de VTurb borraba la portada elegida, y
// nadie relacionaría una cosa con la otra.
const MIA = "https://media.los144000.com/portadas/1764000000-ab12cd34.jpg"
const DE_VTURB = "https://images.converteai.net/abc123def/players/xyz789uvw/cover.jpg"
const OTRA_VTURB = "https://images.converteai.net/nuevo111/players/nuevo222/cover.jpg"

comprobar("la nuestra se reconoce", esPortadaPropia(MIA) === true)
comprobar("la de VTurb también", esPortadaPropia(DE_VTURB) === false)
comprobar("nada no es de nadie", esPortadaPropia(null) === false)
comprobar("un texto cualquiera tampoco", esPortadaPropia("portada.jpg") === false)
comprobar("ni una ruta relativa", esPortadaPropia("/portadas/x.jpg") === false)
comprobar("ni http sin cifrar", esPortadaPropia("http://media.los144000.com/portadas/x.jpg") === false)
comprobar("ni un javascript:", esPortadaPropia("javascript:alert(1)") === false)

comprobar("al cambiar el vídeo, la mía se queda", portadaTrasCambiarVideo(MIA, OTRA_VTURB) === MIA)
comprobar("la de VTurb vieja se sustituye", portadaTrasCambiarVideo(DE_VTURB, OTRA_VTURB) === OTRA_VTURB)
comprobar("si no había ninguna, entra la nueva", portadaTrasCambiarVideo(null, OTRA_VTURB) === OTRA_VTURB)
comprobar("la mía aguanta aunque el vídeo nuevo no traiga portada", portadaTrasCambiarVideo(MIA, null) === MIA)
comprobar("y sin nada por ningún lado queda nada", portadaTrasCambiarVideo(null, null) === null)

console.log("\n═══ 10 · QUÉ DIRECCIONES SE ACEPTAN DEL PANEL ═══\n")
// Esta dirección acaba en la previsualización de Telegram y WhatsApp.
// Aceptar cualquiera sería dejar que el enlace de un encuentro enseñe una
// imagen alojada donde sea.
const BASE = "https://media.los144000.com"
comprobar("la de nuestro almacén, sí", portadaAceptable(MIA, BASE) === true)
comprobar("otro dominio, no", portadaAceptable("https://malo.example/portadas/x.jpg", BASE) === false)
comprobar("nuestro dominio pero otra carpeta, no", portadaAceptable(BASE + "/forum/x.jpg", BASE) === false)
comprobar("un subdominio parecido, no", portadaAceptable("https://media.los144000.com.malo.example/portadas/x.jpg", BASE) === false)
comprobar("sin cifrar, no", portadaAceptable("http://media.los144000.com/portadas/x.jpg", BASE) === false)
comprobar("la de VTurb tampoco pasa por aquí", portadaAceptable(DE_VTURB, BASE) === false)
comprobar("nada, no", portadaAceptable(null, BASE) === false)
comprobar("un número, no", portadaAceptable(42, BASE) === false)
comprobar("sin base configurada no se acepta nada", portadaAceptable(MIA, "") === false)


console.log(`\n═══ ${pasadas} pasadas · ${fallos} fallos ═══\n`)
process.exit(fallos > 0 ? 1 : 0)
