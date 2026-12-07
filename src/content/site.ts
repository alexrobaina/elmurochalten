// Solo lo que no cambia (AD-16): nombre, dirección y coordenadas.
// Teléfono, WhatsApp, Instagram, horarios y plato destacado van en la hoja Config.
export const site = {
  name: "El Muro",
  longName: "El Muro · Fonda Gourmet",
  address: {
    street: "Av. San Martín 948",
    locality: "El Chaltén",
    province: "Santa Cruz",
    postalCode: "9301",
    country: "AR",
  },
  // Aproximadas (centro de El Chaltén sobre la San Martín). Verificar con El Muro antes del lanzamiento.
  coordinates: { lat: -49.3311, lng: -72.8862 },
  openedIn: 2001,
} as const;

/**
 * Temporadas que lleva cocinando El Muro, calculadas al compilar desde `site.desde` (next.config.ts las fija en
 * EL_MURO_TEMPORADAS): cada build y cada regeneración de la temporada siguiente las actualiza solas.
 */
export const seasons: number = Number(process.env.EL_MURO_TEMPORADAS) || new Date().getFullYear() - site.openedIn;

/** Google Maps con la dirección de El Muro (pie, ticket y mails). */
export const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  `${site.name}, ${site.address.street}, ${site.address.locality}`,
)}&center=${site.coordinates.lat},${site.coordinates.lng}`;
