// `precio` es un entero en pesos; se formatea solo en la interfaz: $ 40.000
export function formatearPrecio(precio: number): string {
  return `$ ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 }).format(precio)}`;
}
