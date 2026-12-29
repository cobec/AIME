import type {} from "@arcgis/core/arcgisGlobal.js";
import type {} from "@arcgis/map-components";
import type {} from "@esri/calcite-components";

interface Worksheet {
    [cell: string]: unknown;
}

interface Workbook {
    SheetNames: string[];
    Sheets: Record<string, Worksheet>;
}

declare global {
    const XLSX: {
        utils: {
            json_to_sheet(rows: readonly Record<string, unknown>[]): Worksheet;
            book_new(): Workbook;
            book_append_sheet(workbook: Workbook, worksheet: Worksheet, name: string): void;
        };
        writeFile(workbook: Workbook, filename: string): void;
    };
}
