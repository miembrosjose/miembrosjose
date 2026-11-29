"use client"

// ═══════════════════════════════════════════════════════════════════════════
//  ELEGIR LA PORTADA · suelta el vídeo, sal tú en la tarjeta
// ═══════════════════════════════════════════════════════════════════════════
//
// ── EL PROBLEMA ───────────────────────────────────────────────────────────
// El vídeo vive en VTurb y VTurb elige la portada. Suele coger algo del
// principio, y el principio de un encuentro es la carátula: fondo negro con
// el nombre escrito. En el archivo de la Red eso se ve como una tarjeta rota
// al lado de las que sí tienen cara.
//
// ── CÓMO SE RESUELVE SIN SUBIR UN GIGABYTE DOS VECES ──────────────────────
// El archivo NO se sube. Se abre con una dirección local que solo existe en
// esta pestaña, se mira en veinticuatro momentos repartidos, y se buscan
// caras en cada uno. De todo eso sale UNA imagen de unos 60 KB, y es lo
// único que viaja.
//
// ── POR QUÉ SE PROPONE Y NO SE DECIDE ─────────────────────────────────────
// Porque el detector sabe dónde hay una cara, no si ese gesto es el que
// quieres enseñar. Sale con la boca abierta en la mitad de los fotogramas de
// cualquiera que esté hablando. Así que el ordenador descarta —carátulas,
// diapositivas, fundidos— y la última palabra la tiene quien publica.

import { useCallback, useEffect, useRef, useState } from "react"
import { ImageIcon, Loader2, AlertTriangle, RotateCcw, X } from "lucide-react"
import { proponerPortadas, hayAlguienEn, type Candidato } from "@/lib/red/portada"
import type { FotogramaMirado, Avance } from "../_lib/mirar-video"

type Props = {
  /** La portada que ya tiene, si tiene. Para poder enseñarla y quitarla. */
  actual?: string | null
  /** Se llama con la dirección ya guardada, o con null al quitarla. */
  onElegida: (url: string | null) => void
}

type Propuesta = Candidato & { muestra: string }

type Estado =
  | { fase: "quieto" }
  | { fase: "mirando"; texto: string; parte: number }
  | { fase: "eligiendo"; propuestas: Propuesta[]; hayCara: boolean }
  | { fase: "guardando" }
  | { fase: "error"; texto: string }

const TEXTO_DE_FASE: Record<Avance["fase"], string> = {
  abriendo: "Abriendo el vídeo…",
  cargando_modelo: "Preparando el detector…",
  mirando: "Buscando dónde apareces…",
  listo: "Ya está",
}

export function SelectorDePortada({ actual, onElegida }: Props) {
  const [estado, setEstado] = useState<Estado>({ fase: "quieto" })
  const [encima, setEncima] = useState(false)
  // Se guarda para poder sacar la portada en calidad buena del segundo que
  // se elija, sin volver a leer el archivo entero.
  const miradaRef = useRef<{ sacarPortada: (s: number) => Promise<Blob | null>; soltar: () => void } | null>(null)

  const soltarVideo = useCallback(() => {
    miradaRef.current?.soltar()
    miradaRef.current = null
  }, [])

  // Un vídeo abierto retiene memoria. Si se cierra el formulario a medias,
  // se suelta igual.
  useEffect(() => soltarVideo, [soltarVideo])

  async function recibir(archivo: File | undefined | null) {
    if (!archivo) return
    if (!archivo.type.startsWith("video/")) {
      setEstado({ fase: "error", texto: "Eso no es un vídeo. Arrastra el archivo del encuentro." })
      return
    }

    soltarVideo()
    setEstado({ fase: "mirando", texto: TEXTO_DE_FASE.abriendo, parte: 0 })

    try {
      // TensorFlow pesa, y no lo paga quien solo viene a escribir un título:
      // el módulo entero se trae aquí, cuando ya hay un vídeo que mirar.
      const { mirarVideo } = await import("../_lib/mirar-video")
      const mirada = await mirarVideo(archivo, (a: Avance) => {
        setEstado({ fase: "mirando", texto: TEXTO_DE_FASE[a.fase], parte: a.parte })
      })
      miradaRef.current = mirada

      const propuestas = proponerPortadas(mirada.fotogramas).map((c) => ({
        ...c,
        muestra: (mirada.fotogramas.find((f) => f.segundo === c.segundo) as FotogramaMirado | undefined)?.muestra ?? "",
      }))

      if (propuestas.length === 0) {
        setEstado({ fase: "error", texto: "No se pudo sacar ningún fotograma de ese vídeo." })
        return
      }
      setEstado({ fase: "eligiendo", propuestas, hayCara: hayAlguienEn(propuestas) })
    } catch (e) {
      const motivo = e instanceof Error ? e.message : ""
      setEstado({
        fase: "error",
        texto:
          motivo === "no_se_puede_leer"
            ? "Tu navegador no sabe abrir ese vídeo. Si es un .mov, prueba con el .mp4."
            : motivo === "tardo_demasiado"
              ? "El vídeo tardó demasiado en abrirse. Prueba otra vez."
              : "No se pudo mirar el vídeo.",
      })
    }
  }

  async function usar(segundo: number) {
    const mirada = miradaRef.current
    if (!mirada) return
    setEstado({ fase: "guardando" })
    try {
      const imagen = await mirada.sacarPortada(segundo)
      if (!imagen) throw new Error("sin_imagen")

      const cuerpo = new FormData()
      cuerpo.append("portada", imagen, "portada.jpg")
      const r = await fetch("/api/admin/grabaciones/portada", {
        method: "POST",
        credentials: "include",
        body: cuerpo,
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || "No se pudo guardar")

      onElegida(j.url as string)
      soltarVideo()
      setEstado({ fase: "quieto" })
    } catch (e) {
      setEstado({
        fase: "error",
        texto: e instanceof Error && e.message !== "sin_imagen" ? e.message : "No se pudo guardar la portada.",
      })
    }
  }

  // ── Lo que ya está elegido ──────────────────────────────────────────────
  if (actual && estado.fase === "quieto") {
    return (
      <div className="flex items-center gap-3 border border-[#2f2f42] bg-[#0a0a14] p-2.5" style={{ borderRadius: 10 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={actual} alt="" className="h-14 w-24 shrink-0 object-cover" style={{ borderRadius: 6 }} />
        <p className="flex-1 text-[11px] leading-relaxed text-[#8b90b4]">
          Portada propia. Manda sobre la que genere VTurb, y aguanta aunque
          cambies el código del vídeo.
        </p>
        <button type="button" onClick={() => onElegida(null)} title="Quitar la portada"
          className="shrink-0 p-1.5 text-[#8b90b4] hover:text-[#fca5a5]">
          <X size={14} />
        </button>
      </div>
    )
  }

  if (estado.fase === "mirando") {
    return (
      <Marco>
        <div className="flex items-center gap-2.5">
          <Loader2 size={14} className="shrink-0 animate-spin text-[#6D4A9B]" aria-hidden />
          <span className="text-[12px] text-[#c3b2e0]">{estado.texto}</span>
        </div>
        <div className="mt-2.5 h-1 w-full overflow-hidden bg-[#1a1a28]" style={{ borderRadius: 2 }}>
          <div className="h-full bg-[#6D4A9B] transition-[width] duration-200"
            style={{ width: `${Math.round(estado.parte * 100)}%` }} />
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-[#6a6a7a]">
          El vídeo no se está subiendo. Se está mirando aquí, en tu ordenador.
        </p>
      </Marco>
    )
  }

  if (estado.fase === "guardando") {
    return (
      <Marco>
        <div className="flex items-center gap-2.5">
          <Loader2 size={14} className="animate-spin text-[#6D4A9B]" aria-hidden />
          <span className="text-[12px] text-[#c3b2e0]">Guardando la portada…</span>
        </div>
      </Marco>
    )
  }

  if (estado.fase === "eligiendo") {
    return (
      <Marco>
        <p className="mb-2.5 text-[11px] leading-relaxed text-[#a8a8c0]">
          {estado.hayCara ? (
            <>Estos son los momentos donde mejor se te ve. Elige uno.</>
          ) : (
            <span className="text-[#e0b06a]">
              No encontré ninguna cara en el vídeo. Te dejo los fotogramas más
              claros por si alguno sirve.
            </span>
          )}
        </p>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {estado.propuestas.map((p) => (
            <button key={p.segundo} type="button" onClick={() => void usar(p.segundo)}
              className="group overflow-hidden border border-[#2f2f42] text-left hover:border-[#6D4A9B]"
              style={{ borderRadius: 8 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.muestra} alt={`Minuto ${enMinutos(p.segundo)}`}
                className="aspect-video w-full object-cover" />
              <div className="px-2 py-1.5">
                <p className="text-[10px] text-[#c3b2e0] [font-family:var(--font-mono)]">
                  {enMinutos(p.segundo)}
                </p>
                <p className="truncate text-[9px] text-[#6a6a7a]" title={p.porque}>{p.porque}</p>
              </div>
            </button>
          ))}
        </div>

        <button type="button" onClick={() => { soltarVideo(); setEstado({ fase: "quieto" }) }}
          className="mt-2.5 inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-[#8b90b4] hover:text-[#F3F6FA] [font-family:var(--font-mono)]">
          <RotateCcw size={11} /> Probar con otro vídeo
        </button>
      </Marco>
    )
  }

  // ── Quieto, o con un error que no impide volver a intentarlo ────────────
  return (
    <div>
      {estado.fase === "error" && (
        <p className="mb-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-[#fca5a5]">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden />
          {estado.texto}
        </p>
      )}

      <label
        onDragOver={(e) => { e.preventDefault(); setEncima(true) }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault()
          setEncima(false)
          void recibir(e.dataTransfer.files?.[0])
        }}
        className={
          "flex cursor-pointer flex-col items-center justify-center gap-1.5 border border-dashed px-4 py-6 text-center transition-colors " +
          (encima ? "border-[#6D4A9B] bg-[#6D4A9B]/10" : "border-[#2f2f42] bg-[#0a0a14] hover:border-[#6D4A9B]/60")
        }
        style={{ borderRadius: 10 }}
      >
        <input type="file" accept="video/*" className="hidden"
          onChange={(e) => { void recibir(e.target.files?.[0]); e.target.value = "" }} />
        <ImageIcon size={18} className="text-[#6D4A9B]" aria-hidden />
        <span className="text-[12px] text-[#c3b2e0]">Arrastra aquí el vídeo del encuentro</span>
        <span className="max-w-[44ch] text-[10px] leading-relaxed text-[#6a6a7a]">
          Busca un fotograma donde aparezcas y lo pone de portada. El vídeo no
          se sube: se mira en tu ordenador y solo viaja la imagen.
        </span>
      </label>
    </div>
  )
}

function Marco({ children }: { children: React.ReactNode }) {
  return (
    <div className="border border-[#2f2f42] bg-[#0a0a14] p-3" style={{ borderRadius: 10 }}>
      {children}
    </div>
  )
}

/** 1:05:30 en una charla larga, 4:38 en una corta. */
function enMinutos(segundos: number): string {
  const t = Math.max(0, Math.round(segundos))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  const dd = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}:${dd(m)}:${dd(s)}` : `${m}:${dd(s)}`
}
