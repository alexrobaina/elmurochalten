// Plantilla de la planilla de El Muro (ver docs/planilla.md).
// Uso: npm run planilla
// Escribe en scripts/plantilla-planilla/salida/:
//   - un CSV por hoja (Secciones, Carta, Horarios y Config con la carta real del PDF; Reservas y Bloqueos vacías);
//   - crear-planilla.gs: Apps Script que arma todas las hojas con encabezados, formatos, casillas,
//     validaciones, protecciones y los datos de ejemplo. Se pega en Extensiones → Apps Script de una
//     planilla nueva y se corre `crearPlanilla` una vez.
// Las columnas salen de src/adapters/sheets/parsers.ts (HOJAS) y los datos de src/adapters/local/planilla.json.
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(import.meta.dirname, "../..");
const leer = (p) => fs.readFileSync(path.join(raiz, p), "utf8");
const salida = path.join(import.meta.dirname, "salida");

// Columnas por hoja, del único lugar donde están definidas.
const fuenteParsers = leer("src/adapters/sheets/parsers.ts");
const bloque = /export const HOJAS = \{([\s\S]*?)\} as const;/.exec(fuenteParsers)[1];
const HOJAS = Object.fromEntries(
  [...bloque.matchAll(/(\w+): \[([\s\S]*?)\]/g)].map(([, hoja, cols]) => [hoja, [...cols.matchAll(/"(\w+)"/g)].map((m) => m[1])]),
);
const datos = JSON.parse(leer("src/adapters/local/planilla.json"));
const fotos = Object.keys(JSON.parse(leer("src/content/images.generated.json")));
const clavesConfig = [.../export const CLAVES_CONFIG = \[([\s\S]*?)\]/.exec(leer("src/features/config/tipos.ts"))[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);

for (const [hoja, columnas] of Object.entries(HOJAS)) {
  const enJson = datos[hoja]?.[0];
  if (enJson && enJson.join() !== columnas.join()) throw new Error(`Las columnas de ${hoja} en planilla.json no coinciden con parsers.ts`);
}

fs.mkdirSync(salida, { recursive: true });
const csv = (v) => (v === null || v === undefined ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v).replace(/^true$/, "TRUE").replace(/^false$/, "FALSE"));
for (const [hoja, columnas] of Object.entries(HOJAS)) {
  const filas = datos[hoja] ?? [columnas];
  fs.writeFileSync(path.join(salida, `${hoja}.csv`), filas.map((f) => f.map(csv).join(",")).join("\n") + "\n");
}

// Formato por columna: texto (@), entero (0), casilla (checkbox).
const TEXTO = new Set(["id", "seccion_id", "fecha", "hora", "telefono", "desde", "hasta", "hora_desde", "hora_hasta", "creado_en", "actualizado_en", "recordatorio_enviado", "clave", "valor", "foto", "email", "idioma", "estado", "origen"]);
const ENTERO = new Set(["orden", "precio", "personas", "dia_semana"]);
const CASILLA = new Set(["visible", "veggie", "activo"]);
const formatos = Object.fromEntries(
  Object.entries(HOJAS).map(([h, cols]) => [h, cols.map((c) => (CASILLA.has(c) ? "casilla" : ENTERO.has(c) ? "entero" : TEXTO.has(c) ? "texto" : "libre"))]),
);

const gs = `// Generado por scripts/plantilla-planilla/generar.mjs. No editar a mano.
// Arma la planilla de El Muro: Extensiones → Apps Script, pegar este archivo y ejecutar crearPlanilla().
const HOJAS = ${JSON.stringify(HOJAS)};
const FORMATOS = ${JSON.stringify(formatos)};
const DATOS = ${JSON.stringify(Object.fromEntries(Object.entries(datos).filter(([k]) => !k.startsWith("_"))))};
const FOTOS = ${JSON.stringify(fotos)};
const CLAVES_CONFIG = ${JSON.stringify(clavesConfig)};
const SOLO_APP = ["Reservas", "Bloqueos"];

// Letra de columna (1 → A, 27 → AA).
function letra(n) {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function crearPlanilla() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // Nunca pisar datos reales (Reservas incluida): solo se arma sobre hojas nuevas o vacías.
  const conDatos = Object.keys(HOJAS).filter(function (nombre) {
    const sh = ss.getSheetByName(nombre);
    return sh && sh.getLastRow() > 1;
  });
  if (conDatos.length) throw new Error("Estas hojas ya tienen datos y no se tocan: " + conDatos.join(", ") + ". Usá una planilla nueva.");
  Object.keys(HOJAS).forEach(function (nombre) {
    const cols = HOJAS[nombre];
    const sh = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
    sh.clear();
    const filas = Math.max(1000, (DATOS[nombre] || []).length + 200);
    if (sh.getMaxRows() < filas) sh.insertRowsAfter(sh.getMaxRows(), filas - sh.getMaxRows());
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold").setBackground("#E5DAC3");
    sh.setFrozenRows(1);
    FORMATOS[nombre].forEach(function (f, i) {
      const r = sh.getRange(2, i + 1, filas - 1, 1);
      if (f === "texto") r.setNumberFormat("@");
      if (f === "entero") r.setNumberFormat("0").setDataValidation(SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(0).setAllowInvalid(false).setHelpText("Número entero, sin $ ni puntos").build());
      if (f === "casilla") r.insertCheckboxes();
    });
    const col = function (c) { return sh.getRange(2, cols.indexOf(c) + 1, filas - 1, 1); };
    if (cols.indexOf("dia_semana") >= 0) col("dia_semana").setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(1, 7).setAllowInvalid(false).setHelpText("1 = lunes … 7 = domingo").build());
    if (nombre === "Horarios") col("hora").setDataValidation(SpreadsheetApp.newDataValidation().requireFormulaSatisfied('=REGEXMATCH(TO_TEXT(' + letra(cols.indexOf("hora") + 1) + '2), "^([01][0-9]|2[0-3]):[0-5][0-9]$")').setAllowInvalid(false).setHelpText("Hora HH:mm, por ejemplo 20:30").build());
    if (nombre === "Carta") {
      col("foto").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(FOTOS, true).setAllowInvalid(false).build());
      const colId = letra(HOJAS.Secciones.indexOf("id") + 1);
      col("seccion_id").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(ss.getRange("Secciones!" + colId + "2:" + colId), true).setAllowInvalid(false).build());
    }
    if (nombre === "Config") col("clave").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CLAVES_CONFIG, true).setAllowInvalid(false).build());
    const datos = (DATOS[nombre] || []).slice(1);
    if (datos.length) sh.getRange(2, 1, datos.length, cols.length).setValues(datos.map(function (f) { return f.map(function (v) { return v === null ? "" : v; }); }));
    if (SOLO_APP.indexOf(nombre) >= 0) {
      const p = sh.protect().setDescription("Solo escribe la web (AD-2)");
      p.setWarningOnly(true);
    }
    sh.autoResizeColumns(1, cols.length);
  });
  const sobrante = ss.getSheetByName("Hoja 1") || ss.getSheetByName("Sheet1");
  if (sobrante && ss.getSheets().length > 1) ss.deleteSheet(sobrante);
}
`;
fs.writeFileSync(path.join(salida, "crear-planilla.gs"), gs);
console.log(`✓ ${Object.keys(HOJAS).length} hojas → ${path.relative(raiz, salida)}/ (CSV + crear-planilla.gs)`);
