"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePrinterSettings } from "@/context/printer-settings";
import type { MaterialUsage } from "@/lib/creality/history";
import {
  EMPTY_FILAMENT_PRICES,
  estimateFilamentCost,
  formatCost,
} from "@/lib/filament-cost";
import type { FilamentPrices } from "@/lib/settings/types";
import { parseFilamentPrice } from "@/lib/settings/validation";
import { CoinsIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { formatFilamentWeight } from "./print-history-summary";

interface MaterialGroup {
  type: string | null;
  materials: MaterialUsage[];
}

function groupByType(materials: MaterialUsage[]): MaterialGroup[] {
  const groups = new Map<string | null, MaterialUsage[]>();
  for (const material of materials) {
    const group = groups.get(material.type) ?? [];
    group.push(material);
    groups.set(material.type, group);
  }
  return [...groups.entries()]
    .map(([type, group]) => ({ type, materials: group }))
    .sort((a, b) => {
      // Untyped profiles last, otherwise by type name.
      if (a.type == null) return 1;
      if (b.type == null) return -1;
      return a.type.localeCompare(b.type);
    });
}

function toDrafts(prices: Record<string, number>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(prices).map(([key, price]) => [key, String(price)]),
  );
}

/** Applies drafts over saved prices, keeping prices for unlisted materials. */
function applyDrafts(
  saved: Record<string, number>,
  drafts: Record<string, string>,
): { prices: Record<string, number>; invalid: string[] } {
  const prices = { ...saved };
  const invalid: string[] = [];
  for (const [key, draft] of Object.entries(drafts)) {
    const price = parseFilamentPrice(draft);
    if (price == null) {
      delete prices[key];
    } else if (Number.isNaN(price)) {
      invalid.push(key);
    } else {
      prices[key] = price;
    }
  }
  return { prices, invalid };
}

function PriceInput({
  id,
  value,
  placeholder,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative w-28 shrink-0">
      <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-muted-foreground">
        $
      </span>
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className="pr-8 pl-5 tabular-nums"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-muted-foreground">
        /kg
      </span>
    </div>
  );
}

export function FilamentPricesDialog({
  materials,
}: {
  materials: MaterialUsage[];
}) {
  const { filamentPrices, isSaving, saveError, updateSettings } =
    usePrinterSettings();
  const saved = filamentPrices ?? EMPTY_FILAMENT_PRICES;

  const [open, setOpen] = useState(false);
  const [typeDrafts, setTypeDrafts] = useState<Record<string, string>>({});
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [validationError, setValidationError] = useState<string | null>(null);

  const groups = useMemo(() => groupByType(materials), [materials]);

  // Live preview of the prices being typed, ignoring ones that do not parse.
  const draftPrices = useMemo<FilamentPrices>(
    () => ({
      byType: applyDrafts(saved.byType, typeDrafts).prices,
      byName: applyDrafts(saved.byName, nameDrafts).prices,
    }),
    [saved, typeDrafts, nameDrafts],
  );

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setTypeDrafts(toDrafts(saved.byType));
      setNameDrafts(toDrafts(saved.byName));
      setValidationError(null);
    }
  };

  const handleSave = async () => {
    const byType = applyDrafts(saved.byType, typeDrafts);
    const byName = applyDrafts(saved.byName, nameDrafts);
    const invalid = [...byType.invalid, ...byName.invalid];

    if (invalid.length > 0) {
      setValidationError(
        `Enter a price between 0 and 100000 per kg for ${invalid.join(", ")}`,
      );
      return;
    }

    setValidationError(null);
    try {
      await updateSettings({
        filamentPrices: { byType: byType.prices, byName: byName.prices },
      });
      setOpen(false);
    } catch {
      // saveError is surfaced below
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <CoinsIcon data-icon="inline-start" />
            Prices
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Filament prices</DialogTitle>
          <DialogDescription>
            Price per kilogram, used to estimate what each print cost. Set a
            price per type, and override it for a profile that costs more or
            less. Moonraker does not pass on the cost entered in the slicer,
            so it has to be set here.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
          {groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No materials found in the print history yet.
            </p>
          ) : null}

          {groups.map((group) => {
            const typePrice =
              group.type != null ? draftPrices.byType[group.type] : undefined;
            return (
              <div key={group.type ?? "untyped"} className="space-y-2">
                {group.type != null ? (
                  <div className="flex items-center justify-between gap-3">
                    <Label
                      htmlFor={`price-type-${group.type}`}
                      className="font-semibold"
                    >
                      {group.type}
                    </Label>
                    <PriceInput
                      id={`price-type-${group.type}`}
                      value={typeDrafts[group.type] ?? ""}
                      placeholder="0.00"
                      disabled={isSaving}
                      onChange={(value) =>
                        setTypeDrafts((drafts) => ({
                          ...drafts,
                          [group.type as string]: value,
                        }))
                      }
                    />
                  </div>
                ) : (
                  <p className="text-sm font-semibold">Other</p>
                )}

                <ul className="space-y-1.5 border-l border-border/60 pl-3">
                  {group.materials.map((material) => {
                    const estimate = estimateFilamentCost(
                      [material],
                      draftPrices,
                    );
                    return (
                      <li
                        key={material.name}
                        className="flex items-center justify-between gap-3"
                      >
                        <Label
                          htmlFor={`price-name-${material.name}`}
                          className="flex min-w-0 flex-col items-start gap-0.5 font-normal"
                        >
                          <span className="w-full truncate">
                            {material.name}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {formatFilamentWeight(material.grams)} ·{" "}
                            {material.jobCount} print
                            {material.jobCount === 1 ? "" : "s"}
                            {estimate
                              ? ` · ${formatCost(estimate.cost)}`
                              : null}
                          </span>
                        </Label>
                        <PriceInput
                          id={`price-name-${material.name}`}
                          value={nameDrafts[material.name] ?? ""}
                          placeholder={
                            typePrice != null ? String(typePrice) : "0.00"
                          }
                          disabled={isSaving}
                          onChange={(value) =>
                            setNameDrafts((drafts) => ({
                              ...drafts,
                              [material.name]: value,
                            }))
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}

          {validationError ? (
            <p className="text-sm text-destructive">{validationError}</p>
          ) : null}
          {saveError ? (
            <p className="text-sm text-destructive">{saveError.message}</p>
          ) : null}
        </div>

        <DialogFooter>
          <DialogClose
            render={<Button variant="outline" disabled={isSaving} />}
          >
            Cancel
          </DialogClose>
          <Button disabled={isSaving} onClick={() => void handleSave()}>
            {isSaving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
