"use client";

import { GripVertical } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useFieldError } from "@/components/admin/form-error-context";
import { controlClass } from "@/components/admin/ui";

type Option = { id: string; name: string; email?: string; detail?: string };

export function SearchSelect({
  label,
  name,
  options,
  placeholder,
  anotherPlaceholder,
  emptyMatch,
  emptyOptions,
  initialIds = [],
  max = 12,
  single = false,
  sortable = false,
  onChange,
}: {
  label: string;
  name: string;
  options: Option[];
  placeholder: string;
  anotherPlaceholder: string;
  emptyMatch: string;
  emptyOptions: string;
  initialIds?: string[];
  max?: number;
  single?: boolean;
  sortable?: boolean;
  onChange?: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds);
  const [activeIndex, setActiveIndex] = useState(0);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const dragFromRef = useRef<number | null>(null);
  const listId = useId();
  const notify = useRef(onChange);
  const mounted = useRef(false);
  const error = useFieldError(name);
  const errorId = useId();
  notify.current = onChange;

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    notify.current?.(selectedIds);
  }, [selectedIds]);

  useEffect(() => {
    function closeOnOutsideClick(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, []);

  const byId = useMemo(() => new Map(options.map((option) => [option.id, option])), [options]);
  const selected = selectedIds.map((id) => byId.get(id)).filter((option): option is Option => Boolean(option));
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return options.filter((person) => {
      if (selectedIds.includes(person.id)) return false;
      if (!needle) return true;
      const extra = `${person.email || ""} ${person.detail || ""}`.toLowerCase();
      return person.name.toLowerCase().includes(needle) || extra.includes(needle);
    });
  }, [options, query, selectedIds]);

  function addOption(id: string) {
    setSelectedIds((current) => {
      if (single) return [id];
      return current.includes(id) || current.length >= max ? current : [...current, id];
    });
    setQuery("");
    setActiveIndex(0);
    setOpen(!single);
  }

  function removeOption(id: string) {
    setSelectedIds((current) => current.filter((item) => item !== id));
  }

  function moveSelected(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || from >= selectedIds.length || to >= selectedIds.length) return;
    setSelectedIds((current) => {
      const copy = [...current];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return copy;
    });
  }

  function clearDrag() {
    dragFromRef.current = null;
    setDraggingIndex(null);
    setOverIndex(null);
  }

  return (
    <div ref={rootRef} className={sortable && !single ? "relative md:col-span-3" : "relative"}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {sortable && !single ? (
        <p className="mb-2 text-xs text-slate-500">Drag the grip to set travel order, or use Up / Down. The first stop is visited first.</p>
      ) : null}
      <input
        className={controlClass}
        role="combobox"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        placeholder={selected.length ? anotherPlaceholder : placeholder}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => Math.min(index + 1, Math.max(matches.length - 1, 0)));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((index) => Math.max(index - 1, 0));
          } else if (event.key === "Escape") {
            setOpen(false);
          } else if (event.key === "Enter" && open) {
            event.preventDefault();
            const match = matches[activeIndex];
            if (match) addOption(match.id);
          }
        }}
      />
      {selected.length && sortable && !single ? (
        <ol className="mt-2 space-y-1.5">
          {selected.map((person, index) => (
            <li
              key={person.id}
              onDragOver={(event) => {
                if (dragFromRef.current == null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (overIndex !== index) setOverIndex(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                const raw = event.dataTransfer.getData("text/plain");
                const from = dragFromRef.current ?? (raw === "" ? null : Number(raw));
                if (from != null && !Number.isNaN(from)) moveSelected(from, index);
                clearDrag();
              }}
              className={`flex items-start gap-2 rounded-lg border bg-white px-2.5 py-2 ${
                overIndex === index && draggingIndex != null && draggingIndex !== index
                  ? "border-brand-400 bg-brand-50"
                  : "border-slate-200"
              } ${draggingIndex === index ? "opacity-60" : ""}`}
            >
              <button
                type="button"
                draggable
                aria-label={`Drag to reorder ${person.name}`}
                className="mt-0.5 cursor-grab touch-none rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
                onDragStart={(event) => {
                  setOpen(false);
                  dragFromRef.current = index;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", String(index));
                  const row = event.currentTarget.closest("li");
                  if (row) event.dataTransfer.setDragImage(row, 16, 16);
                  // Defer highlight so React re-render does not cancel the native drag.
                  window.requestAnimationFrame(() => {
                    setDraggingIndex(index);
                    setOverIndex(index);
                  });
                }}
                onDragEnd={clearDrag}
              >
                <GripVertical className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">
                  {index + 1}. {person.name}
                </p>
                {person.detail || person.email ? (
                  <p className="text-xs text-slate-500">{person.detail || person.email}</p>
                ) : null}
              </div>
              <span className="flex shrink-0 gap-3">
                <button
                  className="text-sm text-slate-600 hover:underline disabled:text-slate-300"
                  disabled={index === 0}
                  type="button"
                  onClick={() => moveSelected(index, index - 1)}
                >
                  Up
                </button>
                <button
                  className="text-sm text-slate-600 hover:underline disabled:text-slate-300"
                  disabled={index === selected.length - 1}
                  type="button"
                  onClick={() => moveSelected(index, index + 1)}
                >
                  Down
                </button>
                <button
                  type="button"
                  className="text-sm font-medium text-red-700 hover:underline"
                  onClick={() => removeOption(person.id)}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {selected.length && !(sortable && !single) ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {selected.map((person) => (
            <button
              key={person.id}
              type="button"
              className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-900 transition hover:bg-brand-100"
              onClick={() => removeOption(person.id)}
            >
              {person.name} ×
            </button>
          ))}
        </div>
      ) : null}
      {error ? <span className="mt-1 block text-sm leading-5 text-red-700" id={errorId}>{error}</span> : null}
      {selectedIds.map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}
      {open ? (
        <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {matches.length ? (
            matches.map((person, index) => (
              <li key={person.id} role="option" aria-selected={index === activeIndex}>
                <button
                  type="button"
                  className={`w-full px-3 py-2 text-left text-sm transition-colors ${index === activeIndex ? "bg-brand-50" : "hover:bg-slate-50"}`}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    addOption(person.id);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <span className="block font-medium text-slate-800">{person.name}</span>
                  {person.email || person.detail ? <span className="block text-xs text-slate-500">{person.email || person.detail}</span> : null}
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-sm text-slate-500">
              {options.length === 0 ? emptyOptions : query.trim() ? emptyMatch : `All ${label.toLowerCase()} are already selected.`}
            </li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
