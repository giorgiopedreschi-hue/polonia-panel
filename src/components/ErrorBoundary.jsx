import { Component } from 'react'

/**
 * Sin esto, cualquier excepción no capturada desmontaba el árbol completo de
 * React y dejaba la página en blanco — sidebar incluido, sin forma de cambiar
 * de pestaña. Envolvemos cada pestaña por separado para que un fallo quede
 * contenido en su sección.
 */
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', this.props.seccion || '', error, info)
  }

  reintentar = () => this.setState({ error: null })

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div style={{
        border: '1px solid var(--red)', background: 'rgba(239,68,68,0.08)',
        borderRadius: '12px', padding: '24px', margin: '8px 0',
      }}>
        <div style={{ fontWeight: 700, fontSize: '15px', color: 'var(--red)', marginBottom: '8px' }}>
          Se rompió {this.props.seccion ? `la sección "${this.props.seccion}"` : 'esta sección'}
        </div>
        <div style={{ fontSize: '13px', color: 'var(--text2)', marginBottom: '16px', lineHeight: 1.6 }}>
          El resto del panel sigue funcionando — puedes cambiar de pestaña.
        </div>
        <pre style={{
          background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: '8px',
          padding: '12px', fontSize: '11px', fontFamily: 'IBM Plex Mono, monospace',
          color: 'var(--text2)', overflow: 'auto', maxHeight: '160px', whiteSpace: 'pre-wrap',
        }}>
          {error.message || String(error)}
        </pre>
        <button onClick={this.reintentar} style={{
          marginTop: '16px', padding: '10px 20px', background: 'var(--accent)', color: '#fff',
          border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 700,
        }}>
          Reintentar
        </button>
      </div>
    )
  }
}
