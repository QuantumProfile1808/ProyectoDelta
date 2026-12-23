import { useEffect, useId, useRef, useState } from "react";
import { FiCheck, FiCreditCard, FiDollarSign, FiMoreHorizontal, FiRepeat, FiShoppingBag, FiX } from "react-icons/fi";
import { formatCurrency, PAYMENT_LABELS } from "../../../../../../utils/payments";
import ProductPhoto from "../ProductPhoto";
import "./CartModal.css";

const PAYMENT_ICONS = {
  efectivo: FiDollarSign,
  transferencia: FiRepeat,
  debito: FiCreditCard,
  credito: FiCreditCard,
  otro: FiMoreHorizontal,
};

const quantityFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 });

export default function CartModal({
  isOpen, onClose, onConfirm, onChangeQuantity, lines, busy = false,
  pricing, pricingError, onRetryPricing,
}) {
  const dialog = useRef(null);
  const titleId = useId();
  const receivedId = useId();
  const cashResultId = useId();
  const [paymentMethod, setPaymentMethod] = useState("transferencia");
  const [receivedAmount, setReceivedAmount] = useState("");
  const [quantityEdit, setQuantityEdit] = useState(null);

  useEffect(() => {
    const modal = dialog.current;
    if (isOpen && !modal.open) modal.showModal();
    if (!isOpen) {
      if (modal.open) modal.close();
      setPaymentMethod("transferencia");
      setReceivedAmount("");
      setQuantityEdit(null);
    }
  }, [isOpen]);

  // Compare whole cents so decimal prices yield an exact missing amount or change.
  const totalCents = lines.reduce((sum, item) => sum + Math.round(item.line_total * 100), 0);
  const totalDiscount = lines.reduce((sum, item) => sum + (item.descuento_unitario || 0) * item.cantidad, 0);
  const isCash = paymentMethod === "efectivo";
  const amountText = receivedAmount.trim();
  const validAmount = /^\d{1,12}(?:[.,]\d{0,2})?$/.test(amountText);
  const receivedCents = validAmount ? Math.round(Number(amountText.replace(",", ".")) * 100) : null;
  const changeCents = receivedCents === null ? null : receivedCents - totalCents;
  const missingCash = changeCents !== null && changeCents < 0;
  const cashMessage = amountText && !validAmount ? "Ingresá un importe válido, con hasta dos decimales."
    : missingCash ? `Faltan ${formatCurrency(-changeCents / 100)}.` : "";
  const pricesReady = !pricing && !pricingError;
  const canConfirm = Boolean(lines.length) && !quantityEdit && !busy && pricesReady
    && (!isCash || (receivedCents !== null && changeCents >= 0));

  function confirmSale(event) {
    event.preventDefault();
    if (canConfirm) onConfirm({ paymentMethod });
  }

  function close() {
    if (!busy) onClose();
  }

  function applyQuantity(item) {
    const text = quantityEdit.value.trim().replace(",", ".");
    const format = item.medida ? /^\d*\.?\d{0,3}$/ : /^\d+$/;
    const value = Number(text);
    const limit = Math.min(Number(item.stock ?? 999999999), 999999999.999);
    if (!format.test(text) || value <= 0 || value > limit || (item.consumableId && value * item.precio_unitario >= 100000000)) {
      setQuantityEdit({ ...quantityEdit, error: item.medida
        ? "Ingresá un peso válido y dentro del stock disponible."
        : "Ingresá una cantidad entera dentro del límite disponible." });
      return;
    }
    onChangeQuantity(item, value);
    setQuantityEdit(null);
  }

  return (
    <dialog
      ref={dialog}
      className="checkout-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); close(); }}
    >
      {isOpen && (
        <form className="checkout-form" onSubmit={confirmSale}>
          <header className="checkout-header">
            <span className="checkout-heading-icon" aria-hidden="true"><FiShoppingBag /></span>
            <div>
              <h2 id={titleId}>Cobrar venta</h2>
              <p>{lines.length} {lines.length === 1 ? "producto" : "productos"}</p>
            </div>
            <button type="button" className="checkout-button checkout-close" aria-label="Cerrar carrito"
              onClick={close} disabled={busy}>
              <FiX aria-hidden="true" />
            </button>
          </header>

          <div className="checkout-content">
            <section className="checkout-order" aria-label="Productos de la venta">
              <ul className="checkout-items">
                {lines.map((item) => {
                  const key = item.consumableId ?? item.producto_id;
                  return (
                    <li key={key} className="checkout-item">
                      <ProductPhoto url={item.consumableId ? "" : item.imagen_url} />
                      <div className="checkout-item-info">
                        <strong>{item.producto_nombre}</strong>
                        <p>{quantityFormat.format(item.cantidad)}{item.medida ? " kg" : ""} × {formatCurrency(item.precio_unitario)}</p>
                        {item.promocion?.nombre && (
                          <span className="checkout-promotion">
                            {item.promocion.nombre} · {formatCurrency(-item.descuento_unitario * item.cantidad)}
                          </span>
                        )}
                        <div className="checkout-item-actions">
                          {item.consumableId && <span>Consumible</span>}
                          {quantityEdit?.key === key ? <>
                            <input type="text" inputMode={item.medida ? "decimal" : "numeric"}
                              autoFocus aria-label={`Cantidad de ${item.producto_nombre}`}
                              value={quantityEdit.value}
                              onChange={(event) => setQuantityEdit({ key, value: event.target.value })}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") { event.preventDefault(); applyQuantity(item); }
                              }} />
                            <button type="button" onClick={() => applyQuantity(item)}>Aplicar</button>
                            <button type="button" onClick={() => setQuantityEdit(null)}>Cancelar</button>
                            {quantityEdit.error && <p className="checkout-error" role="alert">{quantityEdit.error}</p>}
                          </> : <>
                            <button type="button" disabled={busy || Boolean(quantityEdit)}
                              aria-label={`Editar cantidad de ${item.producto_nombre}`}
                              onClick={() => setQuantityEdit({ key, value: String(item.cantidad) })}>Editar cantidad</button>
                            <button type="button" disabled={busy || Boolean(quantityEdit)}
                              aria-label={`Quitar ${item.producto_nombre}`}
                              onClick={() => onChangeQuantity(item, 0)}>Quitar</button>
                          </>}
                        </div>
                      </div>
                      <strong className="checkout-line-total">{formatCurrency(item.line_total)}</strong>
                    </li>
                  );
                })}
              </ul>
              {!lines.length && <p className="checkout-empty">{pricing ? "Calculando productos…" : "El carrito está vacío."}</p>}
              {totalDiscount > 0 && <p className="checkout-discount">
                <span>Descuentos aplicados</span>
                <strong>{formatCurrency(totalDiscount)}</strong>
              </p>}
            </section>

            <section className="checkout-payment" aria-label="Cobro">
              <fieldset className="checkout-methods" disabled={busy}>
                <legend>Medio de pago</legend>
                <div className="checkout-method-options">
                  {Object.entries(PAYMENT_LABELS).map(([method, label]) => {
                    const Icon = PAYMENT_ICONS[method];
                    return (
                      <label className="checkout-method" key={method}>
                        <input type="radio" name="paymentMethod" value={method} checked={paymentMethod === method}
                          onChange={() => { setPaymentMethod(method); setReceivedAmount(""); }} />
                        <Icon aria-hidden="true" />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {isCash && (
                <div className="checkout-cash">
                  <label htmlFor={receivedId}>Efectivo recibido</label>
                  <div className="checkout-amount">
                    <span aria-hidden="true">$</span>
                    <input id={receivedId} type="text" inputMode="decimal" autoComplete="off" placeholder="0,00"
                      value={receivedAmount} disabled={busy}
                      aria-invalid={Boolean(cashMessage) && pricesReady}
                      aria-describedby={cashResultId}
                      onChange={(event) => setReceivedAmount(event.target.value)} />
                  </div>
                  <div id={cashResultId} aria-live="polite">
                    {pricesReady && cashMessage && <p className="checkout-error">{cashMessage}</p>}
                    {pricesReady && receivedCents !== null && changeCents >= 0 && (
                      <div className="checkout-change"><span>Vuelto</span><strong>{formatCurrency(changeCents / 100)}</strong></div>
                    )}
                  </div>
                </div>
              )}
              {pricingError && (
                <div className="checkout-pricing-error" role="alert">
                  <p className="checkout-error">{pricingError}</p>
                  <button type="button" className="checkout-button" onClick={onRetryPricing} disabled={pricing || busy}>
                    Reintentar
                  </button>
                </div>
              )}
            </section>
          </div>

          <footer className="checkout-footer">
            <div className="checkout-total">
              <span>Total a cobrar</span>
              <strong role="status">{pricing ? "Calculando…" : pricingError ? "—" : formatCurrency(totalCents / 100)}</strong>
            </div>
            <div className="checkout-actions">
              <button type="button" className="checkout-button" onClick={close} disabled={busy}>Volver a Caja</button>
              <button type="submit" className="checkout-button checkout-confirm" disabled={!canConfirm}>
                <FiCheck aria-hidden="true" /> {busy ? "Confirmando…" : "Confirmar venta"}
              </button>
            </div>
          </footer>
        </form>
      )}
    </dialog>
  );
}
