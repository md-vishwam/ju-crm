"use client";

import { useState } from "react";

/** A file picker that refuses files over the limit before anything is uploaded. */
export function FileField({ name, accept, maxBytes, className = "" }: { name: string; accept: string; maxBytes: number; className?: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <span className={`flex flex-col gap-1 ${className}`}>
      <input
        className="field file:mr-3 file:rounded-md file:border-0 file:bg-navy/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-navy"
        type="file"
        name={name}
        accept={accept}
        required
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && f.size > maxBytes) {
            setProblem(`${f.name} is ${(f.size / 1024 / 1024).toFixed(1)} MB. The limit is ${Math.round(maxBytes / 1024 / 1024)} MB: send a smaller scan or photo.`);
            e.target.value = "";
          } else setProblem(null);
        }}
      />
      {problem && (
        <span role="alert" className="text-xs text-red-800">
          {problem}
        </span>
      )}
    </span>
  );
}
