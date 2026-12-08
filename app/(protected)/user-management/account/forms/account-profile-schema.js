
import { z } from "zod";

export const AccountProfileSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required")
    .max(50, "First name cannot exceed 50 characters"),

  lastName: z
    .string()
    .trim()
    .min(1, "Last name is required")
    .max(50, "Last name cannot exceed 50 characters"),

  country: z
    .string()
    .optional()
    .or(z.literal("")),

  email: z
    .string()
    .trim()
    .min(1, "Email address is required")
    .email("Please enter a valid email address")
    .max(255, "Email cannot exceed 255 characters"),

  avatarFile: z
    .custom(
      (file) =>
        file == null ||
        (typeof File !== "undefined" && file instanceof File),
      "Invalid avatar file"
    )
    .nullable()
    .optional()
    .refine(
      (file) => !file || file.size <= 1024 * 1024,
      {
        message: "Avatar file must be smaller than 1MB",
      }
    )
    .refine(
      (file) =>
        !file ||
        [
          "image/jpeg",
          "image/png",
          "image/gif",
          "image/webp",
        ].includes(file.type),
      {
        message: "Only JPG, PNG, GIF, or WEBP formats are allowed",
      }
    ),

  avatarAction: z
    .enum(["", "save", "remove"])
    .optional()
    .default(""),
});