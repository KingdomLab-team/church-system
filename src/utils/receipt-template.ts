// Shared HTML receipt template — used by both the email send and
// the portal "View receipt" dialog so they stay identical.

export interface ReceiptDonation {
  id: string;
  donor_name: string;
  donor_email: string | null;
  amount_cents: number;
  fund: string;
  is_recurring: boolean;
  payment_method: string | null;
  donated_at: string;
}

export interface ReceiptChurch {
  name: string;
  address?: string;
  ein?: string;
  email?: string;
  website?: string;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtMoney(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export function renderReceiptHtml(donation: ReceiptDonation, church: ReceiptChurch): string {
  const dateStr = new Date(donation.donated_at).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const giftId = donation.id.slice(0, 8).toUpperCase();
  const churchName = escapeHtml(church.name);
  const address = church.address ? escapeHtml(church.address) : "";
  const ein = church.ein ? escapeHtml(church.ein) : "";
  const contactLine = [
    church.email
      ? `<a href="mailto:${escapeHtml(church.email)}" style="color:#1e3a5f">${escapeHtml(church.email)}</a>`
      : "",
    church.website
      ? `<a href="${escapeHtml(church.website)}" style="color:#1e3a5f">${escapeHtml(church.website)}</a>`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f6f5f2;font-family:Georgia,serif;color:#222">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f2;padding:24px 0">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;max-width:600px;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.06)">
        <tr><td style="background:#1e3a5f;padding:28px 32px;color:#ffffff">
          <div style="font-size:14px;letter-spacing:2px;text-transform:uppercase;opacity:0.85">Donation Receipt</div>
          <div style="font-size:24px;font-family:Georgia,serif;margin-top:6px">${churchName}</div>
        </td></tr>
        <tr><td style="padding:32px">
          <p style="margin:0 0 16px;font-size:16px">Dear ${escapeHtml(donation.donor_name)},</p>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.6">
            Thank you for your generous ${donation.is_recurring ? "recurring " : ""}gift to ${churchName}.
            Your support fuels our ministry, missions, and care for our community. This letter serves as your official receipt for tax purposes.
          </p>

          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:20px 0;font-family:Arial,sans-serif;font-size:14px">
            <tr><td style="padding:10px 0;border-bottom:1px solid #eee;color:#666">Receipt #</td>
                <td style="padding:10px 0;border-bottom:1px solid #eee;text-align:right">${escapeHtml(giftId)}</td></tr>
            <tr><td style="padding:10px 0;border-bottom:1px solid #eee;color:#666">Date</td>
                <td style="padding:10px 0;border-bottom:1px solid #eee;text-align:right">${escapeHtml(dateStr)}</td></tr>
            <tr><td style="padding:10px 0;border-bottom:1px solid #eee;color:#666">Fund</td>
                <td style="padding:10px 0;border-bottom:1px solid #eee;text-align:right">${escapeHtml(donation.fund)}</td></tr>
            <tr><td style="padding:10px 0;border-bottom:1px solid #eee;color:#666">Type</td>
                <td style="padding:10px 0;border-bottom:1px solid #eee;text-align:right">${donation.is_recurring ? "Recurring" : "One-time"}</td></tr>
            ${
              donation.payment_method
                ? `<tr><td style="padding:10px 0;border-bottom:1px solid #eee;color:#666">Method</td>
                <td style="padding:10px 0;border-bottom:1px solid #eee;text-align:right;text-transform:capitalize">${escapeHtml(donation.payment_method)}</td></tr>`
                : ""
            }
            <tr><td style="padding:14px 0;color:#1e3a5f;font-weight:bold;font-size:16px">Amount</td>
                <td style="padding:14px 0;text-align:right;font-weight:bold;font-size:18px;color:#1e3a5f">${fmtMoney(donation.amount_cents)}</td></tr>
          </table>

          <p style="margin:20px 0 0;font-size:13px;color:#555;line-height:1.6;font-family:Arial,sans-serif">
            ${churchName} is a 501(c)(3) tax-exempt religious organization. No goods or services were provided in exchange for this contribution. Please retain this receipt for your tax records.
            ${ein ? `<br/>Tax ID (EIN): ${ein}` : ""}
          </p>
        </td></tr>
        <tr><td style="background:#faf8f3;padding:20px 32px;text-align:center;font-family:Arial,sans-serif;font-size:12px;color:#777">
          ${address ? `<div>${address}</div>` : ""}
          ${contactLine ? `<div style="margin-top:6px">${contactLine}</div>` : ""}
          <div style="margin-top:10px;color:#aaa">Receipt issued ${escapeHtml(dateStr)}</div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export function receiptSubject(donation: ReceiptDonation, church: ReceiptChurch): string {
  return `Your gift receipt — ${church.name} (${fmtMoney(donation.amount_cents)})`;
}
