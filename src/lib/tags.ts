// Cache tags per tab (AD-10). Reads assign them with cacheTag; AD-3 writes expire them
// with updateTag (server actions) or revalidateTag(tag, { expire: 0 }) (route handlers).
export const TAGS = {
  sections: "sheet:sections",
  menu: "sheet:menu",
  schedules: "sheet:schedules",
  tables: "sheet:tables",
  config: "sheet:config",
  closures: "sheet:closures",
  bookings: "sheet:bookings",
  /** Textos, read on its own (never in the public batchGet): a missing tab can't take the site down. */
  texts: "sheet:texts",
} as const;
