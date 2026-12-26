export interface MenuLink {
  href: string;
  label: string;
  children?: MenuLink[];
}

// Festival pass season: pass on sale (2026-11-01) until the pass event's last
// day (2027-01-17, D23), when the site hides it. Colombia dates, inclusive.
// The header's "buy pass" CTA is off for now (Julio, 2026-11-01): the header
// shows "join" everywhere. Set to true to bring it back for the season below.
export const PASS_CTA_ENABLED = false;
// The header's "join" CTA is off for now too (Julio, 2026-11-01): no header button.
export const JOIN_CTA_ENABLED = false;
export const PASS_SEASON_START = "2026-11-01";
export const PASS_SEASON_END = "2027-01-17";
export const PASS_SLUG = "pase-afroin-2027-santa-marta";

export function colombiaDate(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

export function isPassSeason(now: Date): boolean {
  const d = colombiaDate(now);
  return d >= PASS_SEASON_START && d <= PASS_SEASON_END;
}

// Palenque has no pass: its pages keep the "join" CTA (es/en/fr paths).
export function isPalenquePath(pathname: string): boolean {
  return /\/palenque(\/|$)/.test(pathname) && /\/(programacion|program|programme)\/2027\//.test(pathname);
}

type T = (key: any) => string;
type PathFn = (path: string, lang: string) => string;

export function buildMainMenu(t: T, path: PathFn, lang: string) {
  const items: MenuLink[] = [
    { href: path("/programacion", lang), label: t("nav.tour") },
    { href: path("/eventos", lang), label: t("nav.events") },
    { href: path("/tienda", lang), label: t("nav.store") },
    {
      href: path("/#sobre", lang),
      label: t("nav.us"),
      children: [
        { href: path("/#sobre", lang), label: t("nav.about") },
        { href: path("/#galeria", lang), label: t("nav.gallery") },
        { href: path("/aliados", lang), label: t("nav.allies") },
      ],
    },
  ];
  const footerLinks: MenuLink[] = [
    items[0],
    items[1],
    { href: path("/entradas", lang), label: t("nav.tickets") },
    items[2],
    ...(items[3].children as MenuLink[]),
    { href: path("/#contacto", lang), label: t("nav.contact") },
  ];
  return {
    items,
    footerLinks,
    passUrl: path(`/eventos/${PASS_SLUG}`, lang),
    joinUrl: path("/#unirse", lang),
  };
}
