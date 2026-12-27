import { useState } from "react";
import { useGetCashierSalesQuery } from "../../../../../api/bffApi";
import { getErrorMessage } from "../../../../../api/client";
import SaleCancellationDialog from "../../../../../components/Modal/SaleCancellationDialog";
import ShiftDialog from "../../../../../components/Modal/ShiftDialog";
import { formatCurrency, PAYMENT_LABELS } from "../../../../../utils/payments";

export default function CashierSales({ shiftId, disabled }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [cancelledId, setCancelledId] = useState(null);
  const { currentData, isFetching, isError, error, refetch } = useGetCashierSalesQuery(
    { shiftId, page }, { skip: !open, refetchOnMountOrArgChange: true },
  );

  return (
    <>
      <button type="button" className="cashier-shift-secondary" disabled={disabled} onClick={() => {
        setPage(1);
        setCancelledId(null);
        setOpen(true);
      }}>Mis ventas</button>
      <ShiftDialog open={open} title="Mis ventas del turno" description={`Turno #${shiftId}`}
        onCancel={() => setOpen(false)}>
        {isFetching && !currentData && <p role="status">Consultando ventas…</p>}
        {isError && <p role="alert">{getErrorMessage(error)} <button type="button" onClick={refetch}>Reintentar</button></p>}
        {cancelledId && <p role="status">Venta #{cancelledId} anulada.</p>}
        {currentData && (
          <>
            <ul className="cashier-sale-list">
              {currentData.results.map((sale) => (
                <li key={sale.id}>
                  <div>
                    <strong>#{sale.id} · {formatCurrency(sale.total)}</strong>
                    <small>{PAYMENT_LABELS[sale.metodo_de_pago]} · {new Date(sale.fecha_hora).toLocaleTimeString("es-AR", {
                      hour: "2-digit", minute: "2-digit",
                    })}</small>
                    <small>{sale.movimientos.map((item) => item.producto).join(", ")}</small>
                  </div>
                  {sale.anulada_en || cancelledId === sale.id
                    ? <span>Anulada</span>
                    : <button type="button" className="cashier-shift-secondary" onClick={() => setSelected(sale)}>Anular</button>}
                </li>
              ))}
            </ul>
            {currentData.count === 0 && <p>Todavía no tenés ventas en este turno.</p>}
            {(currentData.previous || currentData.next) && (
              <nav className="cashier-shift-actions" aria-label="Páginas de mis ventas">
                <button type="button" className="cashier-shift-secondary" disabled={!currentData.previous} onClick={() => setPage(page - 1)}>Anterior</button>
                <button type="button" className="cashier-shift-secondary" disabled={!currentData.next} onClick={() => setPage(page + 1)}>Siguiente</button>
              </nav>
            )}
          </>
        )}
        <div className="cashier-shift-actions">
          <button type="button" className="cashier-shift-secondary" onClick={() => setOpen(false)}>Volver a Caja</button>
        </div>
      </ShiftDialog>
      {selected && <SaleCancellationDialog
        sale={selected}
        onClose={() => setSelected(null)}
        onCancelled={() => { setCancelledId(selected.id); setSelected(null); }}
      />}
    </>
  );
}
