// `price` is an integer in pesos; it's only formatted in the UI: $ 40.000
export function formatPrice(price: number): string {
  return `$ ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 }).format(price)}`;
}
