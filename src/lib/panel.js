// Generación del panel de agentes que reacciona a un creativo.
//
// Antes el jurado eran 6 arquetipos fijos (frío, tibio, caliente, objeción
// precio, desconfiado, crítico), los mismos daba igual a quién le vendieras.
// El campo `segmento` se mandaba al backend como texto pero no cambiaba quién
// juzgaba: maquinaria B2B en Lima y cursos para mamás jóvenes recibían el mismo
// panel genérico.
//
// Aquí el panel se DERIVA del segmento: edad, género, ocupación y lugar salen
// de lo que escribas, y la postura se reparte según cómo se comporta un embudo
// real. El resultado es determinista — mismo segmento, mismo jurado — para que
// dos versiones de un creativo se puedan comparar contra el mismo tribunal.

export const PANEL_MIN = 6
export const PANEL_MAX = 100
export const PANEL_POR_DEFECTO = 24

/**
 * Postura frente a la oferta. Los pesos imitan un embudo real: la mayoría de
 * quien ve un anuncio está frío, y los compradores listos son minoría. Un panel
 * equilibrado al 50% daría scores optimistas que la realidad no respalda.
 */
const POSTURAS = [
  { id: 'frio',            peso: 42, etiqueta: 'Lead frío',          descripcion: 'No conoce la marca ni busca el producto ahora' },
  { id: 'tibio',           peso: 20, etiqueta: 'Lead tibio',         descripcion: 'Ha considerado algo parecido, sin urgencia' },
  { id: 'caliente',        peso: 8,  etiqueta: 'Lead caliente',      descripcion: 'Busca activamente y compara opciones' },
  { id: 'objecion_precio', peso: 13, etiqueta: 'Objeción de precio', descripcion: 'Interesado pero el precio le frena' },
  { id: 'desconfiado',     peso: 12, etiqueta: 'Desconfiado',        descripcion: 'Sospecha de anuncios y promesas grandes' },
  { id: 'critico',         peso: 5,  etiqueta: 'Crítico',            descripcion: 'Juzga el anuncio en sí: claridad, tono, credibilidad' },
]

const FAMILIARIDAD = [
  { id: 'nunca',    peso: 55, etiqueta: 'No conoce la marca' },
  { id: 'de_vista', peso: 30, etiqueta: 'Le suena de vista' },
  { id: 'seguidor', peso: 15, etiqueta: 'Ya sigue la marca' },
]

const INGRESO = [
  { id: 'ajustado', peso: 35, etiqueta: 'Presupuesto ajustado' },
  { id: 'medio',    peso: 45, etiqueta: 'Ingreso medio' },
  { id: 'holgado',  peso: 20, etiqueta: 'Ingreso holgado' },
]

// ── Aleatoriedad determinista ────────────────────────────────────────────────
// Un panel distinto en cada corrida haría incomparables dos versiones de un
// creativo: no sabrías si el score subió por tu copy o porque te tocó un jurado
// más blando. Sembrando desde el texto del segmento, el mismo segmento produce
// siempre el mismo panel.

function semilla(texto) {
  let h = 2166136261
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function generador(sem) {
  let s = sem || 1
  return () => {
    s |= 0
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Reparte n elementos entre las opciones respetando sus pesos, sin azar. */
function repartir(opciones, n) {
  const total = opciones.reduce((a, o) => a + o.peso, 0)
  const exactos = opciones.map((o) => ({ o, ideal: (o.peso / total) * n }))
  const salida = exactos.map(({ o, ideal }) => ({ o, cantidad: Math.floor(ideal) }))
  let faltan = n - salida.reduce((a, x) => a + x.cantidad, 0)

  // Los decimales sobrantes van a quien más cerca estaba de redondear arriba.
  const porResto = [...exactos]
    .map((x, i) => ({ i, resto: x.ideal - Math.floor(x.ideal) }))
    .sort((a, b) => b.resto - a.resto)
  let k = 0
  while (faltan > 0 && porResto.length > 0) {
    salida[porResto[k % porResto.length].i].cantidad++
    faltan--
    k++
  }

  return salida.flatMap(({ o, cantidad }) => Array(cantidad).fill(o))
}

// ── Lectura del segmento ─────────────────────────────────────────────────────
// Heurísticas sobre texto libre: aciertan en los formatos habituales
// ("Hombres 30-55, empresarios, Trujillo") y degradan a valores neutros cuando
// no reconocen algo, en vez de inventarse datos.

const RE_EDAD = /(\d{1,2})\s*(?:-|–|a|hasta)\s*(\d{1,2})/
const RE_EDAD_SUELTA = /\b(\d{2})\s*(?:años|anos)\b/

const PALABRAS_HOMBRE = /\b(hombres?|masculinos?|varones?|se[ñn]ores?|papas?|padres?)\b/i
const PALABRAS_MUJER  = /\b(mujeres?|femeninas?|se[ñn]oras?|mam[áa]s?|madres?)\b/i

/** Extrae lo que se pueda del texto libre del segmento. */
export function leerSegmento(texto) {
  const t = (texto || '').trim()
  const bajo = t.toLowerCase()

  let edadMin = 25
  let edadMax = 55
  const rango = bajo.match(RE_EDAD)
  if (rango) {
    const a = parseInt(rango[1], 10)
    const b = parseInt(rango[2], 10)
    if (a >= 13 && b <= 99 && a < b) { edadMin = a; edadMax = b }
  } else {
    const suelta = bajo.match(RE_EDAD_SUELTA)
    if (suelta) {
      const a = parseInt(suelta[1], 10)
      if (a >= 13 && a <= 99) { edadMin = Math.max(13, a - 5); edadMax = Math.min(99, a + 5) }
    }
  }

  const hombre = PALABRAS_HOMBRE.test(bajo)
  const mujer = PALABRAS_MUJER.test(bajo)
  const genero = hombre && !mujer ? 'hombre' : mujer && !hombre ? 'mujer' : 'mixto'

  // Trozos separados por coma que no son la edad ni el género: ocupación y lugar.
  const trozos = t.split(/[,;]/).map((x) => x.trim()).filter(Boolean)
  const descriptivos = trozos.filter((x) => {
    const b = x.toLowerCase()
    if (RE_EDAD.test(b) && b.replace(RE_EDAD, '').trim().length < 3) return false
    return !(PALABRAS_HOMBRE.test(b) || PALABRAS_MUJER.test(b)) || b.split(/\s+/).length > 2
  })

  return {
    edadMin,
    edadMax,
    genero,
    // El último trozo suele ser el lugar; el resto, la ocupación. Es una
    // convención, no una certeza: si falla, el texto completo viaja igual en
    // `contexto` y el backend lo tiene disponible.
    lugar: descriptivos.length > 1 ? descriptivos[descriptivos.length - 1] : '',
    ocupacion: descriptivos.length > 1
      ? descriptivos.slice(0, -1).join(', ')
      : descriptivos[0] || '',
    contexto: t,
  }
}

/**
 * Construye el panel de agentes para un segmento.
 *
 * @param {string} segmento  texto libre, tal cual lo escribe el usuario
 * @param {number} tamano    cuántos agentes (entre PANEL_MIN y PANEL_MAX)
 * @returns {Array} personas listas para mandar al backend
 */
export function generarPanel(segmento, tamano = PANEL_POR_DEFECTO) {
  const n = Math.max(PANEL_MIN, Math.min(PANEL_MAX, Math.round(tamano) || PANEL_POR_DEFECTO))
  const perfil = leerSegmento(segmento)
  const rnd = generador(semilla(`${perfil.contexto}|${n}`))

  const posturas = repartir(POSTURAS, n)
  const familiaridades = repartir(FAMILIARIDAD, n)
  const ingresos = repartir(INGRESO, n)

  // Barajado determinista para que las combinaciones no queden correlacionadas
  // por orden (todos los fríos con presupuesto ajustado, por ejemplo).
  const barajar = (arr) => {
    const a = [...arr]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const fam = barajar(familiaridades)
  const ing = barajar(ingresos)

  const generoDe = () => {
    if (perfil.genero !== 'mixto') return perfil.genero
    return rnd() < 0.5 ? 'hombre' : 'mujer'
  }

  return posturas.map((postura, i) => {
    const edad = perfil.edadMin + Math.floor(rnd() * (perfil.edadMax - perfil.edadMin + 1))
    return {
      id: `agente_${i + 1}`,
      postura: postura.id,
      postura_etiqueta: postura.etiqueta,
      postura_descripcion: postura.descripcion,
      edad,
      genero: generoDe(),
      ocupacion: perfil.ocupacion,
      lugar: perfil.lugar,
      familiaridad: fam[i].id,
      familiaridad_etiqueta: fam[i].etiqueta,
      ingreso: ing[i].id,
      ingreso_etiqueta: ing[i].etiqueta,
      // El segmento íntegro viaja con cada persona: si las heurísticas no
      // captaron algo, el backend todavía lo tiene.
      contexto_segmento: perfil.contexto,
    }
  })
}

/** Resumen del panel para enseñarlo en la interfaz sin listar 100 fichas. */
export function resumirPanel(panel) {
  const cuenta = (campo) => panel.reduce((acc, p) => {
    acc[p[campo]] = (acc[p[campo]] || 0) + 1
    return acc
  }, {})

  const edades = panel.map((p) => p.edad)
  return {
    total: panel.length,
    porPostura: POSTURAS
      .map((p) => ({ etiqueta: p.etiqueta, n: cuenta('postura')[p.id] || 0 }))
      .filter((x) => x.n > 0),
    edadMin: edades.length ? Math.min(...edades) : 0,
    edadMax: edades.length ? Math.max(...edades) : 0,
    generos: cuenta('genero'),
  }
}
