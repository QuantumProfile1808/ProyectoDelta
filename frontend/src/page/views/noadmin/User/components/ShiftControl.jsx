import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { bffApi, useCloseShiftMutation, useOpenShiftMutation } from "../../../../../api/bffApi";
import { getErrorMessage } from "../../../../../api/client";
import { useAuth } from "../../../../../AuthContext";
import ShiftDialog, { ShiftCashForm } from "../../../../../components/Modal/ShiftDialog";
import { formatCurrency } from "../../../../../utils/payments";
import CashierSales from "./CashierSales";

export default function ShiftControl({ query, locked }) {
  const dispatch = useDispatch();
  const { logout } = useAuth();
  const [openShift, { isLoading: opening }] = useOpenShiftMutation();
  const [closeShift, { isLoading: closing }] = useCloseShiftMutation();
  const [closingId, setClosingId] = useState(null);
  const [closedShift, setClosedShift] = useState(null);
  const [error, setError] = useState(null);
  const shift = query.data?.turno;
  const showCount = Boolean(shift && closingId === shift.id);
  // A null result means the branch needs a new shift. Undefined means it has not been checked yet.
  const showOpening = shift === null && !closedShift && !locked;
  const mode = showCount ? "close" : showOpening ? "open" : null;
  const busy = opening || closing || locked;

  useEffect(() => {
    if (shift && closedShift && shift.id !== closedShift.id) setClosedShift(null);
  }, [shift, closedShift]);

  async function submitCash(efectivo) {
    setError(null);
    try {
      if (showCount) {
        const closed = await closeShift({ id: shift.id, efectivo }).unwrap();
        setClosedShift(closed);
        setClosingId(null);
        dispatch(bffApi.util.updateQueryData("getCurrentShift", undefined, (current) => {
          if (current.turno?.id === closed.id) current.turno = null;
        }));
      } else {
        const opened = await openShift({ efectivo }).unwrap();
        // Use the confirmed shift immediately while the usual refetch syncs the shared drawer.
        dispatch(bffApi.util.updateQueryData("getCurrentShift", undefined, (current) => {
          if (current.turno === null) current.turno = opened;
        }));
      }
    } catch (requestError) {
      setError({ mode, message: getErrorMessage(requestError) });
    }
  }

  return (
    <>
      {shift && (
        <div className="cashier-shift-bar">
          <span>Turno #{shift.id} abierto</span>
          <div className="cashier-shift-tools">
            <CashierSales key={shift.id} shiftId={shift.id} disabled={busy} />
            <button type="button" className="cashier-shift-secondary" disabled={busy} onClick={() => {
              setError(null);
              setClosingId(shift.id);
            }}>
              Cerrar turno
            </button>
          </div>
        </div>
      )}
      {closedShift && !shift && (
        <section className="cashier-shift-receipt" aria-labelledby="cashier-receipt-title">
          <h2 id="cashier-receipt-title">Turno #{closedShift.id} cerrado</h2>
          <dl>
            <div><dt>Efectivo esperado</dt><dd>{formatCurrency(closedShift.efectivo_esperado)}</dd></div>
            <div><dt>Efectivo contado</dt><dd>{formatCurrency(closedShift.efectivo_contado)}</dd></div>
            <div><dt>Diferencia</dt><dd>{formatCurrency(closedShift.diferencia)}</dd></div>
          </dl>
          <div className="cashier-shift-actions">
            <button type="button" className="cashier-shift-secondary" onClick={logout}>Cerrar sesión</button>
            <button type="button" className="cashier-shift-primary" onClick={() => setClosedShift(null)}>
              Iniciar otro turno
            </button>
          </div>
        </section>
      )}
      {query.isLoading && <p role="status">Consultando el turno de caja…</p>}
      {query.isError && shift === undefined && (
        <div className="cashier-shift-receipt">
          <p role="alert">{getErrorMessage(query.error)}</p>
          <div className="cashier-shift-actions">
            <button type="button" className="cashier-shift-secondary" onClick={logout}>Cerrar sesión</button>
            <button type="button" className="cashier-shift-primary" onClick={query.refetch}>Reintentar</button>
          </div>
        </div>
      )}
      <ShiftDialog
        open={Boolean(mode)}
        title={showCount ? "Cerrar turno" : "Iniciar turno"}
        description={showCount ? "Contá el efectivo que quedó en caja e ingresá el total."
          : "Ingresá el efectivo que hay en caja antes de empezar a vender."}
        onCancel={showCount && !busy ? () => setClosingId(null) : undefined}
      >
        <ShiftCashForm
          key={mode}
          busy={busy}
          error={error?.mode === mode ? error.message : ""}
          label={showCount ? "Efectivo contado" : "Efectivo inicial"}
          submitLabel={showCount ? "Confirmar cierre" : "Iniciar turno"}
          cancelLabel={showCount ? "Cancelar" : "Cerrar sesión"}
          onSubmit={submitCash}
          onCancel={showCount ? () => setClosingId(null) : logout}
        />
      </ShiftDialog>
    </>
  );
}
