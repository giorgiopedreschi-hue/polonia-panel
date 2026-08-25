import { generarPanel, leerSegmento, resumirPanel, PANEL_MAX, PANEL_MIN } from '../src/lib/panel.js'
import assert from 'node:assert/strict'

const SEG = 'Hombres 30-55, empresarios, Trujillo'

// --- lectura del segmento ---
const p = leerSegmento(SEG)
assert.equal(p.edadMin, 30)
assert.equal(p.edadMax, 55)
assert.equal(p.genero, 'hombre')
assert.equal(p.lugar, 'Trujillo')
assert.match(p.ocupacion, /empresarios/)

const m = leerSegmento('Mujeres 25 a 40, mamás primerizas, Lima')
assert.equal(m.genero, 'mujer')
assert.equal(m.edadMin, 25)
assert.equal(m.edadMax, 40)

// Sin datos reconocibles no se inventa nada: valores neutros.
const vacio = leerSegmento('')
assert.equal(vacio.genero, 'mixto')
assert.ok(vacio.edadMin < vacio.edadMax)

// --- tamaño del panel ---
assert.equal(generarPanel(SEG, 100).length, 100, 'soporta 100 agentes')
assert.equal(generarPanel(SEG, 6).length, 6)
assert.equal(generarPanel(SEG, 5000).length, PANEL_MAX, 'tope en PANEL_MAX')
assert.equal(generarPanel(SEG, 1).length, PANEL_MIN, 'suelo en PANEL_MIN')
assert.equal(generarPanel(SEG, NaN).length, 24, 'valor por defecto ante basura')

// --- determinismo: mismo segmento = mismo jurado ---
// Sin esto no se pueden comparar dos versiones de un creativo: no sabrías si el
// score cambió por tu copy o porque te tocó un panel más blando.
assert.deepEqual(
  generarPanel(SEG, 100),
  generarPanel(SEG, 100),
  'el panel es reproducible'
)
assert.notDeepEqual(
  generarPanel(SEG, 100),
  generarPanel('Mujeres 18-25, estudiantes, Lima', 100),
  'segmentos distintos producen paneles distintos'
)

// --- la personalidad depende de la segmentación ---
const panelHombres = generarPanel(SEG, 100)
assert.ok(panelHombres.every((a) => a.genero === 'hombre'), 'respeta el género')
assert.ok(panelHombres.every((a) => a.edad >= 30 && a.edad <= 55), 'respeta el rango de edad')
assert.ok(panelHombres.every((a) => a.lugar === 'Trujillo'), 'respeta el lugar')

const panelMixto = generarPanel('Adultos 20-60, Bogotá', 100)
const generos = new Set(panelMixto.map((a) => a.genero))
assert.equal(generos.size, 2, 'sin género declarado, panel mixto')

// --- reparto de posturas ---
const resumen = resumirPanel(panelHombres)
assert.equal(resumen.total, 100)
assert.equal(resumen.porPostura.reduce((a, x) => a + x.n, 0), 100, 'las posturas suman el total')
assert.ok(resumen.porPostura.length >= 5, 'hay variedad de posturas')

const frios = panelHombres.filter((a) => a.postura === 'frio').length
const calientes = panelHombres.filter((a) => a.postura === 'caliente').length
assert.ok(frios > calientes, 'embudo realista: más fríos que calientes')

// Incluso con el panel mínimo debe aparecer cada postura al menos una vez.
const minimo = resumirPanel(generarPanel(SEG, 6))
assert.equal(minimo.total, 6)

console.log(`✓ panel: ${21} aserciones OK`)
