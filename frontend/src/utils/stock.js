const units = new Intl.NumberFormat("es-AR");
const kilograms = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

export function formatStock(product) {
  return product.medida
    ? `${kilograms.format(product.stock)} kg`
    : units.format(product.stock);
}
