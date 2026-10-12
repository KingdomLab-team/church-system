import { useState, useRef, useEffect } from "react";
import { useChurchSettings } from "@/hooks/useChurchSettings";

interface Props {
  childName: string;
  roomName: string;
  securityCode: string;
  allergies?: string | null;
  serviceDate: string; // YYYY-MM-DD
  checkinTime: string; // pretty
  copies?: number; // child label copies (1 or 2)
}

export function CheckinLabelSet({ labels }: { labels: Props[] }) {
  // Renders 1+ label sets. Each set = N child labels + 1 claim ticket.
  return (
    <div className="checkin-print-root">
      {labels.flatMap((p, idx) => {
        const childLabels = Array.from({ length: p.copies ?? 1 }).map((_, i) => (
          <ChildLabel key={`c-${idx}-${i}`} {...p} />
        ));
        return [...childLabels, <ClaimTicket key={`t-${idx}`} {...p} />];
      })}
    </div>
  );
}

function ChildLabel(p: Props) {
  const church = useChurchSettings();
  return (
    <div className="checkin-label">
      <div className="cl-church">{church.name}</div>
      <div className="cl-name">{p.childName}</div>
      <div className="cl-room">{p.roomName}</div>
      <div className="cl-date">{formatDate(p.serviceDate)}</div>
      {p.allergies && p.allergies.trim() ? (
        <div className="cl-allergy">ALLERGY: {p.allergies}</div>
      ) : null}
      <div className="cl-code">{p.securityCode}</div>
      <div className="cl-time">Check-in: {p.checkinTime}</div>
    </div>
  );
}

function ClaimTicket(p: Props) {
  const church = useChurchSettings();
  return (
    <div className="checkin-label checkin-label--ticket">
      <div className="cl-ticket-header">CLAIM TICKET</div>
      <div className="cl-name">{p.childName}</div>
      <div className="cl-code">{p.securityCode}</div>
      <div className="cl-room">{p.roomName}</div>
      <div className="cl-date">Present this ticket at pickup</div>
      <div className="cl-church">{church.name}</div>
    </div>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function usePrintLabels() {
  const [labels, setLabels] = useState<Props[] | null>(null);
  const printedRef = useRef(false);

  useEffect(() => {
    if (!labels) return;
    if (printedRef.current) return;
    printedRef.current = true;
    // Wait one paint then print
    const t = setTimeout(() => {
      window.print();
      setTimeout(() => {
        setLabels(null);
        printedRef.current = false;
      }, 500);
    }, 100);
    return () => clearTimeout(t);
  }, [labels]);

  return {
    print: (l: Props[]) => setLabels(l),
    rendered: labels ? <CheckinLabelSet labels={labels} /> : null,
  };
}
