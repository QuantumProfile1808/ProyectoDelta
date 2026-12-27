import { useId, useState } from "react";
import { useCancelSaleMutation } from "../../api/bffApi";
import { getErrorMessage } from "../../api/client";
import { formatCurrency, PAYMENT_LABELS } from "../../utils/payments";
import ShiftDialog from "./ShiftDialog";
import "./SaleCancellationDialog.css";

export default function SaleCancellationDialog({ sale, onClose, onCancelled }) {
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [cancelSale, { isLoading }] = useCancelSaleMutation();

  async function submit(event) {
    event.preventDefault();
    if (!reason.trim() || isLoading) return;
    setError("");
    try {
      await cancelSale({ id: sale.id, motivo: reason.trim() }).unwrap();
      onCancelled();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  return (
    <ShiftDialog
      title={`Anular venta #${sale.id}`}
      description={`Importe de la devolución ${formatCurrency(sale.total)} · ${PAYMENT_LABELS[sale.metodo_de_pago]}`}
      onCancel={isLoading ? undefined : onClose}
    >
      <form className="sale-cancellation" onSubmit={submit}>
        <p>La devolución del dinero se realiza por el mismo medio de pago. La anulación queda en el historial.</p>
        <label htmlFor={reasonId}>Motivo de la anulación</label>
        <textarea id={reasonId} rows={3} maxLength={255} required autoFocus readOnly={isLoading}
          value={reason} onChange={(event) => setReason(event.target.value)} />
        {error && <p className="cashier-shift-error" role="alert">{error}</p>}
        <div className="cashier-shift-actions">
          <button type="button" className="cashier-shift-secondary" onClick={onClose} disabled={isLoading}>Volver</button>
          <button type="submit" className="sale-cancellation-confirm" disabled={isLoading || !reason.trim()}>
            {isLoading ? "Anulando…" : "Confirmar anulación"}
          </button>
        </div>
      </form>
    </ShiftDialog>
  );
}
