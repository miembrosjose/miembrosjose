"use client"

// Hero da home com vídeo de fundo cinematográfico.
//
// Comportamento:
//  - Fundo estilo Netflix: reproduz MUTED em LOOP sempre que o Hero está
//    visível (não congela mais no último frame).
//  - Quando user clica "Saltar Intro" no overlay, callback síncrono no shell
//    aciona video.muted=false + video.play() — gesture válido permite áudio.
//  - Se o autoplay for bloqueado (Modo Bajo Consumo iOS / navegador embebido),
//    pinta um frame-poster (#t=0.1 + seek) em vez de fundo preto.
//  - IntersectionObserver pausa o vídeo quando o Hero sai do viewport (perf) e
//    re-toca ao voltar.

import { Play } from "lucide-react"
import { forwardRef, useEffect, useRef, useState } from "react"
import { HERO_VIDEO_URL } from "../_lib/hero-media"
import styles from "./hero.module.css"

type HeroProps = {
  badge?: string
  title?: string
  description?: string
  progressLabel?: string
  progressPct?: number
  /** Texto do botão primário — "Continuar Viendo" se started, "Asistir" se não. */
  continueLabel?: string
  onContinue?: () => void
  onMoreInfo?: () => void
  visible?: boolean
}

export const Hero = forwardRef<HTMLVideoElement, HeroProps>(function Hero(
  {
    badge = "EN DESTACADO",
    title,
    // ── POR QUÉ UNA FRASE Y NO UN PÁRRAFO ────────────────────────────────
    // Aquí había cuatro líneas sobre el olvido y la gran transición. Está
    // bien escrito, pero lo lee quien ya entró: esta gente paga todos los
    // meses y viene a seguir por donde iba, no a que le cuenten otra vez de
    // qué va. El párrafo empujaba el botón media pantalla hacia abajo.
    //
    // Ese texto NO vive en ningún otro sitio del código: sale de aquí y ya.
    // Si hay que conservarlo, su sitio es la presentación de la serie
    // (SeriesInfoModal), cuya descripción se edita desde el panel y se guarda
    // en la base de datos — no se vuelve a escribir a mano en este archivo.
    description = "Continúa tu camino iniciático.",
    progressLabel = "Temporada — · Episodio —",
    progressPct = 0,
    continueLabel = "Continuar Viendo",
    onContinue,
    visible = true,
  },
  ref
) {
  // Internal ref usado quando o caller não passa um forwardRef
  const localVideoRef = useRef<HTMLVideoElement | null>(null)

  // Compatível com forwardRef + uso interno: aplica em ambos
  const setRefs = (el: HTMLVideoElement | null) => {
    localVideoRef.current = el
    if (typeof ref === "function") ref(el)
    else if (ref) ref.current = el
  }

  // Video del banner gestionable desde admin (site_texts "hero.video").
  // Fallback a HERO_VIDEO_URL si no hay override → nunca queda vacío.
  const [heroVideo, setHeroVideo] = useState("")
  useEffect(() => {
    let cancelled = false
    fetch("/api/site-texts", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.overrides) {
          setHeroVideo((d.overrides as Record<string, string>)["hero.video"] || "")
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  // Cuando llega una URL gestionada distinta, recarga el <video> y reproduce.
  useEffect(() => {
    const v = localVideoRef.current
    if (!v || !heroVideo) return
    try { v.load(); v.muted = true; v.play().catch(() => {}) } catch { /* ignora */ }
  }, [heroVideo])
  const effectiveVideo = heroVideo || HERO_VIDEO_URL

  useEffect(() => {
    const video = localVideoRef.current
    if (!video) return

    // Pinta um frame (poster) quando o autoplay é bloqueado (ex: Modo Bajo
    // Consumo do iOS, navegador embebido). Sem isto o fundo fica PRETO. Um
    // pequeno seek força o decode+paint do frame.
    function paintFirstFrame() {
      if (!video) return
      try {
        if (video.readyState >= 1) {
          video.currentTime = Math.min(0.1, (video.duration || 1) - 0.01)
        }
      } catch {
        // ignora
      }
    }

    // Fundo estilo Netflix: reproduz muted em loop. Não congela mais no último
    // frame (antes usava flags de sessão que deixavam o vídeo parado ao voltar).
    function playMuted() {
      if (!video) return
      video.muted = true
      video.play().catch(() => {
        // Autoplay bloqueado (Bajo Consumo iOS / embebido) → ao menos frame
        paintFirstFrame()
      })
    }

    if (video.readyState >= 1) {
      playMuted()
    } else {
      video.addEventListener("loadedmetadata", playMuted, { once: true })
    }

    // Transición suave del LOOP: el vídeo salta de forma dura del último frame
    // al primero (corte visible). Bajamos la opacidad en los ~0.8s finales y la
    // subimos en los ~0.8s iniciales, de modo que el empalme ocurre mientras el
    // vídeo está atenuado → el loop se ve como un fundido, no como un corte.
    // La transición CSS (opacity) suaviza entre los pocos ticks de timeupdate.
    const FADE = 0.8 // segundos de fundido a cada extremo
    const FLOOR = 0.45 // opacidad mínima en el empalme (no llega a negro)
    function handleTimeUpdate() {
      if (!video) return
      const dur = video.duration
      if (!isFinite(dur) || dur <= FADE * 2) {
        video.style.opacity = "1"
        return
      }
      const t = video.currentTime
      const rem = dur - t
      let op = 1
      if (t < FADE) op = FLOOR + (1 - FLOOR) * (t / FADE)
      else if (rem < FADE) op = FLOOR + (1 - FLOOR) * (rem / FADE)
      video.style.opacity = op.toFixed(3)
    }
    video.addEventListener("timeupdate", handleTimeUpdate)

    // IntersectionObserver: pausa o vídeo quando hero sai do viewport
    // (user scrollou pra baixo pra ver temporadas/forum) pra economizar
    // CPU/GPU, e re-toca quando volta a ficar visível.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!video) return
        if (entry.isIntersecting) {
          if (video.paused) playMuted()
        } else {
          if (!video.paused) video.pause()
        }
      },
      { threshold: 0.1 }, // pausa quando <10% do hero está visível
    )
    observer.observe(video)

    return () => {
      video.removeEventListener("loadedmetadata", playMuted)
      video.removeEventListener("timeupdate", handleTimeUpdate)
      observer.disconnect()
    }
  }, [])

  // Toca o vídeo SEMPRE que o Hero fica visível, não importa como o intro
  // terminou (pulado com gesture OU deixado rodar até o fim). Se o autoplay
  // for bloqueado (Bajo Consumo iOS), pelo menos garante o frame-poster.
  useEffect(() => {
    const video = localVideoRef.current
    if (!video || !visible) return
    if (video.paused) {
      video.muted = true
      video.play().catch(() => {
        // Autoplay bloqueado → força o primeiro frame pra não ficar preto
        try {
          if (video.readyState >= 1) {
            video.currentTime = Math.min(0.1, (video.duration || 1) - 0.01)
          }
        } catch {
          // ignora
        }
      })
    }
  }, [visible])

  return (
    <section
      className={styles.hero}
      style={{ display: visible ? "flex" : "none" }}
    >
      <div className={styles.bg}>
        <video
          ref={setRefs}
          muted
          loop
          playsInline
          preload="auto"
        >
          {/* #t=0.1 → iOS usa esse frame como poster quando o autoplay é
              bloqueado (Bajo Consumo/embebido), evitando fundo preto. */}
          <source src={`${effectiveVideo}#t=0.1`} type="video/mp4" />
        </video>
      </div>

      <div className={styles.content}>
        <span className={styles.badge}>{badge}</span>
        <h1 className={styles.title}>
          {title ? (
            <>{title}</>
          ) : (
            <>
              Los 144000
            </>
          )}
        </h1>
        <p className={styles.description}>{description}</p>

        {/* Dónde se quedó, en un renglón. Sin nada empezado no se dibuja: a
            quien acaba de entrar no se le recibe con un 0 %. */}
        {progressPct > 0 && (
          <p className={styles.avance}>
            {progressLabel} · {Math.round(progressPct)}% del camino
          </p>
        )}

        <div className={styles.actions}>
          <button type="button" className={styles.btnPrimary} onClick={onContinue}>
            <Play size={18} fill="currentColor" />
            {continueLabel}
          </button>
        </div>
      </div>
    </section>
  )
})
