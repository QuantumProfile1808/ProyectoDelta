import "./MenuDashboard.css";
import { useState } from "react";
import { FiActivity, FiArrowUpRight, FiClock, FiDollarSign, FiPackage, FiPlus, FiTrendingUp } from "react-icons/fi";


import { useDashboardData } from "../../../hooks/useDashboardData";
import { useGetShiftsQuery } from "../../../../api/bffApi";
import { Link } from "react-router-dom";
import { formatStock } from "../../../../utils/stock";
import { formatCurrency } from "../../../../utils/payments";

const MOVEMENT_TYPES = [
  { type: "salida", label: "Salidas", color: "#3b82f6" },
  { type: "entrada", label: "Entradas", color: "#10b981" },
  { type: "anulacion", label: "Anulaciones", color: "#a855f7" },
  { type: "otro", label: "Otros movimientos", color: "#f59e0b" },
];
const MOVEMENT_LABELS = { entrada: "Entrada", salida: "Salida", anulacion: "Anulación" };

export default function MenuDashboard() {
  const {
    latestMovements,
    movementCounts,
    salesToday,
    salesWeek,
    salesMonth,
    stockAlerts,
    loading,
    error,
    refetch,
  } = useDashboardData(null, true);
  const openShifts = useGetShiftsQuery({ estado: "abierto", page: 1 }, {
    pollingInterval: 30000, skipPollingIfUnfocused: true,
  });

  // Widget period: day, week, or month.
  // The sales API already returns only outgoing movements.
  const [selectedSalesPeriod, setSelectedSalesPeriod] = useState("today");
  if (loading) return <p role="status">Cargando dashboard...</p>;
  if (error) return <div role="alert">{error} <button onClick={refetch}>Reintentar</button></div>;
  const outOfStock = stockAlerts.items_sin_stock || [];
  const lowStock = stockAlerts.items_bajo_stock || [];

  const salesPeriodMap = {
    today: salesToday,
    week: salesWeek,
    month: salesMonth,
  };

  const selectedPeriod = salesPeriodMap[selectedSalesPeriod] || [];

  // Group subtotals by branch for the comparison chart.
  const branchSales = Object.values(
    selectedPeriod.reduce((acc, item) => {
      const branch = item.sucursal || {};
      const selectedBranchId = branch.id || "sin-sucursal";
      const displayName = branch.localidad || branch.direccion || `Sucursal ${selectedBranchId}`;
      const subtotal = Number(item.subtotal || item.total || 0);

      if (!acc[selectedBranchId]) {
      acc[selectedBranchId] = { id: selectedBranchId, name: displayName, total: 0 };
      }

      acc[selectedBranchId].total += subtotal;
      return acc;
    }, {})
  ).sort((a, b) => b.total - a.total);

  const maxBranchSales = Math.max(...branchSales.map((item) => item.total), 1);

  const todaySalesAmount = salesToday.reduce(
    (acc, item) => acc + Number(item.subtotal || item.total || 0),
    0
  );

  const weekSalesAmount = salesWeek.reduce(
    (acc, item) => acc + Number(item.subtotal || item.total || 0),
    0
  );

  const monthSalesAmount = salesMonth.reduce(
    (acc, item) => acc + Number(item.subtotal || item.total || 0),
    0
  );

  const todayDate = new Date().toLocaleDateString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const todaySaleCount = new Set(salesToday.map((item) =>
    item.venta ? `venta-${item.venta}` : `movimiento-${item.id}`
  )).size;
  const summaries = [
    { title: "Ventas de hoy", value: formatCurrency(todaySalesAmount), detail: `${todaySaleCount} operaciones`, icon: FiDollarSign },
    { title: "Ventas de la semana", value: formatCurrency(weekSalesAmount), icon: FiActivity },
    { title: "Ventas del mes", value: formatCurrency(monthSalesAmount), icon: FiTrendingUp },
  ];

  const typeData = MOVEMENT_TYPES.map((item) => ({
    ...item,
    count: movementCounts[item.type] ?? 0,
  })).filter((item) => item.count > 0);

  const totalMovements = typeData.reduce((acc, item) => acc + item.count, 0);
  const pieData = typeData.map((item, index) => {
    const start = typeData
      .slice(0, index)
      .reduce((acc, previous) => acc + previous.count, 0);
    return {
      ...item,
      ratio: totalMovements ? item.count / totalMovements : 0,
      start: totalMovements ? start / totalMovements : 0,
    };
  });

  const alertProducts = [
    ...outOfStock.map((p) => ({ ...p, status: "Sin stock", rowClass: "alert-row-tall" })),
    ...lowStock.map((p) => ({ ...p, status: "Bajo stock", rowClass: "alert-row-medium" })),
  ];

  return (
    <div className="menu-dashboard">
      <section className="dashboard-hero">
        <div>
          <p>{todayDate}</p>
          <h1>Resumen del negocio</h1>
        </div>
        <div className="workspace-heading-actions">
          <Link to="/dashboard/productos" className="admin-action"><FiPlus aria-hidden="true" /> Nuevo producto</Link>
          <Link to="/dashboard/ventas" className="admin-action admin-action--primary">Ver ventas <FiArrowUpRight aria-hidden="true" /></Link>
        </div>
      </section>

      <section className="summary-cards" aria-label="Indicadores del negocio">
        {summaries.map(({ title, value, detail, icon }) => {
          const Icon = icon;
          return (
            <article className="summary-card" key={title}>
              <span className="summary-card-label"><Icon aria-hidden="true" /> {title}</span>
              <strong>{value}</strong>
              {detail && <small>{detail}</small>}
            </article>
          );
        })}
        <Link to="/dashboard/turnos?estado=abierto" className="summary-card summary-card-link">
          <span className="summary-card-label"><FiClock aria-hidden="true" /> Turnos abiertos <FiArrowUpRight aria-hidden="true" /></span>
          <strong>{openShifts.currentData?.count ?? "—"}</strong>
          {openShifts.isError && <small>Ver detalle de turnos</small>}
        </Link>
      </section>

      <section className="dashboard-grid">
        <article className="panel-card chart-card">
          <div className="panel-header">
            <div>
              <h3>Distribución de movimientos</h3>
            </div>
          </div>

          <div className="chart-layout">
            <div className="donut-chart" aria-label="Distribución de tipos de movimiento">
              <svg viewBox="0 0 120 120" className="donut-svg">
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="transparent"
                  stroke="#e5e7eb"
                  strokeWidth="20"
                />
                {pieData.map((segment) => {
                  const circumference = 2 * Math.PI * 48;
                  const dashLength = segment.ratio * circumference;
                  return (
                    <circle
                      key={segment.type}
                      cx="60"
                      cy="60"
                      r="48"
                      fill="transparent"
                      stroke={segment.color}
                      strokeWidth="20"
                      strokeDasharray={`${dashLength} ${circumference - dashLength}`}
                      strokeDashoffset={-circumference * segment.start}
                      transform="rotate(-90 60 60)"
                    />
                  );
                })}
              </svg>
              <div className="donut-center">
                <strong>{totalMovements}</strong>
                <span>Movimientos</span>
              </div>
            </div>

            <div className="legend-list">
              {typeData.length === 0 ? (
                <p className="empty-state">No hay movimientos registrados.</p>
              ) : (
                typeData.map((item) => (
                  <div key={item.type} className="legend-item">
                    <span className="legend-swatch" style={{ background: item.color }} />
                    <div>
                      <strong>{item.label}</strong>
                      <p>{item.count} registro{item.count === 1 ? "" : "s"}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </article>

        <article className="panel-card">
          <div className="panel-header">
            <div>
              <h3>Productos en alerta</h3>
            </div>
            <Link to="/dashboard/tablaproductos?stock=sin-stock" className="admin-action">
              <FiPackage aria-hidden="true" /> {outOfStock.length} sin stock
            </Link>
          </div>

          <div className="alert-table-wrapper">
            {alertProducts.length === 0 ? (
              <p className="empty-state">No hay productos en alerta en este momento.</p>
            ) : (
              <table className="alert-table">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Stock</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {alertProducts.slice(0, 8).map((item) => (
                    <tr key={item.id} className={item.rowClass}>
                      <td>{item.descripcion || item.nombre || "Sin nombre"}</td>
                      <td>{formatStock(item)}</td>
                      <td>
                        <span className={`alert-badge ${
                          item.status === "Sin stock" ? "badge-danger" : "badge-warning"
                        }`}>
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="panel-card">
          <div className="panel-header">
            <div>
              <h3>Últimos movimientos</h3>
            </div>
            <Link to="/dashboard/historial">Ver historial</Link>
          </div>

          <div className="activity-list">
            {latestMovements.length === 0 ? (
              <p className="empty-state">No hay movimientos recientes todavía.</p>
            ) : (
              latestMovements.slice(0, 6).map((m) => (
                <div key={m.id} className="activity-item">
                  <div>
                    <strong>{m.producto_nombre}</strong>
                    <p>
                      {m.usuario_nombre ? `${m.usuario_nombre} · ` : ""}{MOVEMENT_LABELS[m.tipo_de_movimiento] ?? "Movimiento"}
                    </p>
                  </div>
                  <span>{Number(m.cantidad).toLocaleString("es-AR", { maximumFractionDigits: 3 })}</span>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="panel-card">
          <div className="panel-header">
            <div>
              <h3>Ventas por sucursal</h3>
            </div>
          </div>

          <div className="sales-filter-row">
            {[
              { key: "today", label: "Día" },
              { key: "week", label: "Semana" },
              { key: "month", label: "Mes" },
            ].map((period) => (
              <button
                key={period.key}
                type="button"
                className={`filter-chip ${selectedSalesPeriod === period.key ? "active" : ""}`}
                aria-pressed={selectedSalesPeriod === period.key}
                onClick={() => setSelectedSalesPeriod(period.key)}
              >
                {period.label}
              </button>
            ))}
          </div>

          <div className="branch-sales-chart">
            {branchSales.length === 0 ? (
              <p className="empty-state">No hay ventas para este período.</p>
            ) : (
              branchSales.map((branch) => (
                <div key={branch.id} className="branch-sales-row">
                  <div className="branch-sales-meta">
                    <span>{branch.name}</span>
                    <strong>{formatCurrency(branch.total)}</strong>
                  </div>
                  <div className="branch-sales-track">
                    <div
                      className="branch-sales-fill"
                      style={{ width: `${(branch.total / maxBranchSales) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </article>
      </section>
    </div>
  );
}
