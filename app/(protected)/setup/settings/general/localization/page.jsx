'use client';

import { useEffect, useState } from 'react';

import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from '@remixicon/react';

import { LoaderCircleIcon } from 'lucide-react';

import { toast } from 'sonner';

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import {
  Alert,
  AlertIcon,
  AlertTitle,
} from '@/components/ui/alert';
import {
  StorageEngineSettings,
  DEFAULT_STORAGE_SETTINGS,
} from "./storage/storage-engine-settings";
/*
|--------------------------------------------------------------------------
| Localization Settings Page
|--------------------------------------------------------------------------
*/

export default function LocalizationSettingsPage() {
  /*
  |--------------------------------------------------------------------------
  | Form Field States
  |--------------------------------------------------------------------------
  */

  const [dateFormat, setDateFormat] = useState('YYYY-MM-DD');
  const [timeFormat, setTimeFormat] = useState('24');
  const [defaultTimezone, setDefaultTimezone] = useState('UTC');
  const [defaultLanguage, setDefaultLanguage] = useState('en');

  const [enabledLanguages, setEnabledLanguages] = useState(['en']);

  const [disableLanguages, setDisableLanguages] =
    useState(false);

  const [
    outputClientPdfInClientLanguage,
    setOutputClientPdfInClientLanguage,
  ] = useState(true);

  const [storageSettings, setStorageSettings] = useState(
    DEFAULT_STORAGE_SETTINGS
  );

  /*
  |--------------------------------------------------------------------------
  | Loading / Saving
  |--------------------------------------------------------------------------
  */

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  /*
  |--------------------------------------------------------------------------
  | Load Settings
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true);

      try {
        await Promise.all([
          loadLocalizationSettings(),
          loadStorageSettings(),
        ]);
      } finally {
        setLoading(false);
      }
    };

    loadSettings();
  }, []);

  const loadLocalizationSettings = async () => {
    try {

      const response = await fetch(
        '/api/settings/general/localization',
        {
          method: 'GET',
          cache: 'no-store',
        }
      );

      const result = await response.json();

      if (result.success) {
        const data = result.data || {};

        setDateFormat(
          data.date_format || 'YYYY-MM-DD'
        );

        setTimeFormat(
          data.time_format || '24'
        );

        setDefaultTimezone(
          data.default_timezone || 'UTC'
        );

        setDefaultLanguage(
          data.default_language || 'en'
        );

        /*
        |--------------------------------------------------------------------------
        | Enabled Languages
        |--------------------------------------------------------------------------
        */

        if (data.enabled_languages) {
          const langsArray = String(
            data.enabled_languages
          )
            .split(',')
            .map((lang) => lang.trim())
            .filter(Boolean);

          setEnabledLanguages(
            langsArray.length > 0
              ? langsArray
              : ['en']
          );
        } else {
          setEnabledLanguages(['en']);
        }

        /*
        |--------------------------------------------------------------------------
        | Switch Settings
        |--------------------------------------------------------------------------
        */

        setDisableLanguages(
          data.disable_languages === '1' ||
          data.disable_languages === true
        );

        setOutputClientPdfInClientLanguage(
          data.output_client_pdf_in_client_language !==
          '0' &&
          data.output_client_pdf_in_client_language !==
          false
        );
      } else {
        showErrorToast(result.message ||
          'Failed to load localization settings.');
      }
    } catch (error) {
      console.error(
        'Failed to load localization settings:',
        error
      );
      showErrorToast('Unable to load localization settings.');
    }
  };

  const loadStorageSettings = async () => {
    try {
      const response = await fetch(
        '/api/settings/general/storage',
        {
          method: 'GET',
          cache: 'no-store',
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Failed to load storage settings.'
        );
      }

      setStorageSettings({
        ...DEFAULT_STORAGE_SETTINGS,
        ...result.data,
        providers: {
          ...DEFAULT_STORAGE_SETTINGS.providers,
          ...result.data?.providers,
        },
      });
    } catch (error) {
      console.error('Failed to load storage settings:', error);
      showErrorToast('Unable to load storage settings.');
    }
  };

  /*
  |--------------------------------------------------------------------------
  | Save Settings
  |--------------------------------------------------------------------------
  */

  const handleSave = async () => {
    try {
      setSaving(true);

      const formData = new FormData();

      /*
      |--------------------------------------------------------------------------
      | Standard Settings
      |--------------------------------------------------------------------------
      */

      formData.append(
        'dateFormat',
        dateFormat
      );

      formData.append(
        'timeFormat',
        timeFormat
      );

      formData.append(
        'defaultTimezone',
        defaultTimezone
      );

      formData.append(
        'defaultLanguage',
        defaultLanguage
      );

      /*
      |--------------------------------------------------------------------------
      | Enabled Languages
      |--------------------------------------------------------------------------
      */

      formData.append(
        'enabledLanguages',
        enabledLanguages.join(', ')
      );

      /*
      |--------------------------------------------------------------------------
      | Switch Settings
      |--------------------------------------------------------------------------
      */

      formData.append(
        'disableLanguages',
        disableLanguages ? '1' : '0'
      );

      formData.append(
        'outputClientPdfInClientLanguage',
        outputClientPdfInClientLanguage
          ? '1'
          : '0'
      );

      /*
      |--------------------------------------------------------------------------
      | API Request
      |--------------------------------------------------------------------------
      */

      const response = await fetch(
        '/api/settings/general/localization',
        {
          method: 'POST',
          body: formData,
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
          'Failed to save localization settings.'
        );
      }

      const storageResponse = await fetch(
        '/api/settings/general/storage',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            storageSettings,
          }),
        }
      );

      const storageResult = await storageResponse.json();

      if (!storageResponse.ok || !storageResult.success) {
        throw new Error(
          storageResult.message || 'Failed to save storage settings.'
        );
      }
      /*
      |--------------------------------------------------------------------------
      | Success Toast
      |--------------------------------------------------------------------------
      */
      showSuccessToast(
        'Localization settings saved successfully.'
      );

      /*
      |--------------------------------------------------------------------------
      | Reload Saved Settings
      |--------------------------------------------------------------------------
      */

      await Promise.all([
        loadLocalizationSettings(),
        loadStorageSettings(),
      ]);
    } catch (error) {
      console.error(
        'Localization save error:',
        error
      );
      showErrorToast(error.message || 'Something went wrong while saving settings');
    } finally {
      setSaving(false);
    }
  };
  /*
  * =========================================================
  * SUCCESS TOAST
  * =========================================================
  */

  const showSuccessToast = (message) => {
    toast.custom(
      () => (
        <Alert variant="mono" icon="success">
          <AlertIcon>
            <RiCheckboxCircleFill />
          </AlertIcon>

          <AlertTitle>
            {message}
          </AlertTitle>
        </Alert>
      ),
      {
        position: 'top-center',
      }
    );
  };

  /*
   * =========================================================
   * ERROR TOAST
   * =========================================================
   */

  const showErrorToast = (message) => {
    toast.custom(
      (t) => (
        <Alert
          variant="mono"
          icon="destructive"
          close={true}
          onClose={() => {
            toast.dismiss(t);
          }}
        >
          <AlertIcon>
            <RiErrorWarningFill />
          </AlertIcon>

          <AlertTitle>
            {message}
          </AlertTitle>
        </Alert>
      ),
      {
        position: 'top-center',
      }
    );
  };
  /*
  |--------------------------------------------------------------------------
  | Multi Language Change
  |--------------------------------------------------------------------------
  */

  const toggleLanguage = (language) => {
    setEnabledLanguages((previous) => {
      if (previous.includes(language)) {
        /*
        |--------------------------------------------------------------------------
        | Prevent removing the last language
        |--------------------------------------------------------------------------
        */

        if (previous.length === 1) {
          showErrorToast('At least one language must remain enabled.');
          return previous;
        }

        return previous.filter(
          (item) => item !== language
        );
      }

      return [...previous, language];
    });
  };

  /*
  |--------------------------------------------------------------------------
  | Loading State
  |--------------------------------------------------------------------------
  */

  if (loading) {
    return (
      <Card className="pb-2.5">
        <CardHeader>
          <CardTitle>
            Localization Settings
          </CardTitle>
        </CardHeader>

        <CardContent>
          <div className="flex min-h-[180px] items-center justify-center">
            <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-5 animate-spin" />

              <span>
                Loading localization settings...
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | Render
  |--------------------------------------------------------------------------
  */

  return (
    <Card>
      {/*
      |--------------------------------------------------------------------------
      | Header
      |--------------------------------------------------------------------------
      */}

      <CardHeader id="localization_settings" className="border-b border-border">
        <CardTitle>
          Localization Settings
        </CardTitle>
      </CardHeader>

      <CardContent className="py-12">
        <div className="space-y-6 lg:max-w-[1024px] mx-auto">
          {/*
        |--------------------------------------------------------------------------
        | DATE FORMAT
        |--------------------------------------------------------------------------
        */}

          <SettingsField
            label="Date Format"
            description="Choose how dates should be displayed throughout the application."
          >
            <Select
              value={dateFormat}
              onValueChange={setDateFormat}
              disabled={saving}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select date format" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="YYYY-MM-DD">
                  YYYY-MM-DD (e.g. 2026-12-21)
                </SelectItem>

                <SelectItem value="DD-MM-YYYY">
                  DD-MM-YYYY (e.g. 21-12-2026)
                </SelectItem>

                <SelectItem value="MM-DD-YYYY">
                  MM-DD-YYYY (e.g. 12-21-2026)
                </SelectItem>

                <SelectItem value="DD/MM/YYYY">
                  DD/MM/YYYY (e.g. 21/12/2026)
                </SelectItem>

                <SelectItem value="MM/DD/YYYY">
                  MM/DD/YYYY (e.g. 12/21/2026)
                </SelectItem>

                <SelectItem value="YYYY/MM/DD">
                  YYYY/MM/DD (e.g. 2026/12/21)
                </SelectItem>

                <SelectItem value="DD.MM.YYYY">
                  DD.MM.YYYY (e.g. 21.12.2026)
                </SelectItem>
              </SelectContent>
            </Select>
          </SettingsField>

          {/*
        |--------------------------------------------------------------------------
        | TIME FORMAT
        |--------------------------------------------------------------------------
        */}

          <SettingsField
            label="Time Format"
            description="Choose between 12-hour and 24-hour time formats."
          >
            <Select
              value={timeFormat}
              onValueChange={setTimeFormat}
              disabled={saving}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select time format" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="24">
                  24-Hour Format (e.g. 14:30)
                </SelectItem>

                <SelectItem value="12">
                  12-Hour Format (e.g. 02:30 PM)
                </SelectItem>
              </SelectContent>
            </Select>
          </SettingsField>

          {/*
        |--------------------------------------------------------------------------
        | DEFAULT TIMEZONE
        |--------------------------------------------------------------------------
        */}

          <SettingsField
            label="Default Timezone"
            description="Set the timezone used by default across the application."
          >
            <Select
              value={defaultTimezone}
              onValueChange={setDefaultTimezone}
              disabled={saving}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select timezone" />
              </SelectTrigger>

              <SelectContent className="max-h-[300px]">
                <SelectItem value="UTC">UTC (UTC+00:00)</SelectItem>

                <SelectItem value="Asia/Kolkata">Asia/Kolkata (UTC+05:30)</SelectItem>
                <SelectItem value="Asia/Dubai">Asia/Dubai (UTC+04:00)</SelectItem>
                <SelectItem value="Asia/Karachi">Asia/Karachi (UTC+05:00)</SelectItem>
                <SelectItem value="Asia/Dhaka">Asia/Dhaka (UTC+06:00)</SelectItem>
                <SelectItem value="Asia/Kathmandu">Asia/Kathmandu (UTC+05:45)</SelectItem>
                <SelectItem value="Asia/Singapore">Asia/Singapore (UTC+08:00)</SelectItem>
                <SelectItem value="Asia/Hong_Kong">Asia/Hong_Kong (UTC+08:00)</SelectItem>
                <SelectItem value="Asia/Tokyo">Asia/Tokyo (UTC+09:00)</SelectItem>
                <SelectItem value="Asia/Seoul">Asia/Seoul (UTC+09:00)</SelectItem>
                <SelectItem value="Asia/Bangkok">Asia/Bangkok (UTC+07:00)</SelectItem>
                <SelectItem value="Asia/Jakarta">Asia/Jakarta (UTC+07:00)</SelectItem>
                <SelectItem value="Asia/Riyadh">Asia/Riyadh (UTC+03:00)</SelectItem>
                <SelectItem value="Asia/Jerusalem">Asia/Jerusalem</SelectItem>
                <SelectItem value="Asia/Shanghai">Asia/Shanghai (UTC+08:00)</SelectItem>

                <SelectItem value="Europe/London">Europe/London</SelectItem>
                <SelectItem value="Europe/Paris">Europe/Paris</SelectItem>
                <SelectItem value="Europe/Berlin">Europe/Berlin</SelectItem>
                <SelectItem value="Europe/Rome">Europe/Rome</SelectItem>
                <SelectItem value="Europe/Madrid">Europe/Madrid</SelectItem>
                <SelectItem value="Europe/Amsterdam">Europe/Amsterdam</SelectItem>
                <SelectItem value="Europe/Moscow">Europe/Moscow (UTC+03:00)</SelectItem>

                <SelectItem value="America/New_York">America/New_York</SelectItem>
                <SelectItem value="America/Chicago">America/Chicago</SelectItem>
                <SelectItem value="America/Denver">America/Denver</SelectItem>
                <SelectItem value="America/Los_Angeles">America/Los_Angeles</SelectItem>
                <SelectItem value="America/Phoenix">America/Phoenix</SelectItem>
                <SelectItem value="America/Toronto">America/Toronto</SelectItem>
                <SelectItem value="America/Vancouver">America/Vancouver</SelectItem>
                <SelectItem value="America/Mexico_City">America/Mexico_City</SelectItem>
                <SelectItem value="America/Sao_Paulo">America/Sao_Paulo</SelectItem>
                <SelectItem value="America/Argentina/Buenos_Aires">America/Argentina/Buenos_Aires</SelectItem>

                <SelectItem value="Australia/Sydney">Australia/Sydney</SelectItem>
                <SelectItem value="Australia/Melbourne">Australia/Melbourne</SelectItem>
                <SelectItem value="Australia/Perth">Australia/Perth</SelectItem>
                <SelectItem value="Pacific/Auckland">Pacific/Auckland</SelectItem>
                <SelectItem value="Pacific/Fiji">Pacific/Fiji</SelectItem>

                <SelectItem value="Africa/Cairo">Africa/Cairo</SelectItem>
                <SelectItem value="Africa/Johannesburg">Africa/Johannesburg</SelectItem>
                <SelectItem value="Africa/Nairobi">Africa/Nairobi</SelectItem>
              </SelectContent>
            </Select>
          </SettingsField>

          {/*
        |--------------------------------------------------------------------------
        | DEFAULT LANGUAGE
        |--------------------------------------------------------------------------
        */}

          <SettingsField
            label="Default Language"
            description="Select the default language for the application."
          >
            <Select
              value={defaultLanguage}
              onValueChange={setDefaultLanguage}
              disabled={saving}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select language" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="en">
                  English
                </SelectItem>

                <SelectItem value="es">
                  Spanish (Español)
                </SelectItem>

                <SelectItem value="fr">
                  French (Français)
                </SelectItem>

                <SelectItem value="de">
                  German (Deutsch)
                </SelectItem>

                <SelectItem value="hi">
                  Hindi (हिन्दी)
                </SelectItem>
              </SelectContent>
            </Select>
          </SettingsField>

          {/*
        |--------------------------------------------------------------------------
        | ENABLED LANGUAGES
        |--------------------------------------------------------------------------
        */}

          <SettingsField
            label="Enabled Languages"
            description="Select the languages that should be available to users."
          >
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <LanguageCheckbox
                  label="English"
                  value="en"
                  checked={enabledLanguages.includes('en')}
                  disabled={saving}
                  onChange={toggleLanguage}
                />

                <LanguageCheckbox
                  label="Spanish (Español)"
                  value="es"
                  checked={enabledLanguages.includes('es')}
                  disabled={saving}
                  onChange={toggleLanguage}
                />

                <LanguageCheckbox
                  label="French (Français)"
                  value="fr"
                  checked={enabledLanguages.includes('fr')}
                  disabled={saving}
                  onChange={toggleLanguage}
                />

                <LanguageCheckbox
                  label="German (Deutsch)"
                  value="de"
                  checked={enabledLanguages.includes('de')}
                  disabled={saving}
                  onChange={toggleLanguage}
                />

                <LanguageCheckbox
                  label="Hindi (हिन्दी)"
                  value="hi"
                  checked={enabledLanguages.includes('hi')}
                  disabled={saving}
                  onChange={toggleLanguage}
                />
              </div>

              <p className="text-xs text-muted-foreground">
                {enabledLanguages.length}{' '}
                language
                {enabledLanguages.length !== 1
                  ? 's'
                  : ''}{' '}
                selected.
              </p>
            </div>
          </SettingsField>

          <StorageEngineSettings
            value={storageSettings}
            onChange={setStorageSettings}
            disabled={saving}
          />
          {/*
        |--------------------------------------------------------------------------
        | SETTINGS DIVIDER
        |--------------------------------------------------------------------------
        */}

          <div className="border-t pt-5">
            <h3 className="text-base font-semibold">
              Language Options
            </h3>

            <p className="mt-1 text-sm text-muted-foreground">
              Configure how language settings behave
              across the application.
            </p>
          </div>

          {/*
        |--------------------------------------------------------------------------
        | DISABLE LANGUAGES
        |--------------------------------------------------------------------------
        */}

          <SwitchField
            label="Disable Languages"
            description="Disable language selection and use the default application language."
            checked={disableLanguages}
            disabled={saving}
            onCheckedChange={setDisableLanguages}
          />

          {/*
        |--------------------------------------------------------------------------
        | CLIENT PDF LANGUAGE
        |--------------------------------------------------------------------------
        */}

          <SwitchField
            label="Client PDF Documents Language"
            description="Generate client PDF documents from the admin area using the client's selected language."
            checked={
              outputClientPdfInClientLanguage
            }
            disabled={saving}
            onCheckedChange={
              setOutputClientPdfInClientLanguage
            }
          />

          {/*
        |--------------------------------------------------------------------------
        | SAVE BUTTON
        |--------------------------------------------------------------------------
        */}

          <div className="flex justify-end border-t pt-5">
            <Button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="min-w-[140px]"
            >
              {saving ? (
                <>
                  <LoaderCircleIcon className="size-4 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save Settings'
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/*
|--------------------------------------------------------------------------
| Settings Field
|--------------------------------------------------------------------------
*/

function SettingsField({
  label,
  description,
  children,
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start">
      <div className="space-y-1">
        <Label className="text-sm font-medium">
          {label}
        </Label>

        {description && (
          <p className="text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        )}
      </div>

      <div className="min-w-0">
        {children}
      </div>
    </div>
  );
}

/*
|--------------------------------------------------------------------------
| Switch Field
|--------------------------------------------------------------------------
*/

function SwitchField({
  label,
  description,
  checked,
  disabled,
  onCheckedChange,
}) {
  return (
    <div className="flex items-center justify-between gap-6 rounded-lg border bg-muted/20 p-4">
      <div className="min-w-0 space-y-1">
        <Label className="text-sm font-medium">
          {label}
        </Label>

        {description && (
          <p className="text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        )}
      </div>

      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
}

/*
|--------------------------------------------------------------------------
| Language Checkbox
|--------------------------------------------------------------------------
*/

function LanguageCheckbox({
  label,
  value,
  checked,
  disabled,
  onChange,
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(value)}
      className={`
        flex items-center justify-between
        rounded-lg border px-4 py-3
        text-left transition-colors
        hover:bg-muted/50
        disabled:cursor-not-allowed
        disabled:opacity-60
        ${checked
          ? 'border-primary bg-primary/5'
          : 'bg-background'
        }
      `}
    >
      <span className="text-sm font-medium">
        {label}
      </span>

      <span
        className={`
          flex size-5 items-center justify-center
          rounded-full border
          ${checked
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-input'
          }
        `}
      >
        {checked && (
          <RiCheckboxCircleFill className="size-4" />
        )}
      </span>
    </button>
  );
}