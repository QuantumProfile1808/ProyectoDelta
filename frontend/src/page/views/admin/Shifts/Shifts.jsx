import { useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useGetBranchesQuery, useGetShiftQuery, useGetShiftsQuery } from "../../../../api/bffApi";
import { getErrorMessage } from "../../../../api/client";
import SaleCancellationDialog from "../../../../components/Modal/SaleCancellationDialog";
import { formatCurrency, PAYMENT_LABELS } from "../../../../utils/payments";
import "./Shifts.css";

const dateTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" });
const polling = { pollingInterval: 30000, skipPollingIfUnfocused: true };

function formatDuration(shift) {
  const seconds = shift.duracion_segundos ?? Math.max(0, (Date.now() - Date.parse(shift.fecha_inicio)) / 1000);
  if (seconds < 60) return `${Math.floor(seconds)} s`;
  return `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`;
}

function differenceLabel(value) {
  if (value === null) return "—";
  if (Number(value) === 0) return "Sin diferencia";
  return `${Number(value) < 0 ? "Faltante" : "Sobrante"} ${formatCurrency(Math.abs(Number(value)))}`;
}

function ShiftError({ query }) {
  return (
    <p role="alert">{getErrorMessage(query.error)}{" "}
      <button type="button" onClick={query.refetch}>Reintentar</button>
    </p>
  );
}

export default function Shifts() {
  const [params, setParams] = useSearchParams();
  const branch = params.get("sucursal") ?? "";
  const state = params.get("estado") ?? "";
  const page = Number(params.get("page")) || 1;
  const branchesQuery = useGetBranchesQuery();
  const query = useGetShiftsQuery({ sucursal: branch || undefined, page, estado: state || undefined }, polling);
  const listing = query.currentData;

  function changeFilter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next);
  }

  return (
    <section className="table-container shifts">
      <header className="workspace-heading">
        <div><h1>Turnos</h1>{listing && <p>{listing.count} turnos con los filtros actuales</p>}</div>
      </header>
      <div className="search-container">
          <select aria-label="Sucursal" value={branch} onChange={(event) => changeFilter("sucursal", event.target.value)}>
            <option value="">Todas las sucursales</option>
            {branchesQuery.data?.map((item) => (
              <option value={item.id} key={item.id}>{item.localidad} · {item.direccion}</option>
            ))}
          </select>
          <select aria-label="Estado del turno" value={state} onChange={(event) => changeFilter("estado", event.target.value)}>
            <option value="">Todos los estados</option>
            <option value="abierto">Abiertos</option>
            <option value="cerrado">Cerrados</option>
          </select>
      </div>
      {branchesQuery.isError && <ShiftError query={branchesQuery} />}
      {query.isError && <ShiftError query={query} />}
      {!listing && query.isFetching && <p role="status">Cargando turnos…</p>}
      {listing && (
        <>
          <div className="history-table-wrapper">
            <table className="table-products" aria-label="Turnos de caja">
              <thead>
                <tr>
                  <th scope="col">Turno</th>
                  <th scope="col">Sucursal</th>
                  <th scope="col">Apertura</th>
                  <th scope="col">Cierre</th>
                  <th scope="col">Duración</th>
                  <th scope="col">Total vendido</th>
                  <th scope="col">Diferencia</th>
                </tr>
              </thead>
              <tbody>
                {listing.results.map((shift) => (
                  <tr key={shift.id}>
                    <td><Link to={{ pathname: String(shift.id), search: params.toString() }}>#{shift.id}</Link></td>
                    <td>{shift.sucursal.localidad} · {shift.sucursal.direccion}</td>
                    <td>{dateTime.format(new Date(shift.fecha_inicio))}<small>{shift.abierto_por || "—"}</small></td>
                    <td>{shift.fecha_fin ? dateTime.format(new Date(shift.fecha_fin)) : <span className="shift-open-badge">Abierto</span>}
                      {shift.cerrado_por && <small>{shift.cerrado_por}</small>}
                    </td>
                    <td>{formatDuration(shift)}</td>
                    <td>{formatCurrency(shift.total_ventas)}</td>
                    <td>{differenceLabel(shift.diferencia)}</td>
                  </tr>
                ))}
                {!listing.results.length && <tr><td colSpan={7}>Todavía no hay turnos para esta selección.</td></tr>}
              </tbody>
            </table>
          </div>
          {(listing.previous || listing.next) && (
            <nav className="pagination" aria-label="Páginas de turnos">
              <button type="button" disabled={!listing.previous} onClick={() => changeFilter("page", page - 1)}>Anterior</button>
              <span>Página {page}</span>
              <button type="button" disabled={!listing.next} onClick={() => changeFilter("page", page + 1)}>Siguiente</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

export function ShiftDetail() {
  const { id } = useParams();
  const { search } = useLocation();
  const query = useGetShiftQuery(id, polling);
  const shift = query.currentData;
  const [saleToCancel, setSaleToCancel] = useState(null);
  const [cancelledId, setCancelledId] = useState(null);

  return (
    <section className="table-container shifts">
      <header className="workspace-heading">
        <h1>Turno #{id}</h1>
        <Link to={{ pathname: "/dashboard/turnos", search }} className="admin-action">Volver a Turnos</Link>
      </header>
      {query.isError && <ShiftError query={query} />}
      {!shift && query.isFetching && <p role="status">Cargando detalle…</p>}
      {shift && (
        <>
          <p>{shift.sucursal.localidad} · {shift.sucursal.direccion} · {shift.fecha_fin ? "Cerrado" : "Abierto"}</p>
          <dl className="shift-summary">
            <div><dt>Apertura</dt><dd>{dateTime.format(new Date(shift.fecha_inicio))} · {shift.abierto_por || "—"}</dd></div>
            <div><dt>Cierre</dt><dd>{shift.fecha_fin ? dateTime.format(new Date(shift.fecha_fin)) : "—"}
              {shift.cerrado_por && ` · ${shift.cerrado_por}`}
            </dd></div>
            <div><dt>Duración</dt><dd>{formatDuration(shift)}</dd></div>
            <div><dt>Efectivo inicial</dt><dd>{formatCurrency(shift.efectivo_inicial)}</dd></div>
            <div><dt>Efectivo esperado</dt><dd>{formatCurrency(shift.efectivo_esperado)}</dd></div>
            <div><dt>Efectivo contado</dt><dd>{formatCurrency(shift.efectivo_contado)}</dd></div>
            <div><dt>Diferencia de caja</dt><dd>{differenceLabel(shift.diferencia)}</dd></div>
          </dl>
          <h2>Ventas del turno</h2>
          {cancelledId && <p role="status">Venta #{cancelledId} anulada.</p>}
          <dl className="shift-summary">
            <div><dt>Total vendido ({shift.cantidad_ventas})</dt><dd>{formatCurrency(shift.total_ventas)}</dd></div>
            {Object.entries(PAYMENT_LABELS).map(([method, label]) => (
              <div key={method}><dt>{label}</dt><dd>{formatCurrency(shift.total_por_medio[method])}</dd></div>
            ))}
          </dl>
          <div className="history-table-wrapper">
            <table className="table-products" aria-label="Ventas del turno">
              <thead>
                <tr>
                  <th scope="col">Venta</th>
                  <th scope="col">Fecha y hora</th>
                  <th scope="col">Cajero</th>
                  <th scope="col">Productos</th>
                  <th scope="col">Medio de pago</th>
                  <th scope="col">Total</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {shift.ventas.map((sale) => (
                  <tr key={sale.id}>
                    <td>#{sale.id}</td>
                    <td>{dateTime.format(new Date(sale.fecha_hora))}</td>
                    <td>{sale.usuario || "—"}</td>
                    <td><ul className="shift-items">
                      {sale.movimientos.map((item) => (
                        <li key={item.id}>{item.cantidad.toLocaleString("es-AR")} × {item.producto} · {formatCurrency(item.total)}</li>
                      ))}
                    </ul></td>
                    <td>{PAYMENT_LABELS[sale.metodo_de_pago] || sale.metodo_de_pago}</td>
                    <td>{formatCurrency(sale.total)}</td>
                    <td>{sale.anulada_en || sale.id === cancelledId ? <>
                      <strong>Anulada</strong>
                      {sale.anulada_en && <small>
                        {dateTime.format(new Date(sale.anulada_en))} · {sale.anulada_por || "—"}<br />
                        {sale.motivo_anulacion}
                      </small>}
                    </> : shift.fecha_fin ? "Cobrada" : (
                      <button type="button" className="cashier-shift-secondary" onClick={() => setSaleToCancel(sale)}>Anular</button>
                    )}</td>
                  </tr>
                ))}
                {!shift.ventas.length && <tr><td colSpan={7}>Este turno todavía no tiene ventas.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {saleToCancel && <SaleCancellationDialog
        sale={saleToCancel}
        onClose={() => setSaleToCancel(null)}
        onCancelled={() => { setCancelledId(saleToCancel.id); setSaleToCancel(null); }}
      />}
    </section>
  );
}
