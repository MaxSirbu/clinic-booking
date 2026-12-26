import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type {
  AdminServiceView,
  AdminSpecialistView,
  AppointmentChange,
  AppointmentView,
  BillView,
  BookingView,
  ClinicView,
  EmailView,
  FreeTimes,
  LedgerReport,
  PackageView,
  PatientCard,
  PatientList,
  PayrollRow,
  ProductView,
  ReportView,
  ReviewView,
  RoomView,
  ServiceView,
  SpecialistView,
  StockMove,
  TeamMember,
  TimeOffView,
  UserView,
  VisitHistory,
  WaitingView,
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

export type FreeTime = FreeTimes["times"][number];

export const useFreeTimes = (search: string, from: string, days: number) =>
  useQuery({
    queryKey: ["availability", search, from, days],
    queryFn: async () => (await api<FreeTimes>("GET", `${search}&from=${from}&days=${days}`)).times,
    // Other patients are booking at the same time.
    staleTime: 0,
  });

export const useChanges = (appointmentId: number) =>
  useQuery({
    queryKey: ["appointments", "changes", appointmentId],
    queryFn: () => api<AppointmentChange[]>("GET", `/appointments/${appointmentId}/changes`),
  });

export const usePatients = (search: string, tag: string, offset: number) =>
  useQuery({
    queryKey: ["patients", "list", search, tag, offset],
    queryFn: () => {
      const query = new URLSearchParams({ search, offset: String(offset) });
      if (tag) query.set("tag", tag);
      return api<PatientList>("GET", `/admin/patients?${query}`);
    },
    placeholderData: (previous) => previous,
  });

export const usePatient = (id: string) =>
  useQuery({
    queryKey: ["patients", id],
    queryFn: () => api<PatientCard>("GET", `/admin/patients/${id}`),
  });

export const useVisitHistory = (appointmentId: number) =>
  useQuery({
    queryKey: ["patients", "history", appointmentId],
    queryFn: () => api<VisitHistory>("GET", `/appointments/${appointmentId}/patient`),
  });

export const useBill = (appointmentId: number) =>
  useQuery({
    queryKey: ["money", "bill", appointmentId],
    queryFn: () => api<BillView>("GET", `/appointments/${appointmentId}/bill`),
  });

export const usePackages = () =>
  useQuery({
    queryKey: ["money", "packages"],
    queryFn: () => api<PackageView[]>("GET", "/admin/packages"),
  });

export const useLedger = ({ from, to }: { from: string; to: string }) =>
  useQuery({
    queryKey: ["money", "ledger", from, to],
    queryFn: () => api<LedgerReport>("GET", `/admin/ledger?from=${from}&to=${to}`),
    placeholderData: (previous) => previous,
  });

export const usePayroll = (until: string) =>
  useQuery({
    queryKey: ["money", "payroll", until],
    queryFn: () => api<PayrollRow[]>("GET", `/admin/payroll?until=${until}`),
    placeholderData: (previous) => previous,
  });

export const useReport = ({ from, to }: { from: string; to: string }) =>
  useQuery({
    queryKey: ["money", "report", from, to],
    queryFn: () => api<ReportView>("GET", `/admin/report?from=${from}&to=${to}`),
    placeholderData: (previous) => previous,
  });

export const useReviews = () =>
  useQuery({
    queryKey: ["reviews"],
    queryFn: () => api<ReviewView[]>("GET", "/admin/reviews"),
  });

export const useProducts = () =>
  useQuery({
    queryKey: ["products"],
    queryFn: () => api<ProductView[]>("GET", "/admin/products"),
  });

export const useStockMoves = (productId: number) =>
  useQuery({
    queryKey: ["products", productId],
    queryFn: () => api<StockMove[]>("GET", `/admin/products/${productId}/moves`),
  });

export const useTeam = () =>
  useQuery({
    queryKey: ["team"],
    queryFn: () => api<TeamMember[]>("GET", "/admin/team"),
  });

export const useWaitingList = () =>
  useQuery({
    queryKey: ["waiting-list"],
    queryFn: () => api<WaitingView[]>("GET", "/admin/waiting-list"),
  });

export const useRooms = () =>
  useQuery({
    queryKey: ["admin", "rooms"],
    queryFn: () => api<RoomView[]>("GET", "/admin/rooms"),
  });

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
    queryFn: () => api<AdminServiceView[]>("GET", "/admin/services"),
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
