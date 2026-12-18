import { useEffect, useId, useRef } from "react";
import "./ShiftDialog.css";

export default function ShiftDialog({ open = true, title, description, onCancel, children }) {
  const dialog = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const modal = dialog.current;
    if (open && !modal.open) modal.showModal();
    if (!open && modal.open) modal.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="cashier-shift-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel?.();
      }}
    >
      {open && (
        <>
          <h2 id={titleId}>{title}</h2>
          <p id={descriptionId}>{description}</p>
          {children}
        </>
      )}
    </dialog>
  );
}

export function ShiftCashForm({ busy, error, label, submitLabel, cancelLabel, onSubmit, onCancel }) {
  const amountId = useId();
  const hintId = useId();

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    // Keep the amount as text for decimal validation on the server.
    onSubmit(new FormData(event.currentTarget).get("efectivo").trim().replace(",", "."));
  }

  return (
    <form onSubmit={submit}>
      <label htmlFor={amountId}>{label}</label>
      <div className="cashier-shift-input">
        <span aria-hidden="true">$</span>
        <input
          id={amountId}
          name="efectivo"
          type="text"
          inputMode="decimal"
          pattern="[0-9]{1,12}([.,][0-9]{1,2})?"
          autoComplete="off"
          placeholder="0,00"
          aria-describedby={hintId}
          autoFocus
          readOnly={busy}
          required
        />
      </div>
      <p id={hintId}>Si la caja está vacía, ingresá 0.</p>
      {error && <p className="cashier-shift-error" role="alert">{error}</p>}
      <div className="cashier-shift-actions">
        <button type="button" className="cashier-shift-secondary" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="submit" className="cashier-shift-primary" disabled={busy}>
          {busy ? "Guardando…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
