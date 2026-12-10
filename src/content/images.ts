// Photo manifest (AD-11). Every photo on the site is here, with its origin:
// - "el-muro": from El Muro (or from the real shoot).
// - "lenga": from Lenga Studio.
// - "reference": stock (Unsplash) only until the real shoot. They carry the "Foto de referencia" mark
//   and the production build fails if any is left (scripts/draft-guard.mjs).
// The key is the file name in fotos/ (no extension). `Carta.foto` in the spreadsheet is one of these keys.
import generated from "./images.generated.json";
import type { Locale } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site-url";

export type PhotoOrigin = "el-muro" | "lenga" | "reference";

export type Image = {
  origin: PhotoOrigin;
  alt: Record<Locale, string>;
  credit?: string;
};

export const images = {
  salon: {
    origin: "el-muro",
    alt: {
      es: "El salón de El Muro: mesas de madera tallada, ventanales y la montaña de fondo",
      en: "El Muro's dining room: carved wooden tables, big windows and the mountains behind",
      fr: "La salle d’El Muro : tables en bois sculpté, baies vitrées et la montagne au fond",
      de: "Die Gaststube von El Muro: geschnitzte Holztische, große Fenster und dahinter die Berge",
      pt: "O salão do El Muro: mesas de madeira entalhada, janelões e a montanha ao fundo",
      zh: "El Muro 的餐厅：雕花木桌、大窗，背景是群山",
      ru: "Зал El Muro: резные деревянные столы, большие окна и горы за ними",
      he: "האולם של El Muro: שולחנות עץ מגולפים, חלונות גדולים וההרים ברקע",
    },
  },
  // El Muro's front at dusk, with the string lights on (Lenga Studio shoot, 26/11/2026). Hero.
  fachada: {
    origin: "el-muro",
    alt: {
      es: "El frente de El Muro al anochecer: la casa de madera con las luces encendidas, el cartel tallado y los cerros detrás",
      en: "El Muro's front at dusk: the wooden house with its lights on, the carved sign and the hills behind",
      fr: "La façade d’El Muro à la tombée du jour : la maison en bois éclairée, l’enseigne sculptée et les collines derrière",
      de: "Die Fassade von El Muro in der Dämmerung: das Holzhaus mit brennenden Lichtern, das geschnitzte Schild und dahinter die Berge",
      pt: "A fachada do El Muro ao anoitecer: a casa de madeira com as luzes acesas, a placa entalhada e os morros ao fundo",
      zh: "黄昏时的 El Muro 门面：亮着灯的木屋、雕刻的招牌，背后是山峦",
      ru: "Фасад El Muro в сумерках: деревянный дом с зажжёнными огнями, резная вывеска и горы позади",
      he: "החזית של El Muro עם רדת הערב: בית העץ מואר, השלט המגולף והגבעות מאחור",
    },
  },
  // The yard's asador with the lamb on the cross (shoot of 5/12/2026). Photo for "La casa".
  "asador-patio": {
    origin: "el-muro",
    alt: {
      es: "Cordero en la cruz sobre las brasas en el patio de El Muro; al lado, el asador mira el fuego y detrás asoma el cerro",
      en: "Lamb on the cross over the embers in El Muro's yard; beside it, the cook watches the fire with the mountain behind",
      fr: "Agneau à la croix sur les braises dans la cour d’El Muro ; à côté, l’asador surveille le feu, la montagne derrière",
      de: "Lamm am Kreuzspieß über der Glut im Hof von El Muro; daneben behält der Grillmeister das Feuer im Blick, dahinter ragt der Berg auf",
      pt: "Cordeiro na cruz sobre as brasas no pátio do El Muro; ao lado, o assador cuida do fogo e, ao fundo, aparece o morro",
      zh: "El Muro 院子里，羊肉架在十字架上，在炭火旁烤制；一旁的烤肉师傅照看着火候，背后山峰隐约可见",
      ru: "Ягнёнок на кресте над углями во дворе El Muro; рядом повар следит за огнём, а позади виднеется гора",
      he: "טלה על הצלב מעל הגחלים בחצר של El Muro; לצידו, איש האסאדו משגיח על האש וההר מבצבץ מאחור",
    },
  },
  "torre-atardecer": {
    origin: "lenga",
    credit: "Lenga Studio · El Chaltén",
    alt: {
      es: "Atardecer sobre el cordón del Cerro Torre",
      en: "Sunset over the Cerro Torre range",
      fr: "Coucher de soleil sur le massif du Cerro Torre",
      de: "Sonnenuntergang über dem Massiv des Cerro Torre",
      pt: "Pôr do sol sobre o maciço do Cerro Torre",
      zh: "Cerro Torre 山脉上空的日落",
      ru: "Закат над хребтом Cerro Torre",
      he: "שקיעה מעל רכס Cerro Torre",
    },
  },
  "torre-bn": {
    origin: "lenga",
    credit: "Lenga Studio · Cerro Torre",
    alt: {
      es: "Agujas del Cerro Torre entre nubes, en blanco y negro",
      en: "Cerro Torre spires among clouds, in black and white",
      fr: "Les aiguilles du Cerro Torre dans les nuages, en noir et blanc",
      de: "Die Felsnadeln des Cerro Torre in den Wolken, in Schwarz-Weiß",
      pt: "Agulhas do Cerro Torre entre nuvens, em preto e branco",
      zh: "云雾间的 Cerro Torre 尖峰，黑白照片",
      ru: "Пики Cerro Torre в облаках, чёрно-белое фото",
      he: "צריחי הסלע של Cerro Torre בין העננים, בשחור-לבן",
    },
  },
  "fuego-nieve": {
    origin: "reference",
    alt: { es: "Fuego encendido en la nieve", en: "A fire burning in the snow", fr: "Un feu allumé dans la neige", de: "Ein Feuer brennt im Schnee", pt: "Fogo aceso na neve", zh: "雪地里燃烧的篝火", ru: "Костёр на снегу", he: "מדורה בוערת בשלג" },
  },
  empanadas: {
    origin: "reference",
    alt: { es: "Empanadas doradas en un plato", en: "Golden empanadas on a plate", fr: "Empanadas dorées dans une assiette", de: "Goldbraune Empanadas auf einem Teller", pt: "Empanadas douradas em um prato", zh: "盘中金黄的 empanada 馅饼", ru: "Золотистые эмпанады на тарелке", he: "אמפנדות זהובות בצלחת" },
  },
  // El Muro's dishes (shoot of 5/12/2026): Un día and menu thumbnails.
  goulash: {
    origin: "el-muro",
    alt: {
      es: "Goulash de El Muro con spätzle, una copa de vino tinto y una botella de El Chivo",
      en: "El Muro's goulash with spätzle, a glass of red wine and a bottle of El Chivo",
      fr: "Le goulasch d’El Muro aux spätzle, un verre de vin rouge et une bouteille d’El Chivo",
      de: "Das Gulasch von El Muro mit Spätzle, einem Glas Rotwein und einer Flasche El Chivo",
      pt: "Goulash do El Muro com spätzle, uma taça de vinho tinto e uma garrafa de El Chivo",
      zh: "El Muro 的古拉什炖肉配德式面疙瘩（spätzle），一杯红葡萄酒和一瓶 El Chivo",
      ru: "Гуляш El Muro со шпецле, бокал красного вина и бутылка El Chivo",
      he: "הגולאש של El Muro עם שפצלה, כוס יין אדום ובקבוק El Chivo",
    },
  },
  lasagna: {
    origin: "el-muro",
    alt: {
      es: "Lasagna gratinada en su fuente, recién salida del horno",
      en: "Baked lasagna in its dish, fresh from the oven",
      fr: "Lasagnes gratinées dans leur plat, tout juste sorties du four",
      de: "Überbackene Lasagne in der Form, frisch aus dem Ofen",
      pt: "Lasanha gratinada na travessa, recém-saída do forno",
      zh: "刚出炉的焗千层面，还盛在烤盘里",
      ru: "Запечённая лазанья в форме, прямо из духовки",
      he: "לזניה מוקרמת בתבנית, טרייה מהתנור",
    },
  },
  locro: {
    origin: "el-muro",
    alt: {
      es: "Locro en cazuela de barro, con maíz, porotos y pimentón",
      en: "Locro in a clay bowl, with corn, beans and paprika",
      fr: "Locro dans un bol en terre, au maïs, aux haricots et au paprika",
      de: "Locro im Tontopf, mit Mais, Bohnen und Paprika",
      pt: "Locro na cumbuca de barro, com milho, feijão e páprica",
      zh: "陶钵里的 locro，有玉米、豆子和红椒粉",
      ru: "Локро в глиняном горшочке с кукурузой, фасолью и паприкой",
      he: "לוקרו בקערת חרס, עם תירס, שעועית ופפריקה",
    },
  },
  lomo: {
    origin: "reference",
    alt: {
      es: "Lomo con espárragos y una copa de vino",
      en: "Tenderloin with asparagus and a glass of wine",
      fr: "Filet aux asperges et un verre de vin",
      de: "Rinderfilet mit Spargel und einem Glas Wein",
      pt: "Filé mignon com aspargos e uma taça de vinho",
      zh: "牛里脊配芦笋和一杯葡萄酒",
      ru: "Вырезка со спаржей и бокал вина",
      he: "פילה בקר עם אספרגוס וכוס יין",
    },
  },
  "cordero-asador": {
    origin: "el-muro",
    alt: {
      es: "Cordero patagónico en la cruz, sobre las brasas del asador en el patio de El Muro, con el cerro detrás",
      en: "Patagonian lamb on the cross over the embers in El Muro's yard, with the mountain behind",
      fr: "Agneau de Patagonie à la croix sur les braises, dans la cour d’El Muro, la montagne derrière",
      de: "Patagonisches Lamm am Kreuzspieß über der Glut im Hof von El Muro, dahinter der Berg",
      pt: "Cordeiro patagônico na cruz, sobre as brasas do assador no pátio do El Muro, com o morro ao fundo",
      zh: "El Muro 院子里，巴塔哥尼亚羊肉架在十字架上，在炭火旁烤制，背后是山峰",
      ru: "Патагонский ягнёнок на кресте над углями во дворе El Muro, позади гора",
      he: "טלה פטגוני על הצלב מעל גחלי האסאדו בחצר של El Muro, וההר מאחור",
    },
  },
  "sopa-pan": {
    origin: "reference",
    alt: { es: "Sopa con pan", en: "Soup with bread", fr: "Soupe et pain", de: "Suppe mit Brot", pt: "Sopa com pão", zh: "汤配面包", ru: "Суп с хлебом", he: "מרק ולחם" },
  },
  "sopa-calabaza": {
    origin: "reference",
    alt: { es: "Sopa de calabaza", en: "Pumpkin soup", fr: "Soupe de potiron", de: "Kürbissuppe", pt: "Sopa de abóbora", zh: "南瓜汤", ru: "Тыквенный суп", he: "מרק דלעת" },
  },
  "guiso-oscuro": {
    origin: "reference",
    alt: { es: "Guiso en una olla", en: "Stew in a pot", fr: "Ragoût dans une cocotte", de: "Eintopf in einem Topf", pt: "Ensopado na panela", zh: "锅里的炖菜", ru: "Рагу в кастрюле", he: "תבשיל בסיר" },
  },
  parrilla: {
    origin: "reference",
    alt: { es: "Carnes a la parrilla", en: "Meat on the grill", fr: "Viandes au gril", de: "Fleisch vom Grill", pt: "Carnes na parrilla", zh: "炭烤肉类", ru: "Мясо на гриле", he: "בשרים על הגריל" },
  },
  corte: {
    origin: "reference",
    alt: { es: "Corte de carne a la parrilla", en: "Grilled cut of beef", fr: "Pièce de bœuf grillée", de: "Ein Stück Rindfleisch vom Grill", pt: "Corte de carne grelhado", zh: "炭烤牛排", ru: "Говяжий стейк на гриле", he: "נתח בקר על הגריל" },
  },
  bife: {
    origin: "el-muro",
    alt: {
      es: "Bife de chorizo con papas al horno, salsa criolla y una copa de vino tinto",
      en: "Sirloin steak with roast potatoes, salsa criolla and a glass of red wine",
      fr: "Faux-filet, pommes de terre au four, salsa criolla et un verre de vin rouge",
      de: "Bife de Chorizo mit Ofenkartoffeln, Salsa criolla und einem Glas Rotwein",
      pt: "Bife de chorizo com batatas assadas, salsa criolla e uma taça de vinho tinto",
      zh: "西冷牛排配烤土豆、salsa criolla 酱和一杯红葡萄酒",
      ru: "Бифе-де-чорисо с запечённым картофелем, соусом криолья и бокалом красного вина",
      he: "סטייק סינטה עם תפוחי אדמה בתנור, סלסה קריולה וכוס יין אדום",
    },
  },
  pescado: {
    origin: "reference",
    alt: { es: "Pescado con verduras", en: "Fish with vegetables", fr: "Poisson aux légumes", de: "Fisch mit Gemüse", pt: "Peixe com legumes", zh: "鱼配蔬菜", ru: "Рыба с овощами", he: "דג עם ירקות" },
  },
  lentejas: {
    origin: "reference",
    alt: { es: "Guiso de lentejas", en: "Lentil stew", fr: "Ragoût de lentilles", de: "Linseneintopf", pt: "Ensopado de lentilha", zh: "扁豆炖菜", ru: "Чечевичное рагу", he: "תבשיל עדשים" },
  },
  "tarta-manzana": {
    origin: "reference",
    alt: { es: "Tarta de manzana", en: "Apple pie", fr: "Tarte aux pommes", de: "Apfelkuchen", pt: "Torta de maçã", zh: "苹果派", ru: "Яблочный пирог", he: "פאי תפוחים" },
  },
  chocolate: {
    origin: "reference",
    alt: { es: "Postre de chocolate", en: "Chocolate dessert", fr: "Dessert au chocolat", de: "Schokoladendessert", pt: "Sobremesa de chocolate", zh: "巧克力甜点", ru: "Шоколадный десерт", he: "קינוח שוקולד" },
  },
  flan: {
    origin: "reference",
    alt: { es: "Flan con dulce de leche", en: "Flan with dulce de leche", fr: "Flan au dulce de leche", de: "Flan mit Dulce de Leche", pt: "Pudim com doce de leite", zh: "焦糖布丁配牛奶焦糖酱", ru: "Флан с дульсе де лече", he: "פלאן עם דולסה דה לצ'ה" },
  },
} as const satisfies Record<string, Image>;

export type ImageKey = keyof typeof images;

export type Variants = { width: number; height: number; widths: number[]; blur: string };
const variants = generated as Record<string, Variants>;

export function isImageKey(key: unknown): key is ImageKey {
  return typeof key === "string" && Object.hasOwn(images, key);
}

export function image(key: ImageKey): Image & { key: ImageKey; variants?: Variants } {
  return { key, ...images[key], variants: variants[key] };
}

/** URL of a variant generated by scripts/optimize-images.mjs. */
export function imageUrl(key: ImageKey, width: number, format: "avif" | "webp" = "webp") {
  return `/img/${key}-${width}.${format}`;
}

/** Default variant: the first one of 800 px or more, or the widest if the original is smaller. */
export function defaultImageUrl(key: ImageKey, format: "avif" | "webp" = "webp"): string {
  const widths = variants[key]?.widths ?? [];
  if (!widths.length) return "";
  return imageUrl(key, widths.find((w) => w >= 800) ?? widths[widths.length - 1], format);
}

/** 600 px JPEG with an absolute URL, for mails (AD-6). undefined if the key isn't in the manifest. */
export function mailPhotoUrl(key: string): string | undefined {
  if (!isImageKey(key) || !variants[key]) return undefined;
  return `${SITE_URL}/img/${key}-600.jpg`;
}

/** A table's photo for the widget, the ticket and the booking page (800 px, WebP). */
export function tablePhotoUrl(key: string | undefined): string | undefined {
  if (!key || !isImageKey(key)) return undefined;
  return defaultImageUrl(key) || undefined;
}

export function hasReferencePhotos(keys: Iterable<ImageKey>): boolean {
  for (const c of keys) if (images[c].origin === "reference") return true;
  return false;
}
