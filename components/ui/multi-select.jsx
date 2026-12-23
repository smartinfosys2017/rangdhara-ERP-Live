
"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown, Search, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";

// ======================================================
// MULTI SELECT
// ======================================================

function MultiSelect({
    options = [],
    value = [],
    onValueChange,
    placeholder = "Select options",
    searchPlaceholder = "Search options...",
    emptyMessage = "No options found.",
    disabled = false,
    className,
    maxDisplay = 2,
    title,
    showSelectedBelow = false,
}) {
    const [open, setOpen] = React.useState(false);
    const [search, setSearch] = React.useState("");

    const selectedValues = Array.isArray(value) ? value : [];

    // ==================================================
    // FILTER OPTIONS
    // ==================================================

    const filteredOptions = React.useMemo(() => {
        const searchValue = search.toLowerCase().trim();

        if (!searchValue) return options;

        return options.filter((option) =>
            String(option.label)
                .toLowerCase()
                .includes(searchValue)
        );
    }, [options, search]);

    // ==================================================
    // SELECTED OPTIONS
    // ==================================================

    const selectedOptions = React.useMemo(() => {
        return options.filter((option) =>
            selectedValues.includes(String(option.value))
        );
    }, [options, selectedValues]);

    // ==================================================
    // TOGGLE OPTION
    // ==================================================

    const toggleOption = (optionValue) => {
        const normalizedValue = String(optionValue);

        const isSelected = selectedValues.includes(normalizedValue);

        const updatedValues = isSelected
            ? selectedValues.filter(
                (item) => item !== normalizedValue
            )
            : [...selectedValues, normalizedValue];

        onValueChange?.(updatedValues);
    };

    // ==================================================
    // SELECT ALL
    // ==================================================

    const handleSelectAll = () => {
        const selectableValues = filteredOptions
            .filter((option) => !option.disabled)
            .map((option) => String(option.value));

        const updatedValues = [
            ...new Set([...selectedValues, ...selectableValues]),
        ];

        onValueChange?.(updatedValues);
    };

    // ==================================================
    // CLEAR ALL
    // ==================================================

    const handleClearAll = () => {
        onValueChange?.([]);
    };

    // ==================================================
    // DISPLAY SELECTED LABELS
    // ==================================================

    const getDisplayValue = () => {
        if (selectedOptions.length === 0) {
            return placeholder;
        }

        if (selectedOptions.length === 1) {
            return selectedOptions[0].label;
        }

        if (selectedOptions.length <= maxDisplay) {
            return selectedOptions
                .map((option) => option.label)
                .join(", ");
        }

        return `${selectedOptions.length} options selected`;
    };

    const selectedSummary = React.useMemo(
        () => selectedOptions.map((option) => option.label).join(", "),
        [selectedOptions]
    );

    // ==================================================
    // RENDER
    // ==================================================

    return (
        <div className={showSelectedBelow ? "w-full space-y-1.5" : "w-full"}>
        <PopoverPrimitive.Root
            open={open}
            onOpenChange={(nextOpen) => {
                setOpen(nextOpen);

                if (!nextOpen) {
                    setSearch("");
                }
            }}
        >
            <PopoverPrimitive.Trigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    title={title || getDisplayValue()}
                    disabled={disabled}
                    className={cn(
                        "w-full justify-between font-normal",
                        "h-8.5 px-3 text-[0.8125rem]",
                        !selectedOptions.length && "text-muted-foreground",
                        className
                    )}
                >
                    <span className="truncate">
                        {getDisplayValue()}
                    </span>

                    <ChevronDown className="ms-2 h-4 w-4 shrink-0 opacity-60" />
                </Button>
            </PopoverPrimitive.Trigger>

            <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                    align="start"
                    sideOffset={5}
                    className={cn(
                        "z-50 w-max min-w-[var(--radix-popover-trigger-width)]",
                        "max-w-[90vw] rounded-md border border-border",
                        "bg-popover p-0 text-popover-foreground",
                        "shadow-md outline-none"
                    )}
                    onOpenAutoFocus={(event) => event.preventDefault()}
                >
                    {/* SEARCH */}

                    <div className="border-b border-border p-2">
                        <div className="relative">
                            <Search className="absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

                            <Input
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder={searchPlaceholder}
                                className="h-8 ps-8 pe-8 text-sm"
                            />

                            {search && (
                                <button
                                    type="button"
                                    onClick={() => setSearch("")}
                                    className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>

                        {/* SELECT ALL / CLEAR ALL */}

                        <div className="mt-2 flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">
                                {selectedValues.length} selected
                            </span>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleSelectAll}
                                    disabled={
                                        filteredOptions.filter(
                                            (option) => !option.disabled
                                        ).length === 0
                                    }
                                    className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                                >
                                    Select All
                                </button>

                                <span className="text-muted-foreground">
                                    |
                                </span>

                                <button
                                    type="button"
                                    onClick={handleClearAll}
                                    disabled={selectedValues.length === 0}
                                    className="text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                                >
                                    Clear All
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* OPTIONS */}

                    <ScrollArea className="h-60 w-full">
                        <div className="p-1.5">
                            {filteredOptions.length === 0 ? (
                                <div className="py-6 text-center text-sm text-muted-foreground">
                                    {emptyMessage}
                                </div>
                            ) : (
                                filteredOptions.map((option) => {
                                    const optionValue = String(option.value);

                                    const checked =
                                        selectedValues.includes(optionValue);

                                    return (
                                        <button
                                            key={optionValue}
                                            type="button"
                                            title={option.title || option.label}
                                            disabled={option.disabled}
                                            onClick={() => toggleOption(optionValue)}
                                            className={cn(
                                                "flex w-full items-start gap-2 rounded-sm px-2 py-2 text-start text-sm",
                                                "whitespace-normal break-words",
                                                "hover:bg-accent hover:text-accent-foreground",
                                                "focus-visible:bg-accent focus-visible:outline-none",
                                                "disabled:pointer-events-none disabled:opacity-50",
                                                checked && "bg-accent/50"
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border",
                                                    checked
                                                        ? "border-primary bg-primary text-primary-foreground"
                                                        : "border-input bg-background"
                                                )}
                                            >
                                                {checked && (
                                                    <Check className="h-3 w-3" />
                                                )}
                                            </span>

                                            <span
                                                className="min-w-0 flex-1 whitespace-normal break-words"
                                                title={option.title || option.label}
                                            >
                                                {option.label}
                                            </span>
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </ScrollArea>

                    {/* FOOTER */}

                    <div className="flex items-center justify-between border-t border-border px-3 py-2">
                        <span className="text-xs text-muted-foreground">
                            {filteredOptions.length} options
                        </span>

                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => setOpen(false)}
                        >
                            Done
                        </Button>
                    </div>
                </PopoverPrimitive.Content>
            </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
        {showSelectedBelow && selectedOptions.length > 0 && (
            <p className="text-xs text-muted-foreground break-words">
                {selectedSummary}
            </p>
        )}
        </div>
    );
}

export { MultiSelect };