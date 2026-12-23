
"use client";

import { useState } from "react";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";

const TIME_SLOTS = Array.from({ length: 30 }, (_, i) => {
  const hour = 9 + Math.floor(i / 2);
  return `${String(hour).padStart(2, "0")}:${i % 2 === 0 ? "00" : "30"}`;
});

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  format(new Date(2020, index, 1), "MMM"),
);

export default function DateTimePicker({
  value,
  onChange,
  disabled = false,
  placeholder = "Select Date And Time",
  disableFuture = false,
  disabledDates = [],
  defaultMonth,
}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const selectedDate = value
    ? new Date(`${value.slice(0, 10)}T00:00:00`)
    : undefined;

  const selectedTime = value?.includes("T")
    ? value.slice(11, 16)
    : undefined;

  const todayKey = format(today, "yyyy-MM-dd");
  const nowTime = format(new Date(), "HH:mm");

  const isToday =
    selectedDate &&
    format(selectedDate, "yyyy-MM-dd") === todayKey;

  const [calendarMonth, setCalendarMonth] = useState(
    selectedDate || defaultMonth || new Date(),
  );

  const [view, setView] = useState("days");

  const [yearStart, setYearStart] = useState(
    Math.floor(
      (selectedDate || defaultMonth || new Date()).getFullYear() / 12,
    ) * 12,
  );

  const currentYear = calendarMonth.getFullYear();
  const currentMonth = calendarMonth.getMonth();

  const isSameDate = (date1, date2) =>
    date1 &&
    date2 &&
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate();

  // Supports the common React Day Picker disabled-date matchers.
  const isDateDisabled = (date) => {
    const dateOnly = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    );

    if (disableFuture && dateOnly > today) return true;

    return disabledDates.some((matcher) => {
      if (typeof matcher === "function") {
        return matcher(date);
      }

      if (matcher instanceof Date) {
        return isSameDate(matcher, date);
      }

      if (!matcher || typeof matcher !== "object") {
        return false;
      }

      if (matcher.before) {
        const before = new Date(matcher.before);
        before.setHours(0, 0, 0, 0);
        if (dateOnly < before) return true;
      }

      if (matcher.after) {
        const after = new Date(matcher.after);
        after.setHours(0, 0, 0, 0);
        if (dateOnly > after) return true;
      }

      if (matcher.from && matcher.to) {
        const from = new Date(matcher.from);
        const to = new Date(matcher.to);
        from.setHours(0, 0, 0, 0);
        to.setHours(0, 0, 0, 0);

        if (dateOnly >= from && dateOnly <= to) return true;
      }

      if (matcher.dayOfWeek?.includes(date.getDay())) {
        return true;
      }

      return false;
    });
  };

  const firstDay = new Date(currentYear, currentMonth, 1);
  const lastDay = new Date(currentYear, currentMonth + 1, 0);

  const calendarStart = new Date(
    currentYear,
    currentMonth,
    1 - firstDay.getDay(),
  );

  const calendarEnd = new Date(
    currentYear,
    currentMonth,
    lastDay.getDate() + (6 - lastDay.getDay()),
  );

  const calendarDays = [];

  for (
    let date = new Date(calendarStart);
    date <= calendarEnd;
    date.setDate(date.getDate() + 1)
  ) {
    calendarDays.push(new Date(date));
  }

  const years = Array.from(
    { length: 12 },
    (_, index) => yearStart + index,
  );

  const changeMonth = (month) => {
    setCalendarMonth(new Date(currentYear, month, 1));
    setView("days");
  };

  const changeYear = (year) => {
    setCalendarMonth(new Date(year, currentMonth, 1));
    setView("months");
  };

  const handlePrevious = () => {
    if (view === "years") {
      setYearStart((prev) => prev - 12);
    } else if (view === "months") {
      setCalendarMonth(new Date(currentYear - 1, currentMonth, 1));
    } else {
      setCalendarMonth(new Date(currentYear, currentMonth - 1, 1));
    }
  };

  const handleNext = () => {
    if (view === "years") {
      setYearStart((prev) => prev + 12);
    } else if (view === "months") {
      setCalendarMonth(new Date(currentYear + 1, currentMonth, 1));
    } else {
      setCalendarMonth(new Date(currentYear, currentMonth + 1, 1));
    }
  };

  const handleDateChange = (newDate) => {
    if (!newDate || isDateDisabled(newDate)) return;

    const dateValue = format(newDate, "yyyy-MM-dd");
    const timeValue = selectedTime || "10:00";

    onChange(`${dateValue}T${timeValue}`);
  };

  const handleTimeChange = (newTime) => {
    if (!selectedDate || isDateDisabled(selectedDate)) return;

    onChange(
      `${format(selectedDate, "yyyy-MM-dd")}T${newTime}`,
    );
  };

  const availableTodayTime = [...TIME_SLOTS]
    .reverse()
    .find((slot) => slot <= nowTime);

  const handleToday = () => {
    if (disabled || isDateDisabled(today)) return;

    const timeValue = disableFuture
      ? selectedTime && selectedTime <= nowTime
        ? selectedTime
        : availableTodayTime
      : selectedTime || "10:00";

    if (!timeValue) return;

    setCalendarMonth(today);
    setView("days");

    onChange(`${todayKey}T${timeValue}`);
  };

  const headerLabel =
    view === "years"
      ? `${yearStart} - ${yearStart + 11}`
      : view === "months"
        ? String(currentYear)
        : format(calendarMonth, "MMMM yyyy");

  const todayDisabled =
    disabled ||
    isDateDisabled(today) ||
    (disableFuture && !availableTodayTime);

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          const initialDate =
            selectedDate || defaultMonth || new Date();

          setCalendarMonth(initialDate);
          setView("days");

          setYearStart(
            Math.floor(initialDate.getFullYear() / 12) * 12,
          );
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-start text-left font-normal"
          disabled={disabled}
        >
          <CalendarIcon className="mr-2 size-4" />

          {selectedDate ? (
            `${format(selectedDate, "PPP")} - ${selectedTime || "Select time"}`
          ) : (
            <span>{placeholder}</span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-auto rounded-sm border border-border bg-popover p-2 text-popover-foreground shadow-md"
      >
        <div className="flex max-sm:flex-col">
          {/* CALENDAR */}
          <div className="w-[220px] shrink-0">
            {/* HEADER */}
            <div className="mb-2 flex h-8 items-center justify-between">
              <button
                type="button"
                onClick={handlePrevious}
                className="flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                aria-label="Previous"
              >
                <ChevronLeft className="size-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (view === "days") setView("months");
                  else if (view === "months") setView("years");
                }}
                className="rounded-sm px-2 py-1 text-sm font-semibold hover:bg-accent"
              >
                {headerLabel}
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                aria-label="Next"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>

            {/* YEAR VIEW */}
            {view === "years" && (
              <div className="grid grid-cols-3 gap-1">
                {years.map((year) => (
                  <button
                    key={year}
                    type="button"
                    onClick={() => changeYear(year)}
                    className={`flex h-10 items-center justify-center rounded-sm text-sm transition-colors ${
                      year === currentYear
                        ? "bg-primary text-primary-foreground"
                        : "text-foreground hover:bg-accent"
                    }`}
                  >
                    {year}
                  </button>
                ))}
              </div>
            )}

            {/* MONTH VIEW */}
            {view === "months" && (
              <div className="grid grid-cols-4 gap-1">
                {MONTHS.map((month, index) => (
                  <button
                    key={month}
                    type="button"
                    onClick={() => changeMonth(index)}
                    className={`flex h-10 items-center justify-center rounded-sm text-sm transition-colors ${
                      index === currentMonth
                        ? "bg-primary text-primary-foreground"
                        : "text-foreground hover:bg-accent"
                    }`}
                  >
                    {month}
                  </button>
                ))}
              </div>
            )}

            {/* DAY VIEW */}
            {view === "days" && (
              <>
                <div className="mb-1 grid grid-cols-7">
                  {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(
                    (day) => (
                      <div
                        key={day}
                        className="flex h-7 items-center justify-center text-[11px] font-semibold text-muted-foreground"
                      >
                        {day}
                      </div>
                    ),
                  )}
                </div>

                <div className="grid grid-cols-7 gap-y-0.5">
                  {calendarDays.map((date) => {
                    const isCurrentMonth =
                      date.getMonth() === currentMonth;

                    const isSelected = isSameDate(
                      date,
                      selectedDate,
                    );

                    const isTodayDate = isSameDate(date, today);
                    const dateDisabled = isDateDisabled(date);

                    return (
                      <button
                        key={date.toISOString()}
                        type="button"
                        disabled={disabled || dateDisabled}
                        onClick={() => handleDateChange(date)}
                        className={`flex size-7 items-center justify-center rounded-sm text-[13px] transition-colors ${
                          isSelected
                            ? "bg-primary text-primary-foreground"
                            : "text-foreground hover:bg-accent"
                        } ${
                          !isCurrentMonth && !isSelected
                            ? "text-muted-foreground/50"
                            : ""
                        } ${
                          isTodayDate && !isSelected
                            ? "font-bold"
                            : ""
                        } ${
                          dateDisabled
                            ? "cursor-not-allowed opacity-30"
                            : ""
                        }`}
                      >
                        {date.getDate()}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {/* TODAY HELPER */}
            <div className="mt-1 border-t border-border pt-1">
              <button
                type="button"
                disabled={todayDisabled}
                onClick={handleToday}
                className="flex h-7 w-full items-center justify-center rounded-sm text-sm font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
              >
                Today
              </button>
            </div>
          </div>

          {/* TIME SELECTION */}
          <div className="relative w-full sm:w-40 max-sm:h-48">
            <div className="absolute inset-0 py-2 max-sm:border-t">
              <ScrollArea className="h-full sm:border-s">
                <div className="space-y-3">
                  <div className="flex h-5 shrink-0 items-center px-5">
                    <p className="text-sm font-medium">
                      {selectedDate
                        ? format(selectedDate, "EEEE, d")
                        : "Select Date"}
                    </p>
                  </div>

                  <div className="grid gap-1.5 px-5 max-sm:grid-cols-2">
                    {TIME_SLOTS.map((slot) => {
                      const isFutureTime =
                        disableFuture &&
                        isToday &&
                        slot > nowTime;

                      return (
                        <Button
                          key={slot}
                          type="button"
                          variant={
                            selectedTime === slot
                              ? "default"
                              : "outline"
                          }
                          size="sm"
                          className="w-full"
                          disabled={
                            disabled ||
                            !selectedDate ||
                            isDateDisabled(selectedDate) ||
                            isFutureTime
                          }
                          onClick={() => handleTimeChange(slot)}
                        >
                          {slot}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </ScrollArea>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
