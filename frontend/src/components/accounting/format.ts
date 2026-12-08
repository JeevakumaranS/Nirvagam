import * as XLSX from 'xlsx';

export function formatINR(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function getJournalTotals(lines: Array<{ debit?: number | string; credit?: number | string }>) {
  const totalDebit = Math.round(lines.reduce((sum, line) => sum + Number(line.debit || 0), 0) * 100) / 100;
  const totalCredit = Math.round(lines.reduce((sum, line) => sum + Number(line.credit || 0), 0) * 100) / 100;
  return { totalDebit, totalCredit, isBalanced: totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.01 };
}

export function exportToExcel(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  worksheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: headers.length - 1 } }) };
  worksheet['!freeze'] = { xSplit: 0, ySplit: 1 };
  worksheet['!cols'] = headers.map((header, columnIndex) => ({
    wch: Math.min(42, Math.max(header.length + 2, ...rows.map((row) => String(row[columnIndex] ?? '').length + 2))),
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`, { compression: true });
}

// Kept for the separate Sales/Income module, which is outside the Double-Entry Ledger exports.
export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (value: string | number) => {
    const text = String(value ?? '');
    return text.includes(',') || text.includes('"') || text.includes('\n')
      ? `"${text.replace(/"/g, '""')}"`
      : text;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
