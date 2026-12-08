// Sheets client with googleapis mocked: deleting a row sends a single deleteDimension on that row (AD-21).
import { describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), batchUpdate: vi.fn() }));
vi.mock("googleapis", () => ({
  google: {
    auth: { JWT: class {} },
    sheets: () => ({ spreadsheets: { get: api.get, batchUpdate: api.batchUpdate, values: {} } }),
  },
}));
vi.mock("@/lib/env", () => ({ env: () => ({ GOOGLE_SHEET_ID: "sheet-1", GOOGLE_SERVICE_ACCOUNT_EMAIL: "a@b.c", GOOGLE_PRIVATE_KEY: "k" }) }));

const { deleteRow } = await import("./client");

describe("deleteRow", () => {
  it("deletes row 3 of Carta: deleteDimension ROWS 2–3 on its sheetId", async () => {
    api.get.mockResolvedValue({ data: { sheets: [{ properties: { title: "Secciones", sheetId: 11 } }, { properties: { title: "Carta", sheetId: 22 } }] } });
    api.batchUpdate.mockResolvedValue({});
    await deleteRow("Carta", 3);
    expect(api.batchUpdate).toHaveBeenCalledTimes(1);
    const [params] = api.batchUpdate.mock.calls[0];
    expect(params).toEqual({
      spreadsheetId: "sheet-1",
      requestBody: { requests: [{ deleteDimension: { range: { sheetId: 22, dimension: "ROWS", startIndex: 2, endIndex: 3 } } }] },
    });
  });
});
