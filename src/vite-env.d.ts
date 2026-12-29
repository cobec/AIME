/// <reference types="vite/client" />
/// <reference types="@arcgis/map-components/types/react" />
/// <reference types="@esri/calcite-components/types/react" />

interface XlsxWorksheet {
  [cell: string]: unknown
}

interface XlsxWorkbook {
  SheetNames: string[]
  Sheets: Record<string, XlsxWorksheet>
}

/** SheetJS, loaded as a global from the CDN script in index.html. */
declare const XLSX: {
  utils: {
    json_to_sheet(rows: readonly Record<string, unknown>[]): XlsxWorksheet
    book_new(): XlsxWorkbook
    book_append_sheet(workbook: XlsxWorkbook, worksheet: XlsxWorksheet, name: string): void
  }
  writeFile(workbook: XlsxWorkbook, filename: string): void
}
