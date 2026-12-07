// Only what doesn't change (AD-16): name, address and coordinates.
// Phone, WhatsApp, Instagram, schedules and the signature dish live in the Config sheet.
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
  // Approximate (central El Chaltén, on San Martín). Check with El Muro before launch.
  coordinates: { lat: -49.3311, lng: -72.8862 },
  openedIn: 2001,
} as const;

/**
 * Seasons El Muro has been cooking, computed at build time from `site.openedIn` (next.config.ts sets them in
 * EL_MURO_TEMPORADAS): every build and every regeneration in the following season updates them on its own.
 */
export const seasons: number = Number(process.env.EL_MURO_TEMPORADAS) || new Date().getFullYear() - site.openedIn;

/** Google Maps link to El Muro's address (footer, ticket and mails). */
export const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  `${site.name}, ${site.address.street}, ${site.address.locality}`,
)}&center=${site.coordinates.lat},${site.coordinates.lng}`;
