import { translator } from "@/content/dictionaries";
import { emphasis } from "@/lib/emphasis";
import { HOME_PATH, type Locale } from "@/lib/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Arch } from "./Logo";

export function NotFoundView({ locale }: { locale: Locale }) {
  const t = translator(locale);
  return (
    <main className="wrap notfound">
      <a className="brand" href={HOME_PATH[locale]} aria-label={t("brand.aria")}>
        <Arch />
        <b>el Muro</b>
      </a>
      <h1>{emphasis(t("nf.title"))}</h1>
      <p>{t("nf.text")}</p>
      <div>
        <a className="btn btn-amber" href={HOME_PATH[locale]}>
          <span>{t("nf.back")}</span> <span className="arr" aria-hidden="true">→</span>
        </a>
      </div>
      <LanguageSwitcher locale={locale} label={t("lang.aria")} />
    </main>
  );
}
