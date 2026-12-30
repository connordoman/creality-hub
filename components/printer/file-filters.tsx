"use client";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ANY,
  hasFilters,
  MODIFIED_LABELS,
  NO_FILTERS,
  NO_MATERIAL,
  PRINTED_LABELS,
  type FileFilters,
} from "@/lib/gcode/file-table";
import { X } from "lucide-react";

function FilterSelect<Value extends string>({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: Partial<Record<Value, string>>;
  value: Value;
  disabled?: boolean;
  onChange: (value: Value) => void;
}) {
  const entries = Object.entries(options) as [Value, string][];
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next as Value);
      }}
    >
      <SelectTrigger aria-label={`Filter by ${label.toLowerCase()}`}>
        <span className="text-muted-foreground">{label}:</span>
        <SelectValue>{options[value] ?? value}</SelectValue>
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {entries.map(([option, text]) => (
          <SelectItem key={option} value={option}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function FileFilterBar({
  filters,
  materials,
  hasDetails,
  onChange,
}: {
  filters: FileFilters;
  /** Every material to offer. */
  materials: string[];
  /** Whether materials and prints are known, so can be filtered by. */
  hasDetails: boolean;
  onChange: (filters: FileFilters) => void;
}) {
  return (
    <>
      <FilterSelect
        label="Material"
        options={{
          [ANY]: "Any",
          ...Object.fromEntries(materials.map((name) => [name, name])),
          [NO_MATERIAL]: "Not specified",
        }}
        value={filters.material}
        disabled={!hasDetails && filters.material === ANY}
        onChange={(material) => onChange({ ...filters, material })}
      />
      <FilterSelect
        label="Modified"
        options={MODIFIED_LABELS}
        value={filters.modified}
        onChange={(modified) => onChange({ ...filters, modified })}
      />
      <FilterSelect
        label="Last printed"
        options={PRINTED_LABELS}
        value={filters.printed}
        disabled={!hasDetails && filters.printed === ANY}
        onChange={(printed) => onChange({ ...filters, printed })}
      />
      {hasFilters(filters) ? (
        <Button variant="ghost" size="sm" onClick={() => onChange(NO_FILTERS)}>
          <X data-icon="inline-start" />
          Clear filters
        </Button>
      ) : null}
    </>
  );
}
