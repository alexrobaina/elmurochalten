// Expiring cache tags after a panel write (AD-10): changes show up on the next load. Outside Next (tests) it does
// nothing but log.
import { updateTag } from "next/cache";
import { log } from "@/lib/log";

export function expireTags(tags: string[]) {
  for (const t of tags) {
    try {
      updateTag(t);
    } catch (error) {
      log({ event: "update_tag_failed", error });
    }
  }
}
