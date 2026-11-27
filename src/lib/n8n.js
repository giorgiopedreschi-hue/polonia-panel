// Emparejamiento de plantillas de flujo con los workflows reales de n8n.
// Vive fuera del componente para poder probarlo por separado (y porque
// exportar funciones desde un módulo de componentes rompe el fast refresh).

/** Quita acentos, flechas y puntuación para comparar nombres de workflow. */
export const normalizar = (s) =>
  (s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Empareja cada plantilla con un workflow real de n8n.
 *
 * Antes se comparaba solo la PRIMERA palabra del nombre: "Meta Lead Ads" y
 * "Meta → Sierra" se reducían ambos a "meta", así que las dos plantillas hacían
 * match con el mismo workflow y el botón Pausar podía apagar el equivocado.
 *
 * Ahora se exigen todas las palabras de la plantilla y cada workflow se asigna
 * a una sola plantilla, resolviendo primero las más específicas para que la de
 * más palabras se quede con el workflow que de verdad le corresponde.
 */
export function emparejar(plantillas, workflows) {
  const disponibles = Array.isArray(workflows) ? workflows : []
  const usados = new Set()
  const asignaciones = new Map()

  const porEspecificidad = [...plantillas].sort(
    (a, b) => normalizar(b.n8nName).split(' ').length - normalizar(a.n8nName).split(' ').length
  )

  for (const plantilla of porEspecificidad) {
    const palabras = normalizar(plantilla.n8nName).split(' ').filter(Boolean)
    if (palabras.length === 0) continue
    const match = disponibles.find((w) => {
      if (usados.has(w.id)) return false
      const nombre = normalizar(w.name)
      return palabras.every((p) => nombre.includes(p))
    })
    if (match) {
      usados.add(match.id)
      asignaciones.set(plantilla.id, match)
    }
  }

  return plantillas.map((f) => {
    const match = asignaciones.get(f.id)
    return {
      ...f,
      estado: match ? (match.active ? 'activo' : 'inactivo') : 'pendiente',
      workflowId: match?.id ?? null,
    }
  })
}
