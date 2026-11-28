import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // AD-1: solo el adaptador de Sheets habla con Google. La interfaz recibe los adaptadores desde src/lib/container.ts.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/adapters/sheets/**"],
    rules: {
      "no-restricted-imports": ["error", { paths: [{ name: "googleapis", message: "Solo src/adapters/sheets importa googleapis (AD-1)." }] }],
    },
  },
  {
    files: ["src/app/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}", "src/features/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts", "**/*.test-utils.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [{ name: "googleapis", message: "Solo src/adapters/sheets importa googleapis (AD-1)." }],
          patterns: [{ group: ["@/adapters/*", "**/adapters/*"], message: "La interfaz y el dominio no importan adaptadores: usá src/lib/container.ts." }],
        },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/**", "scripts/plantilla-planilla/salida/**"]),
]);
