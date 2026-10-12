import jsPDF from "jspdf";
import { fmtMoney, summarizeYear, type DonationLike } from "@/lib/giving";

export interface StatementChurch {
  name: string;
  address: string;
  ein: string;
  email: string;
  website: string;
}

/**
 * Year-end giving statement as a PDF, built in the browser with jspdf (same
 * approach as the sermon-notes PDF). Includes the IRS "no goods or services"
 * line and the church EIN when configured.
 */
export function downloadGivingStatement(
  rows: DonationLike[],
  year: number,
  church: StatementChurch,
  donorName: string,
) {
  const s = summarizeYear(rows, year);
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const margin = 54;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = margin;

  const line = (text: string, size: number, bold = false, gap = 4) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(text, pageWidth - margin * 2);
    for (const l of lines) {
      if (y + size > pageHeight - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(l, margin, y);
      y += size * 1.3;
    }
    y += gap;
  };

  line(church.name, 20, true, 2);
  if (church.address) line(church.address, 10, false, 0);
  if (church.ein) line(`Tax ID (EIN): ${church.ein}`, 10, false, 0);
  if (church.email || church.website)
    line([church.email, church.website].filter(Boolean).join(" · "), 10, false, 10);

  line(`${year} Giving Statement`, 16, true, 2);
  line(`Prepared for ${donorName || "you"} on ${new Date().toLocaleDateString()}`, 10, false, 12);

  line(
    `Total gifts in ${year}: ${fmtMoney(s.total_cents)} (${s.count} gift${s.count === 1 ? "" : "s"})`,
    12,
    true,
    6,
  );
  for (const f of s.by_fund) line(`${f.fund}: ${fmtMoney(f.total_cents)}`, 11, false, 0);
  y += 10;

  // Table header
  const cols = [margin, margin + 110, margin + 330, pageWidth - margin];
  const header = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("Date", cols[0], y);
    doc.text("Fund", cols[1], y);
    doc.text("Type", cols[2], y);
    doc.text("Amount", cols[3], y, { align: "right" });
    y += 14;
    doc.setLineWidth(0.5);
    doc.line(margin, y - 8, pageWidth - margin, y - 8);
  };
  header();
  doc.setFont("helvetica", "normal");
  for (const d of s.donations) {
    if (y > pageHeight - margin - 40) {
      doc.addPage();
      y = margin;
      header();
      doc.setFont("helvetica", "normal");
    }
    doc.setFontSize(10);
    doc.text(new Date(d.donated_at).toLocaleDateString(), cols[0], y);
    doc.text(d.fund.slice(0, 40), cols[1], y);
    doc.text(d.is_recurring ? "Recurring" : "One-time", cols[2], y);
    doc.text(fmtMoney(d.amount_cents), cols[3], y, { align: "right" });
    y += 14;
  }
  y += 16;
  line(
    `${church.name} is a 501(c)(3) tax-exempt religious organization. No goods or services were provided in exchange for these contributions. Please retain this statement for your tax records.`,
    9,
    false,
  );
  doc.save(`${year}-giving-statement.pdf`);
}
