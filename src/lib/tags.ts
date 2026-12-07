// Tags de caché por hoja (AD-10). Las lecturas los asignan con cacheTag; las escrituras de AD-3 los vencen
// con updateTag (server actions) o revalidateTag(tag, { expire: 0 }) (route handlers).
export const TAGS = {
  sections: "hoja:secciones",
  menu: "hoja:carta",
  schedules: "hoja:horarios",
  tables: "hoja:mesas",
  config: "hoja:config",
  closures: "hoja:bloqueos",
  bookings: "hoja:reservas",
} as const;
