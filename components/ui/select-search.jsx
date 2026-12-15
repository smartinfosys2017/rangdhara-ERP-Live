"use client";

import { Check, ChevronsUpDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

/**
 * Reusable searchable single-select dropdown.
 */
export function SelectSearch({
  options = [],
  value = "",
  onValueChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Search...",
  emptyMessage = "No option found.",
  disabled = false,
  className,
  contentClassName,
  triggerClassName,
  name,
}) {
  const selectedOption = options.find(
    (option) => String(option.value) === String(value),
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          disabled={disabled}
          name={name}
          className={cn(
            "w-full justify-between font-normal",
            !selectedOption && "text-muted-foreground",
            triggerClassName,
            className,
          )}
        >
          <span className="truncate">
            {selectedOption?.label || placeholder}
          </span>

          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className={cn(
          "w-max min-w-[var(--radix-popover-trigger-width)] max-w-[90vw] p-0",
          contentClassName,
        )}
      >
        <Command>
          <CommandInput placeholder={searchPlaceholder} />

          {/* SELECTED COUNT / CLEAR */}
          <div className="flex items-center justify-between border-b px-3 py-2">
            <span className="text-xs text-muted-foreground">
              {selectedOption ? "1 selected" : "0 selected"}
            </span>

            <button
              type="button"
              onClick={() => onValueChange?.("")}
              disabled={!selectedOption}
              className="text-xs font-medium text-muted-foreground hover:text-destructive disabled:cursor-not-allowed disabled:opacity-50"
            >
              Clear
            </button>
          </div>

          <CommandList>
            <CommandEmpty>{emptyMessage}</CommandEmpty>

            <CommandGroup>
              {options.map((option) => {
                const isSelected =
                  String(option.value) === String(value);

                return (
                  <CommandItem
                    key={String(option.value)}
                    value={`${option.label} ${option.value}`}
                    title={option.title || option.label}
                    disabled={option.disabled}
                    onSelect={() => {
                      onValueChange?.(
                        isSelected ? "" : String(option.value),
                      );
                    }}
                    className="whitespace-normal"
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        isSelected
                          ? "opacity-100"
                          : "opacity-0",
                      )}
                    />

                    <span
                      className="whitespace-normal break-words"
                      title={option.title || option.label}
                    >
                      {option.label}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export default SelectSearch;