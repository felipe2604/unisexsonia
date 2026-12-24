import { z } from "zod";

export const appointmentViewSchema = z.enum(["day", "week", "month"]);
export type AppointmentView = z.infer<typeof appointmentViewSchema>;
export const appointmentPreferenceSchema = z.strictObject({
  defaultView: appointmentViewSchema,
});
