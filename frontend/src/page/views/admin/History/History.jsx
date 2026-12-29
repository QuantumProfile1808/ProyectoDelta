import "./History.css";
import { useState } from "react";

import useHistory from "../../../hooks/useHistory";
import { useResponsiveItemsPerPage } from "../../../hooks/useUserPageSize";
import { formatCurrency } from "../../../../utils/payments";

const movementLabels = {
  entrada: "Entrada",
  salida: "Salida",
  anulacion: "Anulación",
};

export const History = () => {
  const { movements, loading } = useHistory();
  const [selected, setSelected] = useState(null);
  const [searchDate, setSearchDate] = useState("");
  const [searchType, setSearchType] = useState("");
  const [searchUser, setSearchUser] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = useResponsiveItemsPerPage();

  // Combined filters
  const filteredMovements = movements.filter((m) => {
    const matchesDate = searchDate ? m.fecha === searchDate : true;
    const matchesType = searchType ? m.tipo_de_movimiento === searchType : true;
    const matchesUser = searchUser
      ? m.usuario_nombre === searchUser
      : true;
    return m.id != null && matchesDate && matchesType && matchesUser;
  });

  const totalPages = Math.max(1, Math.ceil(filteredMovements.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const indexOfLastItem = page * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredMovements.slice(
    indexOfFirstItem,
    indexOfLastItem
  );

  // Get unique users
  const uniqueUsers = [
    ...new Set(movements.map((m) => m.usuario_nombre).filter(Boolean)),
  ];

  return (
    <div className="history-container">
      <header className="workspace-heading">
        <div><h1>Historial</h1><p>{filteredMovements.length} movimientos con los filtros actuales</p></div>
      </header>

      {/* Filters */}
      <div className="search-container">
        <input
          type="date"
          aria-label="Fecha del movimiento"
          value={searchDate}
          onChange={(e) => {
            setSearchDate(e.target.value);
            setCurrentPage(1);
          }}
        />
        <select
          aria-label="Tipo de movimiento"
          value={searchType}
          onChange={(e) => {
            setSearchType(e.target.value);
            setCurrentPage(1);
          }}
        >
          <option value="">Todos los tipos</option>
          <option value="entrada">Entrada</option>
          <option value="salida">Salida</option>
          <option value="anulacion">Anulación</option>
        </select>
        <select
          aria-label="Usuario del movimiento"
          value={searchUser}
          onChange={(e) => {
            setSearchUser(e.target.value);
            setCurrentPage(1);
          }}
        >
          <option value="">Todos los usuarios</option>
          {uniqueUsers.map((accountUser) => (
            <option key={accountUser} value={accountUser}>
              {accountUser}
            </option>
          ))}
        </select>
      </div>

      {/* Top pagination */}
      {!loading && totalPages > 1 && (
        <div className="pagination">
          <button
            onClick={() => setCurrentPage(page - 1)}
            disabled={page === 1}
          >
            Anterior
          </button>
          <span>
            Página {page} de {totalPages}
          </span>
          <button
            onClick={() => setCurrentPage(page + 1)}
            disabled={page === totalPages}
          >
            Siguiente
          </button>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <p>Cargando movimientos...</p>
      ) : (
        <div className="history-table-wrapper">
          <table className="history-table">
            <thead className="history-table-encabezado">
              <tr className="history-row-encabezado">
                <th className="history-column">Fecha</th>
                <th className="history-column">Hora</th>
                <th className="history-column">Tipo</th>
                <th className="history-column">Sucursal</th>
                <th className="history-column">Producto</th>
                <th className="history-column">Cantidad</th>
                <th className="history-column">Método de pago</th>
                <th className="history-column">Subtotal</th>
                <th className="history-column">Descripción</th>
              </tr>
            </thead>
            <tbody className="history-table-cuerpo">
              {currentItems.map((m) => (
                <tr
                  key={m.id}
                  className={`history-row ${
                    selected?.id === m.id ? "history-row-selected" : ""
                  }`}
                  onClick={() => setSelected(m)}
                  title="Ver detalles"
                >
                  <td className="history-cell">{m.fecha}</td>
                  <td className="history-cell">{m.hora?.slice(0, 5) || "-"}</td>
                  <td className="history-cell">
                    {movementLabels[m.tipo_de_movimiento] ?? m.tipo_de_movimiento}
                    {m.venta_anulada && m.tipo_de_movimiento === "salida" && " · Venta anulada"}
                  </td>
                  <td className="history-cell">{m.sucursal ? m.sucursal.localidad : (m.producto && m.producto.sucursal ? m.producto.sucursal.localidad : '')}</td>
                  <td
                    className="history-cell history-product"
                    title={m.producto_nombre}
                  >
                    {m.producto_nombre}
                  </td>
                  <td className="history-cell">{Number(m.cantidad)}</td>
                  <td className="history-cell">{m.metodo_de_pago}</td>
                  <td className="history-cell">
                    {" "}
                    {m.tipo_de_movimiento === "entrada"
                      ? "-"
                      : formatCurrency(m.subtotal)}{" "}
                  </td>
                  <td className="history-cell">{m.descripcion}</td>
                </tr>
              ))}
              {!currentItems.length && <tr><td colSpan={9}>No hay movimientos con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* Pop-up */}
      {selected && (
        <div className="history-overlay" onClick={() => setSelected(null)}>
          <div className="history-popup" onClick={(e) => e.stopPropagation()}>
            <div className="history-popup-header">
              <strong>Detalles del movimiento</strong>
              <button
                className="history-popup-close"
                onClick={() => setSelected(null)}
                title="Cerrar"
              >
                &#10006;
              </button>
            </div>
            <div>
              <div>
                ID del movimiento: <b>{selected.id}</b>
              </div>
              <div>
                Hora: <b>{selected.hora?.slice(0, 8) || "-"}</b>
              </div>
              <div>
                Producto: <b>{selected.producto_nombre}</b>
              </div>
              {selected.es_consumible && (
                <div>
                  <b>Consumible</b>
                  {selected.codigo_de_barras && <span> · Código {selected.codigo_de_barras}</span>}
                </div>
              )}
              <div>
                Cantidad: <b>{Number(selected.cantidad)}</b>
              </div>
              <div>
                Precio por unidad:{" "}
                <b>
                  {selected.precio_unitario
                    ? `$${Number(selected.precio_unitario).toFixed(2)}`
                    : "-"}
                </b>
              </div>
              {selected.tipo_de_movimiento === "entrada" ? (
                <div>
                  Total de la venta: <b>-</b>
                </div>
              ) : (
                <div>
                  Importe del movimiento:{" "}
                  <b>
                    {selected.subtotal
                      ? formatCurrency(selected.subtotal)
                      : "-"}
                  </b>
                </div>
              )}
              <div>
                Realizada por: <b>{selected.usuario_nombre || "-"}</b>
              </div>
              <div>
                Método de pago: <b>{selected.metodo_de_pago || "-"}</b>
              </div>
              <div>
                Descripción: <b>{selected.descripcion}</b>
              </div>
              {selected.descuentos_aplicados && (
                <div>
                  <div>
                    Descuento aplicado:{" "}
                    <b>{selected.descuentos_aplicados.nombre}</b>
                  </div>
                  <div>
                    Tipo de descuento:{" "}
                    <b>{selected.descuentos_aplicados.tipo}</b>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default History;
