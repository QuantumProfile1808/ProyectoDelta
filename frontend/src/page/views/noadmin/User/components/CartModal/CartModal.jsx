import "./CartModal.css";
import React, { useState, useEffect } from "react";
import ReactDOM from "react-dom";
import { PAYMENT_LABELS } from "../../../../../../utils/payments";


export default function CartModal({ isOpen, onClose, onConfirm, onRemoveConsumable, lines, busy = false }) {
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState("transferencia");
  const [receivedAmount, setReceivedAmount] = useState("");

  useEffect(() => {
    if (isOpen) {
      setSelectedPaymentMethod("transferencia");
      setReceivedAmount("");
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const saleTotal = Number(lines.reduce((acc, item) => acc + item.line_total, 0).toFixed(2));

  const totalDiscount = lines.reduce(
    (acc, item) => acc + (item.descuento_unitario || 0) * item.cantidad,
    0
  );

  const isCash = selectedPaymentMethod === "efectivo";
  const received = parseFloat(receivedAmount) || 0;

  const insufficientAmount =
    isCash && receivedAmount !== "" && received < saleTotal;
  const canConfirm = !isCash || (receivedAmount !== "" && received >= saleTotal);
  const changeDue = isCash && canConfirm ? received - saleTotal : null;

  function confirmSale() {
    if (!busy && canConfirm) onConfirm({ paymentMethod: selectedPaymentMethod });
  }

  return ReactDOM.createPortal(
    <div className="modal-overlay">
      <div className="modal">
        <button onClick={onClose} className="modal-close" disabled={busy}>
          ✖
        </button>
        <h2>Detalles del Pedido</h2>

        <div className="table-wrapper">
          <table className="table-modal">
            <thead>
              <tr>
                <th>Desc.</th>
                <th>Cant.</th>
                <th>Precio</th>
                <th>Descuento/Item</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((item) => (
                <tr key={item.consumableId ?? item.producto_id}>
                  <td className="desc-cell">
                    {item.producto_nombre}
                    {item.promocion?.nombre && (
                      <span className="badge-discount">
                        {item.promocion.nombre}
                      </span>
                    )}
                    {item.consumableId && (
                      <div className="cart-consumable-actions">
                        <span>Consumible</span>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Quitar ${item.producto_nombre}`}
                          onClick={() => onRemoveConsumable(item.consumableId)}
                        >
                          Quitar
                        </button>
                      </div>
                    )}
                  </td>
                  <td>{item.cantidad}</td>
                  <td>${item.precio_unitario.toFixed(2)}</td>
                  <td>
                    {item.descuento_unitario
                      ? `-$${item.descuento_unitario.toFixed(2)}`
                      : "—"}
                  </td>
                  <td>${item.line_total.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="modal-total">
          Total: <strong>${saleTotal.toFixed(2)}</strong>
        </div>

        {totalDiscount > 0 && (
          <div className="modal-discount">
            Descuentos aplicados: <strong>${totalDiscount.toFixed(2)}</strong>
          </div>
        )}

        <label>
          Forma de pago:
          <select
            value={selectedPaymentMethod}
            disabled={busy}
            onChange={(e) => {
              setSelectedPaymentMethod(e.target.value);
              setReceivedAmount("");
            }}
          >
            {Object.entries(PAYMENT_LABELS).map(([method, label]) => (
              <option key={method} value={method}>{label}</option>
            ))}
          </select>
        </label>

        {isCash && (
          <div className="cash-input">
            <label>
              Monto recibido:
              <input
                type="number"
                min="0"
                step="0.01"
                value={receivedAmount}
                disabled={busy}
                onChange={(e) => setReceivedAmount(e.target.value)}
              />
            </label>
            {insufficientAmount && (
              <p className="modal-error">
                Monto insuficiente (${saleTotal.toFixed(2)})
              </p>
            )}
          </div>
        )}

        <div className="modal-buttons">
          <button className="btn-cancel" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button
            className="btn-confirm"
            onClick={confirmSale}
            disabled={!canConfirm || busy || !lines.length}
          >
            {busy ? "Confirmando…" : "Confirmar venta"}
          </button>
        </div>

        {changeDue !== null && (
          <div className="modal-change">Vuelto: ${changeDue.toFixed(2)}</div>
        )}
      </div>
    </div>,
    document.body
  );
}
