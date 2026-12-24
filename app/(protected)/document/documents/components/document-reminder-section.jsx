"use client";

import { Minus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { DateField } from "./document-add-dialog";
import DateTimePicker from "@/components/ui/date-time-picker";

const toDate = (value) => (value ? new Date(`${value.slice(0, 10)}T00:00:00`) : undefined);

// Calendar matchers for days outside min..max
const outside = (min, max) => [
    ...(min ? [{ before: toDate(min) }] : []),
    ...(max ? [{ after: toDate(max) }] : []),
];

const REPEAT_OPTIONS = [
    ["DAILY", "Daily"], ["WEEKLY", "Weekly"], ["MONTHLY", "Monthly"],
    ["QUARTERLY", "Quarterly"], ["HALF_YEARLY", "Half yearly"], ["YEARLY", "Yearly"],
];
const CHANNELS = [["sendEmail", "Email"], ["sendSms", "SMS"], ["sendWhatsapp", "WhatsApp"]];

const Field = ({ label, required, error, className, children }) => (
    <div className={className}>
        <label className="mb-2 block text-sm font-medium">
            {label}
            {required && <span className="text-destructive"> *</span>}
        </label>
        {children}
        {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
);

const Check = ({ label, checked, onChange, disabled }) => (
    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
        <Checkbox checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} />
        {label}
    </label>
);

export default function DocumentReminderSection({
    value, onChange, errors = {}, validUntil, isLifetime, disabled = false,
    hideToggle = false,
}) {
    const until = isLifetime ? undefined : validUntil || undefined;
    const lastDay = value.endDate || until;
    const set = (key, next) => onChange({ ...value, [key]: next });
    const setTime = (index, next) =>
        set("remindAt", value.remindAt.map((item, i) => (i === index ? next : item)));

    return (
        <div className="space-y-4">
            {!hideToggle && (
                <Check label="Send reminder" checked={value.enabled} disabled={disabled}
                    onChange={(v) => set("enabled", v)} />
            )}

            {(hideToggle || value.enabled) && (
                <fieldset disabled={disabled} className="grid grid-cols-1 gap-4 rounded-md border p-4 md:grid-cols-2">
                    <Field label="Subject" required error={errors.subject} className="md:col-span-2">
                        <Input value={value.subject} maxLength={255} onChange={(e) => set("subject", e.target.value)} />
                    </Field>

                    <Field label="Message" required error={errors.message} className="md:col-span-2">
                        <Textarea rows={3} value={value.message} onChange={(e) => set("message", e.target.value)} />
                    </Field>

                    <Field error={errors.channels} className="md:col-span-2">
                        <div className="flex flex-wrap gap-6">
                            {CHANNELS.map(([key, label]) => (
                                <Check key={key} label={label} checked={value[key]} disabled={disabled}
                                    onChange={(v) => set(key, v)} />
                            ))}
                        </div>
                    </Field>

                    <Field label="Reminder Date And Time" error={errors.remindAt} className="md:col-span-2">
                        <div className="space-y-2">
                            {value.remindAt.map((item, index) => {
                                return (
                                    <div key={index} className="flex items-center gap-2">
                                        <div className="min-w-0 flex-1">
                                            <DateTimePicker value={item} disabled={disabled}
                                                defaultMonth={toDate(value.startDate)}
                                                onChange={(v) => setTime(index, v)} />
                                        </div>
                                        {index > 0 && (
                                            <Button
                                                type="button"
                                                variant="destructive"
                                                size="icon"
                                                className="size-9 shrink-0"
                                                title="Remove number"
                                                onClick={() =>
                                                    set("remindAt", value.remindAt.filter((_, i) => i !== index))
                                                }
                                            >
                                                <X className="size-4" />
                                            </Button>
                                        )}
                                        {index === value.remindAt.length - 1 && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                className="size-9 shrink-0"
                                                title="Add number"
                                                onClick={() => set("remindAt", [...value.remindAt, ""])}
                                            >
                                                <Plus className="size-4" />
                                            </Button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </Field>

                    <div className="space-y-2" >
                        <Check label="Repeat Every" checked={value.repeat} disabled={disabled}
                            onChange={(v) => set("repeat", v)} />
                        <Select value={value.repeatEvery} disabled={disabled || !value.repeat}
                            onValueChange={(v) => set("repeatEvery", v)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {REPEAT_OPTIONS.map(([key, label]) => (
                                    <SelectItem key={key} value={key}>{label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <DateField label="Reminder Start Date" required value={value.startDate}
                        error={errors.startDate} disabled={disabled}
                        disabledDates={outside("", until)}
                        onChange={(v) => set("startDate", v)} />

                    <DateField
                        label="Reminder End Date"
                        value={value.endDate}
                        error={errors.endDate}
                        disabled={disabled}
                        defaultMonth={toDate(value.startDate)}
                        disabledDates={outside(value.startDate, until)}
                        onChange={(v) => set("endDate", v)}
                    />

                    <Field label="Set Reminder Before" error={errors.daysBefore}>
                        <div className="flex w-full">
                            <Input value={value.daysBefore} placeholder="7,3,0" disabled={isLifetime}
                                className=""
                                onChange={(e) => set("daysBefore", e.target.value.replace(/[^\d, ]/g, ""))} />
                            <span className="inline-flex items-center px-3 text-sm">
                                Days
                            </span>
                        </div>
                    </Field>
                </fieldset>
            )}
        </div>
    );
}