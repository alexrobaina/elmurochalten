// Tags de caché por hoja (AD-10). Las lecturas los asignan con cacheTag; las escrituras de AD-3 los vencen
// con updateTag (server actions) o revalidateTag(tag, { expire: 0 }) (route handlers).
export const TAGS = {
  sections: "sheet:sections",
  menu: "sheet:menu",
  schedules: "sheet:schedules",
  tables: "sheet:tables",
  config: "sheet:config",
  closures: "sheet:closures",
  bookings: "sheet:bookings",
} as const;
