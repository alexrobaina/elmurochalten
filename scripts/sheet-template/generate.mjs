// Plantilla de la planilla de El Muro (ver docs/planilla.md).
// Uso: npm run sheet-template            (planilla nueva)
//      npm run sheet-template -- --migrate (planilla que ya tiene datos)
// Escribe en scripts/sheet-template/output/:
//   - un CSV por hoja (Secciones, Carta, Horarios, Mesas y Config con los datos de lanzamiento; Reservas y
//     Bloqueos vacías);
//   - create-spreadsheet.gs: Apps Script que arma todas las hojas con encabezados, formatos, casillas,
//     validaciones, protecciones y los datos de ejemplo. Se pega en Extensiones → Apps Script de una
//     planilla nueva y se corre `createSpreadsheet` una vez.
//   - con --migrate, migrate-spreadsheet.gs: Apps Script idempotente (AD-2) para una planilla en uso. Suma las hojas
//     y columnas que falten con sus formatos, casillas y validaciones, actualiza el desplegable de Config.clave,
//     agrega al final las claves de Config que falten (vacías = valor por defecto) y nunca toca filas existentes.
//     Se puede correr las veces que haga falta.
// Las columnas salen de src/adapters/sheets/parsers.ts (HOJAS) y los datos de src/adapters/local/spreadsheet.json.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const output = path.join(import.meta.dirname, "output");

// Columnas por hoja, del único lugar donde están definidas.
const parsersSource = read("src/adapters/sheets/parsers.ts");
const block = /export const SHEETS = \{([\s\S]*?)\} as const;/.exec(parsersSource)[1];
const SHEETS = Object.fromEntries(
  [...block.matchAll(/(\w+): \[([\s\S]*?)\]/g)].map(([, sheet, cols]) => [sheet, [...cols.matchAll(/"(\w+)"/g)].map((m) => m[1])]),
);
const data = JSON.parse(read("src/adapters/local/spreadsheet.json"));
const photos = Object.keys(JSON.parse(read("src/content/images.generated.json")));
const configKeys = [.../export const CONFIG_KEYS = \[([\s\S]*?)\]/.exec(read("src/features/config/types.ts"))[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);

for (const [sheet, columns] of Object.entries(SHEETS)) {
  const inJson = data[sheet]?.[0];
  if (inJson && inJson.join() !== columns.join()) throw new Error(`Las columnas de ${sheet} en spreadsheet.json no coinciden con parsers.ts`);
}

fs.mkdirSync(output, { recursive: true });
const csv = (v) => (v === null || v === undefined ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v).replace(/^true$/, "TRUE").replace(/^false$/, "FALSE"));
for (const [sheet, columns] of Object.entries(SHEETS)) {
  const rows = data[sheet] ?? [columns];
  fs.writeFileSync(path.join(output, `${sheet}.csv`), rows.map((f) => f.map(csv).join(",")).join("\n") + "\n");
}

// Formato por columna: texto (@), entero (0), casilla (checkbox).
const TEXT = new Set(["id", "seccion_id", "fecha", "hora", "telefono", "desde", "hasta", "hora_desde", "hora_hasta", "creado_en", "actualizado_en", "recordatorio_enviado", "clave", "valor", "foto", "email", "idioma", "estado", "origen", "mesa_id", "llego_en", "liberada_en", "creado_por"]);
const INTEGER = new Set(["orden", "precio", "personas", "dia_semana", "min_personas", "max_personas"]);
const CHECKBOX = new Set(["visible", "veggie", "activo", "compartida", "web", "forzada"]);
const formats = Object.fromEntries(
  Object.entries(SHEETS).map(([h, cols]) => [h, cols.map((c) => (CHECKBOX.has(c) ? "checkbox" : INTEGER.has(c) ? "integer" : TEXT.has(c) ? "text" : "free"))]),
);

const gs = `// Generado por scripts/sheet-template/generate.mjs. No editar a mano.
// Arma la planilla de El Muro: Extensiones → Apps Script, pegar este archivo y ejecutar createSpreadsheet().
const SHEETS = ${JSON.stringify(SHEETS)};
const FORMATS = ${JSON.stringify(formats)};
const DATA = ${JSON.stringify(Object.fromEntries(Object.entries(data).filter(([k]) => !k.startsWith("_"))))};
const PHOTOS = ${JSON.stringify(photos)};
const CONFIG_KEYS = ${JSON.stringify(configKeys)};
const APP_ONLY = ["Reservas", "Bloqueos"];

// Letra de columna (1 → A, 27 → AA).
function columnLetter(n) {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// Formato, casillas y validaciones de una columna (filas 2 a "filas"). Con "casillasConValor" en false las
// casillas se marcan solo con su validación, sin escribir FALSE: así una migración no cambia ningún valor.
function prepareColumn(ss, sh, name, c, n, rows, checkboxesWithValue) {
  const f = FORMATS[name][SHEETS[name].indexOf(c)];
  const r = sh.getRange(2, n, rows - 1, 1);
  if (f === "text") r.setNumberFormat("@");
  if (f === "integer") r.setNumberFormat("0").setDataValidation(SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(c === "min_personas" ? 1 : 0).setAllowInvalid(false).setHelpText("Número entero, sin $ ni puntos").build());
  if (f === "checkbox") {
    if (checkboxesWithValue) r.insertCheckboxes();
    else r.setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  }
  if (c === "dia_semana") r.setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(1, 7).setAllowInvalid(false).setHelpText("1 = lunes … 7 = domingo").build());
  if (name === "Horarios" && c === "hora") r.setDataValidation(SpreadsheetApp.newDataValidation().requireFormulaSatisfied('=REGEXMATCH(TO_TEXT(' + columnLetter(n) + '2), "^([01][0-9]|2[0-3]):[0-5][0-9]$")').setAllowInvalid(false).setHelpText("Hora HH:mm, por ejemplo 20:30").build());
  if ((name === "Carta" || name === "Mesas") && c === "foto") r.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(PHOTOS, true).setAllowInvalid(false).build());
  if (name === "Carta" && c === "seccion_id") {
    const colId = columnLetter(SHEETS.Secciones.indexOf("id") + 1);
    r.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(ss.getRange("Secciones!" + colId + "2:" + colId), true).setAllowInvalid(false).build());
  }
  if (name === "Config" && c === "clave") r.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CONFIG_KEYS, true).setAllowInvalid(false).build());
}

function protectSheet(sh, name) {
  if (APP_ONLY.indexOf(name) < 0 || sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) return;
  sh.protect().setDescription("Solo escribe la web (AD-2)").setWarningOnly(true);
}

function createSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // Nunca pisar datos reales (Reservas incluida): solo se arma sobre hojas nuevas o vacías.
  const withData = Object.keys(SHEETS).filter(function (name) {
    const sh = ss.getSheetByName(name);
    return sh && sh.getLastRow() > 1;
  });
  if (withData.length) throw new Error("Estas hojas ya tienen datos y no se tocan: " + withData.join(", ") + ". Usá una planilla nueva.");
  Object.keys(SHEETS).forEach(function (name) {
    const cols = SHEETS[name];
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clear();
    const rows = Math.max(1000, (DATA[name] || []).length + 200);
    if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows());
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold").setBackground("#E5DAC3");
    sh.setFrozenRows(1);
    cols.forEach(function (c, i) { prepareColumn(ss, sh, name, c, i + 1, rows, true); });
    const data = (DATA[name] || []).slice(1);
    if (data.length) sh.getRange(2, 1, data.length, cols.length).setValues(data.map(function (f) { return f.map(function (v) { return v === null ? "" : v; }); }));
    protectSheet(sh, name);
    sh.autoResizeColumns(1, cols.length);
  });
  const leftover = ss.getSheetByName("Hoja 1") || ss.getSheetByName("Sheet1");
  if (leftover && ss.getSheets().length > 1) ss.deleteSheet(leftover);
}
`;
fs.writeFileSync(path.join(output, "create-spreadsheet.gs"), gs);
console.log(`✓ ${Object.keys(SHEETS).length} hojas → ${path.relative(root, output)}/ (CSV + create-spreadsheet.gs)`);

if (process.argv.includes("--migrate")) {
  // Mismo archivo base (constantes y helpers) más migrateSpreadsheet(). Idempotente: la segunda corrida no cambia nada.
  const migrate = gs.replace("// Arma la planilla de El Muro: Extensiones → Apps Script, pegar este archivo y ejecutar createSpreadsheet().", "// Migra una planilla en uso: Extensiones → Apps Script, pegar este archivo y ejecutar migrateSpreadsheet().\n// Se puede correr las veces que haga falta: nunca toca filas existentes.") + `
function migrateSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const done = [];
  Object.keys(SHEETS).forEach(function (name) {
    const cols = SHEETS[name];
    let sh = ss.getSheetByName(name);
    if (!sh) {
      // Hoja nueva (por ejemplo Mesas): encabezado, formatos y los datos de lanzamiento.
      sh = ss.insertSheet(name);
      const rows = Math.max(1000, (DATA[name] || []).length + 200);
      if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows());
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold").setBackground("#E5DAC3");
      sh.setFrozenRows(1);
      cols.forEach(function (c, i) { prepareColumn(ss, sh, name, c, i + 1, rows, true); });
      const data = (DATA[name] || []).slice(1);
      if (data.length) sh.getRange(2, 1, data.length, cols.length).setValues(data.map(function (f) { return f.map(function (v) { return v === null ? "" : v; }); }));
      protectSheet(sh, name);
      done.push("hoja " + name);
      return;
    }
    // Hoja existente: solo se suman al final las columnas que faltan, con su formato.
    const lastCol = Math.max(sh.getLastColumn(), 1);
    const header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) { return String(v).trim().toLowerCase(); });
    // Una hoja con solo el encabezado (getMaxRows() = 1) no tiene filas para formatear: se le suman filas vacías.
    if (sh.getMaxRows() < 2) sh.insertRowsAfter(sh.getMaxRows(), 999);
    const rows = sh.getMaxRows();
    let next = header.filter(function (v) { return v !== ""; }).length ? lastCol + 1 : 1;
    cols.forEach(function (c) {
      if (header.indexOf(c) >= 0) return;
      if (sh.getMaxColumns() < next) sh.insertColumnsAfter(sh.getMaxColumns(), next - sh.getMaxColumns());
      sh.getRange(1, next).setValue(c).setFontWeight("bold").setBackground("#E5DAC3");
      prepareColumn(ss, sh, name, c, next, rows, false);
      done.push(name + "." + c);
      next++;
    });
    if (name === "Config") {
      const keyCol = header.indexOf("clave") + 1;
      if (keyCol > 0) {
        prepareColumn(ss, sh, name, "clave", keyCol, rows, false);
        const present = sh.getLastRow() > 1 ? sh.getRange(2, keyCol, sh.getLastRow() - 1, 1).getValues().map(function (f) { return String(f[0]).trim(); }) : [];
        CONFIG_KEYS.forEach(function (k) {
          if (present.indexOf(k) >= 0) return;
          sh.getRange(sh.getLastRow() + 1, keyCol).setValue(k);
          done.push("Config." + k);
        });
        // Claves que ya no existen (por ejemplo capacidad_salon y duracion_mesa_min): no se tocan, se avisan.
        const obsolete = present.filter(function (k) { return k !== "" && CONFIG_KEYS.indexOf(k) < 0; });
        if (obsolete.length) Logger.log("Config: borrar a mano: " + obsolete.join(", "));
      }
    }
    protectSheet(sh, name);
  });
  Logger.log(done.length ? "Migrado: " + done.join(", ") : "La planilla ya estaba al día.");
}
`;
  fs.writeFileSync(path.join(output, "migrate-spreadsheet.gs"), migrate);
  console.log(`✓ migrate-spreadsheet.gs → ${path.relative(root, output)}/`);
}
