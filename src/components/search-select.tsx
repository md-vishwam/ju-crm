"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface PickOption {
  value: string;
  label: string;
  /** Options are listed under their group's heading. */
  group?: string;
}

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * One list picker for the whole app: a button that opens a searchable list, grouped by heading.
 * It posts its value through a named input, so it works in plain forms and server actions.
 */
export function SearchSelect({
  name,
  options,
  defaultValue,
  placeholder = "Choose…",
  emptyLabel,
  free = false,
  required = false,
  className = "",
  label,
}: {
  name: string;
  options: PickOption[];
  defaultValue?: string;
  placeholder?: string;
  /** Adds a first choice with an empty value, such as "Anywhere". */
  emptyLabel?: string;
  /** Allows a typed value that is not on the list (the text itself is the value). */
  free?: boolean;
  required?: boolean;
  className?: string;
  /** Accessible name, when the picker has no visible label around it. */
  label?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const all = useMemo(() => (emptyLabel ? [{ value: "", label: emptyLabel }, ...options] : options), [options, emptyLabel]);
  const chosen = all.find((o) => o.value === value);
  const shown = chosen?.label ?? (value || emptyLabel || placeholder);

  const q = fold(query.trim());
  const matches = q ? all.filter((o) => fold(`${o.label} ${o.group ?? ""}`).includes(q)) : all;
  const typed = free && query.trim() && !all.some((o) => fold(o.label) === q) ? [{ value: query.trim(), label: `Use “${query.trim()}”` }] : [];
  const items: PickOption[] = [...typed, ...matches];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    search.current?.focus();
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
    };
  }, [open]);

  // Keep the highlighted choice in view (on opening, that is the current one).
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const pick = (o: PickOption) => {
    setValue(o.value);
    setOpen(false);
    setQuery("");
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[active]) pick(items[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  let lastGroup: string | undefined;
  return (
    <div ref={box} className={`relative ${className}`}>
      {/* A real input, so the form posts it and `required` works. */}
      <input
        tabIndex={-1}
        aria-hidden
        name={name}
        value={value}
        required={required}
        onChange={() => {}}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => {
          setOpen((o) => !o);
          setActive(Math.max(0, all.findIndex((o) => o.value === value)));
        }}
        className={`field flex w-full items-center justify-between gap-2 text-left ${chosen || value ? "" : "text-muted"}`}
      >
        <span className="truncate">{shown}</span>
        <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-muted">
          <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-[min(22rem,88vw)] rounded-xl border border-line bg-card shadow-lg">
          <input
            ref={search}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
            placeholder={free ? "Search or type a place" : "Search"}
            aria-controls={listId}
            className="w-full rounded-t-xl border-b border-line bg-transparent px-3 py-2 text-sm outline-none"
          />
          <ul ref={listRef} id={listId} role="listbox" className="max-h-72 overflow-y-auto py-1 text-sm">
            {items.map((o, i) => {
              const heading = !q && o.group && o.group !== lastGroup ? o.group : null;
              lastGroup = o.group;
              return (
                <li key={`${o.value}:${i}`} role="presentation">
                  {heading && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{heading}</p>}
                  <button
                    type="button"
                    role="option"
                    data-i={i}
                    aria-selected={o.value === value}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left ${i === active ? "bg-navy/10" : ""} ${o.value === value ? "font-semibold text-navy" : "text-ink"}`}
                  >
                    <span>{o.label}</span>
                    {q && o.group && <span className="text-xs text-muted">{o.group}</span>}
                  </button>
                </li>
              );
            })}
            {items.length === 0 && <li className="px-3 py-2 text-muted">Nothing matches.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
