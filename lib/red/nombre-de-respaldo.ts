// ═══════════════════════════════════════════════════════════════════════════
//  EL NOMBRE DE QUIEN NO ESTÁ EN EL DIRECTORIO
// ═══════════════════════════════════════════════════════════════════════════
//
// El nombre que se enseña en La Red sale de `member_location`, la tabla del
// directorio. Esa fila solo se crea cuando alguien elige su ubicación, y la
// ubicación es opcional en el alta: quien la salta guarda su nombre y su foto
// en la cuenta, pero no tiene ficha de directorio. Está escrito a propósito en
// `docs/sql/red_v2_directorio.sql`: «no crea directorio para quien no ha
// completado su ubicación».
//
// La consecuencia no estaba buscada: esas personas salían como «Miembro», sin
// nombre y sin cara, cada vez que confirmaban asistencia a un encuentro. El
// 23-12-2026 eran 16 de 144 cuentas, una de cada nueve.
//
// Esto lo arregla leyendo el nombre de la cuenta para quien no tenga ficha.
//
// ── POR QUÉ DE UNA EN UNA Y NO TODAS DE GOLPE ─────────────────────────────
// `listUsers()` trae las cuentas enteras y hay que paginarlas; para una lista
// de asistentes sería traer centenares de filas para rescatar una. Aquí se
// piden solo los que faltan, que casi siempre son cero o uno. El tope existe
// para que un encuentro multitudinario no dispare cien llamadas.
//
// ── POR QUÉ NO SE USA EL CORREO ───────────────────────────────────────────
// Sería fácil poner lo que va antes de la arroba, y se hace en el listado de
// miembros. Aquí no: esa parte del correo suele ser el nombre real o el
// usuario de alguien, y esta lista la ven todos los asistentes de un
// encuentro. Quien no puso nombre sale como «Miembro», que es anónimo pero
// honesto.

import { getSupabaseAdmin } from "@/lib/supabase/admin"

/** Lo que se rescata de una cuenta sin ficha de directorio. */
export type NombreDeRespaldo = {
  nombre: string
  avatar: string | null
  username: string | null
}

/** Cuántas cuentas se miran como mucho en una sola petición. */
const TOPE = 12

/**
 * Para los ids que NO tienen ficha de directorio, el nombre y la foto que
 * guardaron en su cuenta. Los que no se encuentren, o los que pasen del tope,
 * simplemente no salen en el mapa y quien llama usará su propio genérico.
 *
 * Nunca lanza: quedarse sin nombre de respaldo es peor que la lista entera
 * rota, así que un fallo aquí devuelve lo que haya conseguido.
 */
export async function nombresDeRespaldo(
  ids: string[],
): Promise<Map<string, NombreDeRespaldo>> {
  const fuera = new Map<string, NombreDeRespaldo>()
  const unicos = [...new Set(ids)].slice(0, TOPE)
  if (unicos.length === 0) return fuera

  let admin: ReturnType<typeof getSupabaseAdmin>
  try {
    admin = getSupabaseAdmin()
  } catch (e) {
    console.warn("[nombresDeRespaldo] sin cliente admin:", e instanceof Error ? e.message : e)
    return fuera
  }

  await Promise.all(
    unicos.map(async (id) => {
      try {
        const { data, error } = await admin.auth.admin.getUserById(id)
        if (error || !data?.user) return
        const meta = (data.user.user_metadata || {}) as {
          full_name?: string
          name?: string
          username?: string
          avatar_url?: string
          picture?: string
        }
        const nombre = (meta.full_name || meta.name || "").trim()
        if (!nombre) return
        fuera.set(id, {
          nombre,
          avatar: meta.avatar_url || meta.picture || null,
          username: meta.username || null,
        })
      } catch (e) {
        console.warn("[nombresDeRespaldo]", id, e instanceof Error ? e.message : e)
      }
    }),
  )

  return fuera
}
