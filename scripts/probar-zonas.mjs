// ═══════════════════════════════════════════════════════════════════════════
//  LAS ZONAS HORARIAS · la prueba
// ═══════════════════════════════════════════════════════════════════════════
//
//   npm run probar:zonas
//
// POR QUÉ ESTA PRUEBA EXISTE
//   De aquí sale la hora a la que la gente se presenta a un directo. Un fallo
//   no se ve al guardar: se ve el domingo, cuando media Red entra siete horas
//   tarde. No hay forma de deshacerlo.
//
//   Lo que más cuidado pide es el horario de verano. España y Chile cambian
//   dos veces al año, y Chile lo hace al revés que España porque está en el
//   otro hemisferio. Un cálculo con un desfase fijo acierta medio año.

import { fileURLToPath, pathToFileURL } from "node:url"
import { dirname, join } from "node:path"

const aqui = dirname(fileURLToPath(import.meta.url))
const ruta = join(aqui, "..", "lib", "zonas.ts")
const {
  ZONAS_HORARIAS, ZONA_POR_DEFECTO, zonaConocida, nombreDeZona,
  instanteEnZona, paredEnZona, mismaHoraEn,
} = await import(pathToFileURL(ruta).href)

let pasadas = 0
let fallos = 0
function comprobar(titulo, condicion, detalle = "") {
  if (condicion) { pasadas++; console.log(`  ok    ${titulo}`) }
  else { fallos++; console.log(`  FALLA ${titulo}${detalle ? "  → " + detalle : ""}`) }
}
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b)

console.log("\n═══ 1 · EL CASO QUE LO MOTIVÓ ═══\n")
// El directo del 29-11-2026: «10:00 hora de México». México no tiene horario
// de verano desde 2022, así que es UTC−6 todo el año.
comprobar(
  "10:00 en México son las 16:00 universales",
  instanteEnZona("2026-11-29", "10:00", "America/Mexico_City") === "2026-11-29T16:00:00.000Z",
  String(instanteEnZona("2026-11-29", "10:00", "America/Mexico_City")),
)
comprobar(
  "y las 17:00 en España",
  new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", hour12: false })
    .format(new Date("2026-11-29T16:00:00.000Z")) === "17",
)
comprobar(
  "...que es justo el fallo que había: teclear 10:00 desde Madrid",
  instanteEnZona("2026-11-29", "10:00", "Europe/Madrid") === "2026-11-29T09:00:00.000Z",
)

console.log("\n═══ 2 · EL HORARIO DE VERANO ═══\n")
// España en invierno va +1 y en verano +2. Un desfase fijo acierta medio año.
comprobar("España en noviembre, +1",
  instanteEnZona("2026-11-29", "10:00", "Europe/Madrid") === "2026-11-29T09:00:00.000Z")
comprobar("España en julio, +2",
  instanteEnZona("2026-07-05", "10:00", "Europe/Madrid") === "2026-07-05T08:00:00.000Z")
// Chile está en el otro hemisferio: su verano es nuestro invierno.
comprobar("Chile en noviembre, −3",
  instanteEnZona("2026-11-29", "10:00", "America/Santiago") === "2026-11-29T13:00:00.000Z")
comprobar("Chile en julio, −4",
  instanteEnZona("2026-07-05", "10:00", "America/Santiago") === "2026-07-05T14:00:00.000Z")
// México ya no cambia la hora. Si alguien lo «arreglara», esto lo caza.
comprobar("México no cambia en verano",
  instanteEnZona("2026-07-05", "10:00", "America/Mexico_City") === "2026-07-05T16:00:00.000Z")

console.log("\n═══ 3 · IR Y VOLVER SIN PERDER NADA ═══\n")
// Es lo que pasa al EDITAR: se lee a la casilla y se vuelve a guardar. Si no
// cerrara el círculo, abrir una convocatoria y darle a guardar la movería.
{
  let todas = true
  const detalles = []
  for (const z of ZONAS_HORARIAS.map((x) => x.id)) {
    for (const [f, h] of [["2026-01-15", "09:30"], ["2026-07-05", "21:45"],
                          ["2026-11-29", "10:00"], ["2027-02-28", "00:00"]]) {
      const iso = instanteEnZona(f, h, z)
      const vuelta = paredEnZona(iso, z)
      if (!igual(vuelta, { fecha: f, hora: h })) {
        todas = false
        detalles.push(`${z} ${f} ${h} → ${JSON.stringify(vuelta)}`)
      }
    }
  }
  comprobar("48 idas y vueltas, ninguna mueve la hora", todas, detalles.slice(0, 3).join(" · "))
}

console.log("\n═══ 4 · LA MEDIANOCHE ═══\n")
// En algunos entornos Intl dice «24» en vez de «00» a medianoche, y sin el
// módulo 24 la fecha se iría un día entero.
comprobar("las 00:00 no se van al día siguiente",
  instanteEnZona("2026-11-29", "00:00", "America/Mexico_City") === "2026-11-29T06:00:00.000Z",
  String(instanteEnZona("2026-11-29", "00:00", "America/Mexico_City")))
comprobar("y vuelven como 00:00, no como 24:00",
  igual(paredEnZona("2026-11-29T06:00:00.000Z", "America/Mexico_City"),
        { fecha: "2026-11-29", hora: "00:00" }))

console.log("\n═══ 5 · LA HORA QUE NO EXISTE ═══\n")
// El 29-03-2026 España salta de las 02:00 a las 03:00: las 02:30 no existen.
// No se puede «acertar», pero sí no reventar ni irse a otro día.
{
  const iso = instanteEnZona("2026-03-29", "02:30", "Europe/Madrid")
  comprobar("una hora inexistente devuelve algo válido",
    typeof iso === "string" && Number.isFinite(new Date(iso).getTime()), String(iso))
  const v = paredEnZona(iso, "Europe/Madrid")
  comprobar("y cae en el mismo día, no en otro", v?.fecha === "2026-03-29", JSON.stringify(v))
}

console.log("\n═══ 6 · LA BASURA NO PASA ═══\n")
comprobar("fecha mal escrita", instanteEnZona("29/11/2026", "10:00", "America/Mexico_City") === null)
comprobar("hora mal escrita", instanteEnZona("2026-11-29", "10h", "America/Mexico_City") === null)
comprobar("zona inventada", instanteEnZona("2026-11-29", "10:00", "Marte/Olympus") === null)
comprobar("zona inventada tampoco al leer",
  paredEnZona("2026-11-29T16:00:00.000Z", "Marte/Olympus") === null)
comprobar("un instante que no lo es", paredEnZona("no soy una fecha", "Europe/Madrid") === null)
comprobar("zonaConocida dice que no", zonaConocida("Marte/Olympus") === false)
comprobar("y que sí", zonaConocida("America/Mexico_City") === true)

console.log("\n═══ 7 · CÓMO SE NOMBRA DELANTE DE ALGUIEN ═══\n")
// «Mexico City» sin acento y con el nombre de la ciudad en vez del país es
// lo que salía antes, partiendo el identificador por la barra.
comprobar("México, no «Mexico City»", nombreDeZona("America/Mexico_City") === "México")
comprobar("España, no «Madrid»", nombreDeZona("Europe/Madrid") === "España")
comprobar("Argentina, no «Buenos Aires»",
  nombreDeZona("America/Argentina/Buenos_Aires") === "Argentina")
comprobar("una que no está en la lista se apaña", nombreDeZona("Asia/Tokyo") === "Tokyo")
comprobar("y nada no revienta", nombreDeZona(null) === "")

console.log("\n═══ 8 · LA LISTA DEL PANEL ═══\n")
comprobar("la de casa está en la lista", ZONAS_HORARIAS.some((z) => z.id === ZONA_POR_DEFECTO))
comprobar("la de casa es México", ZONA_POR_DEFECTO === "America/Mexico_City")
comprobar("todas existen de verdad", ZONAS_HORARIAS.every((z) => zonaConocida(z.id)))
comprobar("ninguna sin nombre corto", ZONAS_HORARIAS.every((z) => (z.corto || "").length > 1))
comprobar("ningún identificador repetido",
  new Set(ZONAS_HORARIAS.map((z) => z.id)).size === ZONAS_HORARIAS.length)

console.log("\n═══ 9 · LA MISMA HORA EN VARIOS SITIOS ═══\n")
{
  const filas = mismaHoraEn("2026-11-29T16:00:00.000Z",
    ["America/Mexico_City", "America/Bogota", "America/Argentina/Buenos_Aires", "Europe/Madrid"])
  comprobar("salen las cuatro", filas.length === 4)
  comprobar("en el orden pedido", filas[0].nombre === "México" && filas[3].nombre === "España")
  comprobar("México a las 10", filas[0].cuando.includes("10:00"), filas[0].cuando)
  comprobar("Colombia a las 11", filas[1].cuando.includes("11:00"), filas[1].cuando)
  comprobar("Argentina a las 13", filas[2].cuando.includes("13:00"), filas[2].cuando)
  comprobar("España a las 17", filas[3].cuando.includes("17:00"), filas[3].cuando)
  comprobar("una zona inventada se cae sola, no tira la fila entera",
    mismaHoraEn("2026-11-29T16:00:00.000Z", ["Marte/Olympus", "Europe/Madrid"]).length === 1)
  comprobar("un instante que no lo es no devuelve nada",
    mismaHoraEn("cualquier cosa", ["Europe/Madrid"]).length === 0)
}

console.log(`\n═══ ${pasadas} pasadas · ${fallos} fallos ═══\n`)
process.exit(fallos > 0 ? 1 : 0)
