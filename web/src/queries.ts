import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type {
  AdminSpecialistView,
  AppointmentView,
  BookingView,
  ClinicView,
  EmailView,
  ServiceView,
  SpecialistView,
  TimeOffView,
  UserView,
} from "../../server/src/schemas.ts";
import { api } from "./api.ts";
import { showByDefault } from "./language.ts";

const clinicQuery = queryOptions({
  queryKey: ["clinic"],
  queryFn: async () => {
    const clinic = await api<ClinicView>("GET", "/clinic");
    showByDefault(clinic.language);
    return clinic;
  },
  staleTime: Number.POSITIVE_INFINITY,
});

/** The signed-in user, or null for a visitor. */
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: () => api<UserView | null>("GET", "/auth/me"),
  staleTime: 60_000,
});

// Every page needs these two, so the app waits for them once, at the start.
export const useClinic = () => useSuspenseQuery(clinicQuery).data;
export const useMe = () => useSuspenseQuery(meQuery).data;

export const useServices = () =>
  useQuery({ queryKey: ["services"], queryFn: () => api<ServiceView[]>("GET", "/services") });

export const useSpecialists = () =>
  useQuery({
    queryKey: ["specialists"],
    queryFn: () => api<SpecialistView[]>("GET", "/specialists"),
  });

export function useAvailability(choice: {
  serviceId: number | null;
  specialistId: number | null;
  from: string;
  days: number;
}) {
  const { serviceId, specialistId, from, days } = choice;
  return useQuery({
    queryKey: ["availability", serviceId, specialistId, from, days],
    queryFn: async () => {
      const query = `serviceId=${serviceId}&specialistId=${specialistId}&from=${from}&days=${days}`;
      return (await api<{ starts: string[] }>("GET", `/availability?${query}`)).starts;
    },
    enabled: serviceId !== null && specialistId !== null,
    // Other patients are booking at the same time.
    staleTime: 0,
  });
}

export const useAppointment = (id: string) =>
  useQuery({
    queryKey: ["appointments", id],
    queryFn: () => api<AppointmentView>("GET", `/appointments/${id}`),
  });

/** The patient's side of an appointment, opened with the key from the link. */
export const useBooking = (key: string) =>
  useQuery({
    queryKey: ["bookings", key],
    queryFn: () => api<BookingView>("GET", `/bookings/${key}`),
    // Stripe confirms a payment a few seconds after the patient returns to this page.
    refetchInterval: (query) => (query.state.data?.status === "awaiting_payment" ? 3_000 : false),
  });

export const useAgenda = (from: string, days: number) =>
  useQuery({
    queryKey: ["appointments", "agenda", from, days],
    queryFn: () => api<AppointmentView[]>("GET", `/agenda?from=${from}&days=${days}`),
  });

export const useAdminServices = () =>
  useQuery({
    queryKey: ["admin", "services"],
    queryFn: () => api<ServiceView[]>("GET", "/admin/services"),
  });

export const useAdminSpecialists = () =>
  useQuery({
    queryKey: ["admin", "specialists"],
    queryFn: () => api<AdminSpecialistView[]>("GET", "/admin/specialists"),
  });

export const useTimeOff = (specialistId: number) =>
  useQuery({
    queryKey: ["admin", "time-off", specialistId],
    queryFn: () => api<TimeOffView[]>("GET", `/admin/specialists/${specialistId}/time-off`),
  });

export const useEmails = () =>
  useQuery({
    queryKey: ["admin", "emails"],
    queryFn: () => api<{ canSend: boolean; emails: EmailView[] }>("GET", "/admin/emails"),
  });

export const useRefunds = () =>
  useQuery({
    queryKey: ["appointments", "refunds"],
    queryFn: () => api<AppointmentView[]>("GET", "/admin/refunds"),
  });
