"use client"

// EL BANNER DE UN ENCUENTRO — subirlo, verlo y quitarlo.
//
// Se sube al momento, no al guardar el formulario. Es a propósito: así se ve
// enseguida si la imagen se lee bien recortada a 16:9, que es como va a salir
// en la tarjeta, y no después de haber guardado y recargado.
//
// La imagen se convierte a WebP en el navegador antes de viajar (lo hace
// uploadMedia), así que una foto de doce megas del móvil llega como unos
// doscientos kilobytes.
//
// La dirección que devuelve el servidor es de NUESTRO almacenamiento, y es la
// única que el servidor acepta después al guardar el encuentro: no hay campo
// para pegar la dirección de una imagen de otro sitio, y no es un olvido.
// Una imagen alojada fuera desaparece el día que el otro sitio la borra.

import { useRef, useState } from "react"
import { ImagePlus, Loader2, Trash2, AlertTriangle } from "lucide-react"
import { uploadMedia } from "../_lib/media-upload"
import styles from "./subir-banner.module.css"

const MAX_MB = 8

export function SubirBanner({
  actual,
  onCambio,
}: {
  actual: string | null
  /** Se llama con la dirección ya subida, o con null al quitarla. */
  onCambio: (url: string | null) => void
}) {
  const [subiendo, setSubiendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [encima, setEncima] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const subir = async (file: File) => {
    setError(null)
    if (!file.type.startsWith("image/")) {
      setError("Eso no es una imagen.")
      return
    }
    // Se comprueba antes de convertir: avisar en un segundo es mejor que
    // tener el navegador medio minuto trabajando para después decir que no.
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`Pesa ${Math.round(file.size / 1024 / 1024)} MB; el tope son ${MAX_MB} MB.`)
      return
    }
    setSubiendo(true)
    try {
      const r = await uploadMedia(file, "misc", "/api/red/encuentros/portada")
      onCambio(r.url)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir")
    } finally {
      setSubiendo(false)
      // Se limpia para que elegir OTRA VEZ el mismo archivo vuelva a disparar
      // el evento. Sin esto, quien corrige la imagen y reelige la misma no ve
      // pasar nada.
      if (input.current) input.current.value = ""
    }
  }

  return (
    <div className={styles.bloque}>
      <span className={styles.etiqueta}>Banner del encuentro</span>

      {actual ? (
        <div className={styles.conImagen}>
          {/* <img> y no next/image: la dirección es de nuestro almacenamiento
              y las imágenes van sin optimizar en este proyecto. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={actual} alt="" className={styles.muestra} />
          <div className={styles.sobreImagen}>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className={styles.accionSobre}
              disabled={subiendo}
            >
              {subiendo ? <Loader2 size={13} className={styles.gira} aria-hidden /> : <ImagePlus size={13} aria-hidden />}
              Cambiar
            </button>
            <button
              type="button"
              onClick={() => { setError(null); onCambio(null) }}
              className={styles.accionSobre}
              disabled={subiendo}
            >
              <Trash2 size={13} aria-hidden /> Quitar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setEncima(true) }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => {
            e.preventDefault()
            setEncima(false)
            const f = e.dataTransfer.files?.[0]
            if (f) subir(f)
          }}
          className={`${styles.zona} ${encima ? styles.zonaEncima : ""}`}
          disabled={subiendo}
        >
          {subiendo ? (
            <><Loader2 size={18} className={styles.gira} aria-hidden /> Subiendo…</>
          ) : (
            <>
              <ImagePlus size={18} aria-hidden />
              <span className={styles.zonaTitulo}>Sube una imagen o suéltala aquí</span>
              <span className={styles.zonaPie}>
                Se recorta apaisada, así que lo importante va al centro. Sin
                imagen, la tarjeta dibuja su degradado.
              </span>
            </>
          )}
        </button>
      )}

      {error && (
        <p className={styles.error} role="status">
          <AlertTriangle size={13} aria-hidden /> {error}
        </p>
      )}

      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) subir(f)
        }}
      />
    </div>
  )
}
