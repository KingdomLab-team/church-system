import jsPDF from "jspdf";

export function downloadNotesPdf(filename: string, title: string, meta: string, markdown: string) {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const margin = 54;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const writeWrapped = (text: string, opts: { size: number; bold?: boolean; gap?: number }) => {
    doc.setFont("helvetica", opts.bold ? "bold" : "normal");
    doc.setFontSize(opts.size);
    const lines = doc.splitTextToSize(text, maxWidth);
    for (const line of lines) {
      if (y + opts.size > pageHeight - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin, y);
      y += opts.size * 1.25;
    }
    y += opts.gap ?? 6;
  };

  writeWrapped(title, { size: 20, bold: true, gap: 4 });
  if (meta) writeWrapped(meta, { size: 10, gap: 14 });

  // Very lightweight markdown parser: headings, lists, paragraphs, bold inline.
  const lines = markdown.split("\n");
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      y += 6;
      continue;
    }
    if (line.startsWith("# ")) writeWrapped(line.slice(2), { size: 18, bold: true, gap: 8 });
    else if (line.startsWith("## ")) writeWrapped(line.slice(3), { size: 14, bold: true, gap: 6 });
    else if (line.startsWith("### ")) writeWrapped(line.slice(4), { size: 12, bold: true, gap: 4 });
    else if (/^[-*] /.test(line)) writeWrapped("•  " + line.slice(2), { size: 11 });
    else if (/^\d+\.\s/.test(line)) writeWrapped(line, { size: 11 });
    else writeWrapped(line.replace(/\*\*(.*?)\*\*/g, "$1"), { size: 11 });
  }

  doc.save(filename);
}
