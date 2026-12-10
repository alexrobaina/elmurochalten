// The site's enabled languages (AD-9), from Config `idiomas` (cached read, tag `sheet:config`, AD-10): what the language
// switcher, hreflang, the sitemap, the JSON-LD and the panel's language tabs use. Never throws: without Config, the
// default languages (es, en, fr).
import { enabledLocales, getConfig } from "@/features/config/service";
import { DEFAULT_ENABLED, type Locale } from "./i18n";
import { getRepos } from "./container";
import { log } from "./log";

export async function loadEnabledLocales(): Promise<Locale[]> {
  try {
    const { config } = await getConfig((await getRepos()).config);
    return enabledLocales(config);
  } catch (error) {
    log({ event: "locales_config_failed", error });
    return [...DEFAULT_ENABLED];
  }
}
