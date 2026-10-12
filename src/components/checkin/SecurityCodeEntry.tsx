import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Delete } from "lucide-react";

interface Props {
  onSubmit: (code: string) => void;
}

const KEYS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "J",
  "K",
  "L",
  "M",
  "N",
  "P",
  "Q",
  "R",
  "S",
  "T",
  "U",
  "V",
  "W",
  "X",
  "Y",
  "Z",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
];

export function SecurityCodeEntry({ onSubmit }: Props) {
  const [code, setCode] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function add(c: string) {
    setCode((s) => (s + c).slice(0, 4).toUpperCase());
  }
  function del() {
    setCode((s) => s.slice(0, -1));
  }

  return (
    <div className="mx-auto max-w-md">
      <input
        ref={inputRef}
        value={code}
        onChange={(e) =>
          setCode(
            e.target.value
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, "")
              .slice(0, 4),
          )
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" && code.length === 4) onSubmit(code);
        }}
        placeholder="Enter 4-character code"
        className="h-20 w-full rounded-lg border-2 border-input bg-background px-4 text-center font-mono text-4xl font-bold tracking-[0.4em] text-foreground"
        maxLength={4}
      />
      <div className="mt-4 grid grid-cols-8 gap-2">
        {KEYS.map((k) => (
          <button
            key={k}
            onClick={() => add(k)}
            className="h-12 rounded-md border border-border bg-card font-mono text-lg font-medium hover:bg-accent active:bg-accent"
          >
            {k}
          </button>
        ))}
        <button
          onClick={del}
          className="col-span-4 flex h-12 items-center justify-center gap-2 rounded-md border border-border bg-muted text-sm font-medium hover:bg-accent"
        >
          <Delete className="h-4 w-4" /> Delete
        </button>
        <Button
          onClick={() => onSubmit(code)}
          disabled={code.length !== 4}
          className="col-span-4 h-12 text-base"
        >
          Look Up
        </Button>
      </div>
    </div>
  );
}
