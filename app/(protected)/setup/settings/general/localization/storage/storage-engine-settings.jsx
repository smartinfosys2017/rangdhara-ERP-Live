"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STORAGE_PROVIDERS, DEFAULT_PROVIDER, hasFlag } from "@/lib/storage/providers";

export const DEFAULT_STORAGE_SETTINGS = {
    provider: DEFAULT_PROVIDER,
    localEnabled: false,
    providers: {},
};

export function StorageEngineSettings({ value, onChange, disabled = false }) {
    const settings = value || DEFAULT_STORAGE_SETTINGS;
    const provider = settings.provider || DEFAULT_PROVIDER;
    const values = settings.providers?.[provider] || {};
    const update = (changes) => onChange?.({ ...settings, ...changes });
    const updateField = (name, next) =>
        update({ providers: { ...settings.providers, [provider]: { ...values, [name]: next } } });

    return (
        <Card>
            <CardHeader>
                <CardTitle>Storage Engine</CardTitle>
                <CardDescription>Configure where uploaded files will be stored.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
                    <Label>Local Storage Testing Mode</Label>
                    <Switch
                        checked={!!settings.localEnabled}
                        disabled={disabled}
                        onCheckedChange={(localEnabled) => update({ localEnabled })}
                    />
                </div>

                {!settings.localEnabled && (
                    <>
                        <div className="space-y-2">
                            <Label>Storage Provider</Label>
                            <Select value={provider} disabled={disabled} onValueChange={(next) => update({ provider: next })}>
                                <SelectTrigger><SelectValue placeholder="Select storage provider" /></SelectTrigger>
                                <SelectContent>
                                    {Object.entries(STORAGE_PROVIDERS).map(([id, item]) => (
                                        <SelectItem key={id} value={id}>{item.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            {STORAGE_PROVIDERS[provider]?.fields.map((field) => {
                                const saved = field.secret && values[hasFlag(field.name)];
                                const id = `storage-${provider}-${field.name}`;
                                return (
                                    <div key={id} className="space-y-2">
                                        <Label htmlFor={id}>{field.label}</Label>
                                        <Input
                                            id={id}
                                            type={field.secret ? "password" : "text"}
                                            placeholder={saved ? "Saved (leave blank to keep)" : field.placeholder || `Enter ${field.label.toLowerCase()}`}
                                            value={values[field.name] || ""}
                                            disabled={disabled}
                                            autoComplete="new-password"
                                            onChange={(event) => updateField(field.name, event.target.value)}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
}