// Solo lo que no cambia (AD-16): nombre, dirección y coordenadas.
// Teléfono, WhatsApp, Instagram, horarios y plato destacado van en la hoja Config.
export const site = {
  nombre: "El Muro",
  nombreLargo: "El Muro · Fonda Gourmet",
  direccion: {
    calle: "Av. San Martín 948",
    localidad: "El Chaltén",
    provincia: "Santa Cruz",
    codigoPostal: "9301",
    pais: "AR",
  },
  // Aproximadas (centro de El Chaltén sobre la San Martín). Verificar con El Muro antes del lanzamiento.
  coordenadas: { lat: -49.3311, lng: -72.8862 },
  desde: 2001,
} as const;

/**
 * Temporadas que lleva cocinando El Muro, calculadas al compilar desde `site.desde` (next.config.ts las fija en
 * EL_MURO_TEMPORADAS): cada build y cada regeneración de la temporada siguiente las actualiza solas.
 */
export const temporadas: number = Number(process.env.EL_MURO_TEMPORADAS) || new Date().getFullYear() - site.desde;

/** Google Maps con la dirección de El Muro (pie, ticket y mails). */
export const linkMapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  `${site.nombre}, ${site.direccion.calle}, ${site.direccion.localidad}`,
)}&center=${site.coordenadas.lat},${site.coordenadas.lng}`;
