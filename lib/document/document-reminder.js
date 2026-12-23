// lib/document-reminder.js  (used by both the form and the API)
const TZ_OFFSET = "+05:30"; // IST. Change if your users are elsewhere.
const OFFSET_MS = 5.5 * 60 * 60 * 1000; // must match TZ_OFFSET

export const DEFAULT_REMINDER = {
  enabled: false,
  subject: "",
  message: "",
  sendEmail: true,
  sendSms: false,
  sendWhatsapp: false,
  remindAt: [""], // "yyyy-MM-ddTHH:mm"
  repeat: false,
  repeatEvery: "MONTHLY",
  startDate: "",
  endDate: "",
  daysBefore: "", // "7,3,0"
};

const parseDays = (value) =>
  String(value || "").split(",").map((v) => v.trim()).filter(Boolean);

export function validateReminder(r, { validUntil, isLifetime } = {}) {
  const errors = {};
  if (!r?.enabled) return errors;

  const until = isLifetime ? "" : String(validUntil || "").slice(0, 10);

  if (!r.subject?.trim()) errors.subject = "Subject is required.";
  else if (r.subject.trim().length > 255) errors.subject = "Maximum 255 characters.";
  if (!r.message?.trim()) errors.message = "Message is required.";
  if (!r.sendEmail && !r.sendSms && !r.sendWhatsapp)
    errors.channels = "Select at least one channel.";

  if (!r.startDate) errors.startDate = "Start date is required.";
  else if (until && r.startDate > until)
    errors.startDate = "Start date cannot be after the valid until date.";

  if (r.endDate) {
    if (until && r.endDate > until)
      errors.endDate = "End date cannot be after the valid until date.";
    else if (r.startDate && r.endDate < r.startDate)
      errors.endDate = "End date cannot be before the start date.";
  }

  const last = r.endDate || until;
  const outside = (r.remindAt || []).filter(Boolean).some((value) => {
    const day = value.slice(0, 10);
    return (r.startDate && day < r.startDate) || (last && day > last);
  });
  if (outside) errors.remindAt = "Reminder times must be between the start and end dates.";

  if (!isLifetime) {
    const days = parseDays(r.daysBefore);
    if (days.some((d) => !/^\d{1,4}$/.test(d)))
      errors.daysBefore = "Use numbers separated by commas, for example 7,3,0.";
    else if (days.length && !until)
      errors.daysBefore = "Select a valid until date first.";
  }

  return errors;
}

export function toReminderData(r, { isLifetime } = {}) {
  return {
    subject: r.subject.trim(),
    message: r.message.trim(),
    sendEmail: Boolean(r.sendEmail),
    sendSms: Boolean(r.sendSms),
    sendWhatsapp: Boolean(r.sendWhatsapp),
    remindAt: [...new Set((r.remindAt || []).filter(Boolean))]
      .sort()
      .map((v) => new Date(`${v}:00${TZ_OFFSET}`)),
    repeatEvery: r.repeat ? r.repeatEvery : null,
    startDate: new Date(r.startDate),
    endDate: r.endDate ? new Date(r.endDate) : null,
    daysBefore: isLifetime
      ? []
      : [...new Set(parseDays(r.daysBefore).map(Number))].sort((a, b) => b - a),
  };
}

// Database record -> form state (for the edit and new version dialogs).
export function fromReminderRecord(record) {
  if (!record || record.deletedAt) return { ...DEFAULT_REMINDER };
  const local = (d) => new Date(new Date(d).getTime() + OFFSET_MS).toISOString().slice(0, 16);
  const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

  return {
    enabled: true,
    subject: record.subject,
    message: record.message,
    sendEmail: record.sendEmail,
    sendSms: record.sendSms,
    sendWhatsapp: record.sendWhatsapp,
    remindAt: record.remindAt?.length ? record.remindAt.map(local) : [""],
    repeat: Boolean(record.repeatEvery),
    repeatEvery: record.repeatEvery || "MONTHLY",
    startDate: day(record.startDate),
    endDate: day(record.endDate),
    daysBefore: (record.daysBefore || []).join(","),
  };
}

// Server only: call inside a prisma.$transaction, once per version.
export async function saveReminder(tx, documentVersionId, reminder, version, userId) {
  if (!reminder?.enabled) {
    await tx.documentReminder.updateMany({
      where: { documentVersionId, deletedAt: null },
      data: { deletedAt: new Date(), updatedAt: new Date(), updateby: userId },
    });
    return;
  }

  const data = toReminderData(reminder, version);

  await tx.documentReminder.upsert({
    where: { documentVersionId },
    create: { ...data, documentVersionId, createby: userId },
    update: { ...data, deletedAt: null, updatedAt: new Date(), updateby: userId },
  });
}