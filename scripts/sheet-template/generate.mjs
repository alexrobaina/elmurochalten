// Plantilla de la planilla de El Muro (ver docs/planilla.md).
// Uso: npm run planilla            (planilla nueva)
//      npm run planilla -- --migrar (planilla que ya tiene datos)
// Escribe en scripts/sheet-template/output/:
//   - un CSV por hoja (Secciones, Carta, Horarios, Mesas y Config con los datos de lanzamiento; Reservas y
//     Bloqueos vacías);
//   - create-spreadsheet.gs: Apps Script que arma todas las hojas con encabezados, formatos, casillas,
//     validaciones, protecciones y los datos de ejemplo. Se pega en Extensiones → Apps Script de una
//     planilla nueva y se corre `crearPlanilla` una vez.
//   - con --migrar, migrate-spreadsheet.gs: Apps Script idempotente (AD-2) para una planilla en uso. Suma las hojas
//     y columnas que falten con sus formatos, casillas y validaciones, actualiza el desplegable de Config.clave,
//     agrega al final las claves de Config que falten (vacías = valor por defecto) y nunca toca filas existentes.
//     Se puede correr las veces que haga falta.
// Las columnas salen de src/adapters/sheets/parsers.ts (HOJAS) y los datos de src/adapters/local/spreadsheet.json.
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(import.meta.dirname, "../..");
const leer = (p) => fs.readFileSync(path.join(raiz, p), "utf8");
const salida = path.join(import.meta.dirname, "output");

// Columnas por hoja, del único lugar donde están definidas.
const fuenteParsers = leer("src/adapters/sheets/parsers.ts");
const bloque = /export const HOJAS = \{([\s\S]*?)\} as const;/.exec(fuenteParsers)[1];
const HOJAS = Object.fromEntries(
  [...bloque.matchAll(/(\w+): \[([\s\S]*?)\]/g)].map(([, hoja, cols]) => [hoja, [...cols.matchAll(/"(\w+)"/g)].map((m) => m[1])]),
);
const datos = JSON.parse(leer("src/adapters/local/spreadsheet.json"));
const fotos = Object.keys(JSON.parse(leer("src/content/images.generated.json")));
const clavesConfig = [.../export const CLAVES_CONFIG = \[([\s\S]*?)\]/.exec(leer("src/features/config/types.ts"))[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);

for (const [hoja, columnas] of Object.entries(HOJAS)) {
  const enJson = datos[hoja]?.[0];
  if (enJson && enJson.join() !== columnas.join()) throw new Error(`Las columnas de ${hoja} en spreadsheet.json no coinciden con parsers.ts`);
}

fs.mkdirSync(salida, { recursive: true });
const csv = (v) => (v === null || v === undefined ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v).replace(/^true$/, "TRUE").replace(/^false$/, "FALSE"));
for (const [hoja, columnas] of Object.entries(HOJAS)) {
  const filas = datos[hoja] ?? [columnas];
  fs.writeFileSync(path.join(salida, `${hoja}.csv`), filas.map((f) => f.map(csv).join(",")).join("\n") + "\n");
}

// Formato por columna: texto (@), entero (0), casilla (checkbox).
const TEXTO = new Set(["id", "seccion_id", "fecha", "hora", "telefono", "desde", "hasta", "hora_desde", "hora_hasta", "creado_en", "actualizado_en", "recordatorio_enviado", "clave", "valor", "foto", "email", "idioma", "estado", "origen", "mesa_id", "llego_en", "liberada_en", "creado_por"]);
const ENTERO = new Set(["orden", "precio", "personas", "dia_semana", "min_personas", "max_personas"]);
const CASILLA = new Set(["visible", "veggie", "activo", "compartida", "web", "forzada"]);
const formatos = Object.fromEntries(
  Object.entries(HOJAS).map(([h, cols]) => [h, cols.map((c) => (CASILLA.has(c) ? "casilla" : ENTERO.has(c) ? "entero" : TEXTO.has(c) ? "texto" : "libre"))]),
);

const gs = `// Generado por scripts/sheet-template/generate.mjs. No editar a mano.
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

// Formato, casillas y validaciones de una columna (filas 2 a "filas"). Con "casillasConValor" en false las
// casillas se marcan solo con su validación, sin escribir FALSE: así una migración no cambia ningún valor.
function prepararColumna(ss, sh, nombre, c, n, filas, casillasConValor) {
  const f = FORMATOS[nombre][HOJAS[nombre].indexOf(c)];
  const r = sh.getRange(2, n, filas - 1, 1);
  if (f === "texto") r.setNumberFormat("@");
  if (f === "entero") r.setNumberFormat("0").setDataValidation(SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(c === "min_personas" ? 1 : 0).setAllowInvalid(false).setHelpText("Número entero, sin $ ni puntos").build());
  if (f === "casilla") {
    if (casillasConValor) r.insertCheckboxes();
    else r.setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  }
  if (c === "dia_semana") r.setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(1, 7).setAllowInvalid(false).setHelpText("1 = lunes … 7 = domingo").build());
  if (nombre === "Horarios" && c === "hora") r.setDataValidation(SpreadsheetApp.newDataValidation().requireFormulaSatisfied('=REGEXMATCH(TO_TEXT(' + letra(n) + '2), "^([01][0-9]|2[0-3]):[0-5][0-9]$")').setAllowInvalid(false).setHelpText("Hora HH:mm, por ejemplo 20:30").build());
  if ((nombre === "Carta" || nombre === "Mesas") && c === "foto") r.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(FOTOS, true).setAllowInvalid(false).build());
  if (nombre === "Carta" && c === "seccion_id") {
    const colId = letra(HOJAS.Secciones.indexOf("id") + 1);
    r.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(ss.getRange("Secciones!" + colId + "2:" + colId), true).setAllowInvalid(false).build());
  }
  if (nombre === "Config" && c === "clave") r.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CLAVES_CONFIG, true).setAllowInvalid(false).build());
}

function proteger(sh, nombre) {
  if (SOLO_APP.indexOf(nombre) < 0 || sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) return;
  sh.protect().setDescription("Solo escribe la web (AD-2)").setWarningOnly(true);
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
    cols.forEach(function (c, i) { prepararColumna(ss, sh, nombre, c, i + 1, filas, true); });
    const datos = (DATOS[nombre] || []).slice(1);
    if (datos.length) sh.getRange(2, 1, datos.length, cols.length).setValues(datos.map(function (f) { return f.map(function (v) { return v === null ? "" : v; }); }));
    proteger(sh, nombre);
    sh.autoResizeColumns(1, cols.length);
  });
  const sobrante = ss.getSheetByName("Hoja 1") || ss.getSheetByName("Sheet1");
  if (sobrante && ss.getSheets().length > 1) ss.deleteSheet(sobrante);
}
`;
fs.writeFileSync(path.join(salida, "create-spreadsheet.gs"), gs);
console.log(`✓ ${Object.keys(HOJAS).length} hojas → ${path.relative(raiz, salida)}/ (CSV + create-spreadsheet.gs)`);

if (process.argv.includes("--migrar")) {
  // Mismo archivo base (constantes y helpers) más migrarPlanilla(). Idempotente: la segunda corrida no cambia nada.
  const migrar = gs.replace("// Arma la planilla de El Muro: Extensiones → Apps Script, pegar este archivo y ejecutar crearPlanilla().", "// Migra una planilla en uso: Extensiones → Apps Script, pegar este archivo y ejecutar migrarPlanilla().\n// Se puede correr las veces que haga falta: nunca toca filas existentes.") + `
function migrarPlanilla() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hecho = [];
  Object.keys(HOJAS).forEach(function (nombre) {
    const cols = HOJAS[nombre];
    let sh = ss.getSheetByName(nombre);
    if (!sh) {
      // Hoja nueva (por ejemplo Mesas): encabezado, formatos y los datos de lanzamiento.
      sh = ss.insertSheet(nombre);
      const filas = Math.max(1000, (DATOS[nombre] || []).length + 200);
      if (sh.getMaxRows() < filas) sh.insertRowsAfter(sh.getMaxRows(), filas - sh.getMaxRows());
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold").setBackground("#E5DAC3");
      sh.setFrozenRows(1);
      cols.forEach(function (c, i) { prepararColumna(ss, sh, nombre, c, i + 1, filas, true); });
      const datos = (DATOS[nombre] || []).slice(1);
      if (datos.length) sh.getRange(2, 1, datos.length, cols.length).setValues(datos.map(function (f) { return f.map(function (v) { return v === null ? "" : v; }); }));
      proteger(sh, nombre);
      hecho.push("hoja " + nombre);
      return;
    }
    // Hoja existente: solo se suman al final las columnas que faltan, con su formato.
    const ultima = Math.max(sh.getLastColumn(), 1);
    const encabezado = sh.getRange(1, 1, 1, ultima).getValues()[0].map(function (v) { return String(v).trim().toLowerCase(); });
    // Una hoja con solo el encabezado (getMaxRows() = 1) no tiene filas para formatear: se le suman filas vacías.
    if (sh.getMaxRows() < 2) sh.insertRowsAfter(sh.getMaxRows(), 999);
    const filas = sh.getMaxRows();
    let siguiente = encabezado.filter(function (v) { return v !== ""; }).length ? ultima + 1 : 1;
    cols.forEach(function (c) {
      if (encabezado.indexOf(c) >= 0) return;
      if (sh.getMaxColumns() < siguiente) sh.insertColumnsAfter(sh.getMaxColumns(), siguiente - sh.getMaxColumns());
      sh.getRange(1, siguiente).setValue(c).setFontWeight("bold").setBackground("#E5DAC3");
      prepararColumna(ss, sh, nombre, c, siguiente, filas, false);
      hecho.push(nombre + "." + c);
      siguiente++;
    });
    if (nombre === "Config") {
      const colClave = encabezado.indexOf("clave") + 1;
      if (colClave > 0) {
        prepararColumna(ss, sh, nombre, "clave", colClave, filas, false);
        const presentes = sh.getLastRow() > 1 ? sh.getRange(2, colClave, sh.getLastRow() - 1, 1).getValues().map(function (f) { return String(f[0]).trim(); }) : [];
        CLAVES_CONFIG.forEach(function (k) {
          if (presentes.indexOf(k) >= 0) return;
          sh.getRange(sh.getLastRow() + 1, colClave).setValue(k);
          hecho.push("Config." + k);
        });
        // Claves que ya no existen (por ejemplo capacidad_salon y duracion_mesa_min): no se tocan, se avisan.
        const obsoletas = presentes.filter(function (k) { return k !== "" && CLAVES_CONFIG.indexOf(k) < 0; });
        if (obsoletas.length) Logger.log("Config: borrar a mano: " + obsoletas.join(", "));
      }
    }
    proteger(sh, nombre);
  });
  Logger.log(hecho.length ? "Migrado: " + hecho.join(", ") : "La planilla ya estaba al día.");
}
`;
  fs.writeFileSync(path.join(salida, "migrate-spreadsheet.gs"), migrar);
  console.log(`✓ migrate-spreadsheet.gs → ${path.relative(raiz, salida)}/`);
}
