import TableScroller from './TableScroller'
import { usdExacto } from './caja/formato'

// Estado de resultados o balance, tal como lo da Zoho: grupos, cuentas con saldo y totales.
export default function Informe({ id, titulo, nota, lista }) {
  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-labelledby={id}>
      <h2 id={id} style={{ fontSize: 16, margin: 0 }}>{titulo}</h2>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>{nota}</p>
      <TableScroller label={titulo}>
        <table className="table" style={{ marginTop: 12 }}>
          <thead><tr><th>Cuenta</th><th>Monto</th></tr></thead>
          <tbody>
            {lista.map((f, i) => (
              <tr key={i}>
                <td style={{ paddingLeft: 12 + f.nivel * 18, fontWeight: f.grupo ? 600 : 400, minWidth: 220 }}>{f.nivel === 0 ? `Total · ${f.nombre}` : f.nombre}</td>
                <td style={{ whiteSpace: 'nowrap', fontWeight: f.grupo ? 600 : 400 }}>{usdExacto(f.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
    </section>
  )
}
