function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports rows to a UTF-8 CSV file with date suffix (e.g. users-2026-12-18.csv).
 * @param {string} filenamePrefix
 * @param {Array<{ label: string, getValue: (row: any) => any }>} columns
 * @param {Array<any>} rows
 */
export function exportToCsv(filenamePrefix, columns, rows) {
  if (!Array.isArray(columns) || columns.length === 0) return false;
  const safeRows = Array.isArray(rows) ? rows : [];

  const headerLine = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const bodyLines = safeRows.map((row) =>
    columns.map((c) => escapeCsvCell(c.getValue(row))).join(',')
  );

  const csvContent = `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const today = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filenamePrefix}-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

