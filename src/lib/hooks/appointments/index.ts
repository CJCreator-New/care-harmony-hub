// Appointment domain hooks - centralized exports
// Using wildcard exports to automatically include all exports from each hook file
export * from './useAppointments';
export * from './useAppointmentRequests';
export * from './useBooking';
export * from './useDoctorAvailability';
export type { FreeTime } from './freeTimes';
export { EDITS_SLOTS, noticeText, type PatientNotice } from './appointmentEffects';
