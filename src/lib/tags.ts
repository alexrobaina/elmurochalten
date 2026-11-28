// Tags de caché por hoja (AD-10). Las lecturas los asignan con cacheTag; las escrituras de AD-3 los vencen
// con updateTag (server actions) o revalidateTag(tag, { expire: 0 }) (route handlers).
export const TAGS = {
  secciones: "hoja:secciones",
  carta: "hoja:carta",
  horarios: "hoja:horarios",
  mesas: "hoja:mesas",
  config: "hoja:config",
  bloqueos: "hoja:bloqueos",
  reservas: "hoja:reservas",
} as const;
