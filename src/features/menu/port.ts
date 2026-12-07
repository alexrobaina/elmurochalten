import type { Result } from "@/lib/result";
import type { RawMenu } from "./types";

export interface MenuRepo {
  readMenu(): Promise<Result<RawMenu, "service_unavailable">>;
}
