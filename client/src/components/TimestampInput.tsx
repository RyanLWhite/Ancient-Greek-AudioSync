import { useState, useEffect, useRef } from "react";
import { formatTime } from "@/lib/mockData";

interface TimestampInputProps {
  valueMs: number | null;
  onChange: (ms: number | null) => void;
  placeholder?: string;
  className?: string;
  "data-testid"?: string;
}

export function TimestampInput({
  valueMs,
  onChange,
  placeholder = "--:--",
  className = "",
  "data-testid": testId,
}: TimestampInputProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const startEditing = () => {
    setInputValue(valueMs !== null ? formatTimeForEdit(valueMs) : "");
    setIsEditing(true);
  };

  const formatTimeForEdit = (ms: number): string => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const milliseconds = Math.floor((ms % 1000) / 10);
    return `${minutes}:${seconds.toString().padStart(2, "0")}.${milliseconds.toString().padStart(2, "0")}`;
  };

  const parseTimeInput = (input: string): number | null => {
    const trimmed = input.trim();
    if (!trimmed) return null;

    const patterns = [
      /^(\d+):(\d{1,2})\.(\d{1,2})$/,
      /^(\d+):(\d{1,2})$/,
      /^(\d+)\.(\d{1,2})$/,
      /^(\d+)$/,
    ];

    for (const pattern of patterns) {
      const match = trimmed.match(pattern);
      if (match) {
        if (pattern === patterns[0]) {
          const [, min, sec, cs] = match;
          return parseInt(min) * 60000 + parseInt(sec) * 1000 + parseInt(cs.padEnd(2, "0")) * 10;
        } else if (pattern === patterns[1]) {
          const [, min, sec] = match;
          return parseInt(min) * 60000 + parseInt(sec) * 1000;
        } else if (pattern === patterns[2]) {
          const [, sec, cs] = match;
          return parseInt(sec) * 1000 + parseInt(cs.padEnd(2, "0")) * 10;
        } else {
          return parseInt(match[1]) * 1000;
        }
      }
    }
    return null;
  };

  const handleBlur = () => {
    const parsed = parseTimeInput(inputValue);
    onChange(parsed);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleBlur();
    } else if (e.key === "Escape") {
      setIsEditing(false);
    }
  };

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        data-testid={testId}
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        placeholder="0:00.00"
        className={`timestamp-badge w-16 px-1.5 py-0.5 bg-background border border-input rounded text-center focus:outline-none focus:ring-2 focus:ring-ring ${className}`}
      />
    );
  }

  return (
    <button
      data-testid={testId}
      onClick={startEditing}
      className={`timestamp-badge px-1.5 py-0.5 rounded cursor-pointer hover:bg-primary/20 transition-colors ${
        valueMs !== null
          ? "bg-primary/10 text-primary"
          : "bg-muted text-muted-foreground"
      } ${className}`}
    >
      {valueMs !== null ? formatTime(valueMs) : placeholder}
    </button>
  );
}
