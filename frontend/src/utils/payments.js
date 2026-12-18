const ars = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });

export const PAYMENT_LABELS = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  debito: "Débito",
  credito: "Crédito",
  otro: "Otro",
};

export function formatCurrency(value) {
  return value == null ? "—" : ars.format(Number(value));
}
