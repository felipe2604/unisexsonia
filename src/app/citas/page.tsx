"use client";

import { AppShell } from "@/components/app-shell";
import { OpenOperations } from "@/components/open-operations";
import { useToast } from "@/components/toast-provider";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { Suspense, type FormEvent, type KeyboardEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AppointmentStatus } from "@/lib/validation/appointment";
import { APPOINTMENTS_CHANGED_EVENT } from "@/lib/appointment-notifications";
import { appointmentViewSchema, type AppointmentView } from "@/lib/validation/appointment-preference";
import { addDays, dateKey, getRange, monthGrid, moveCalendarDate, startOfDay, startOfWeek } from "./calendar";

type Client = { id: string; firstName: string; lastName: string | null };
type Service = { id: string; name: string; durationMinutes: number | null };
type Appointment = {
  id: string;
  clientId: string;
  serviceId: string;
  operationId: string | null;
  operationStatus: "ABIERTA" | "PENDIENTE_COBRO" | "COBRADA" | "CANCELADA" | null;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  notes: string | null;
  clientFirstName: string;
  clientLastName: string | null;
  serviceName: string;
};
type Conflict = {
  clientName: string;
  clientLastName: string | null;
  serviceName: string;
  startsAt: string;
  endsAt: string;
};
type FormValues = {
  clientId: string;
  serviceId: string;
  startsAt: string;
  durationMinutes: number;
  notes: string;
};
type SearchOption = { id: string; label: string };

const initialForm: FormValues = {
  clientId: "",
  serviceId: "",
  startsAt: "",
  durationMinutes: 30,
  notes: "",
};

const dayFormatter = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const shortDayFormatter = new Intl.DateTimeFormat("es-ES", {
  weekday: "short",
  day: "numeric",
});
const timeFormatter = new Intl.DateTimeFormat("es-ES", {
  hour: "2-digit",
  minute: "2-digit",
});
const monthFormatter = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" });

export default function AppointmentsPage() {
  const toast = useToast();
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [view, setView] = useState<AppointmentView>("week");
  const [defaultView, setDefaultView] = useState<AppointmentView>("week");
  const [preferenceReady, setPreferenceReady] = useState(false);
  const [preferenceSaving, setPreferenceSaving] = useState(false);
  const [preferenceError, setPreferenceError] = useState("");
  const viewChanged = useRef(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [form, setForm] = useState<FormValues>(initialForm);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [loading, setLoading] = useState(true);
  const [agendaAvailable, setAgendaAvailable] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [operationBusy, setOperationBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [operationRevision, setOperationRevision] = useState(0);
  const [operationPanel, setOperationPanel] = useState<{ id: string; serviceId: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("operaciones") || params.has("operacion")) {
      setOperationPanel({ id: params.get("operacion") ?? "", serviceId: "" });
      window.history.replaceState({}, "", "/citas");
    }
  }, []);

  useEffect(() => {
    if (operationPanel) document.getElementById("operaciones")?.scrollIntoView();
  }, [operationPanel]);

  const selectedAppointment = useMemo(
    () => appointments.find((appointment) => appointment.id === selectedAppointmentId) ?? null,
    [appointments, selectedAppointmentId],
  );
  const dayAppointments = useMemo(
    () => appointments.filter((appointment) => dateKey(new Date(appointment.startsAt)) === dateKey(selectedDate)),
    [appointments, selectedDate],
  );
  const clientOptions = useMemo(() => {
    const options = clients.map((client) => ({
      id: client.id,
      label: `${client.firstName} ${client.lastName ?? ""}`.trim(),
    }));
    if (editing && !options.some((option) => option.id === editing.clientId)) {
      options.unshift({
        id: editing.clientId,
        label: `${editing.clientFirstName} ${editing.clientLastName ?? ""}`.trim(),
      });
    }
    return options;
  }, [clients, editing]);
  const serviceOptions = useMemo(() => {
    const options = services.map((service) => ({ id: service.id, label: service.name }));
    if (editing && !options.some((option) => option.id === editing.serviceId)) {
      options.unshift({ id: editing.serviceId, label: editing.serviceName });
    }
    return options;
  }, [editing, services]);

  const loadAppointments = useCallback(async (signal?: AbortSignal, targetDate = selectedDate) => {
    const range = getRange(targetDate, view);
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/appointments?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`,
        { signal },
      );
      if (response.status === 503) {
        const result = await readJson(response);
        setAppointments([]);
        setAgendaAvailable(false);
        setError(errorMessage(result, "La agenda no está disponible."));
        return;
      }
      const result = await readResponse<{ appointments: Appointment[] }>(response);
      setAgendaAvailable(true);
      setAppointments(result.appointments);
      setSelectedAppointmentId((current) =>
        result.appointments.some((appointment: Appointment) => appointment.id === current) ? current : null,
      );
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar las citas.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [selectedDate, view]);

  useEffect(() => {
    const controller = new AbortController();
    void loadAppointments(controller.signal);
    return () => controller.abort();
  }, [loadAppointments]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/appointments/preferences", { signal: controller.signal })
      .then((response) => readResponse<{ defaultView: unknown }>(response))
      .then((result) => {
        const parsed = appointmentViewSchema.safeParse(result.defaultView);
        if (!parsed.success) throw new Error("La preferencia de agenda no es válida.");
        setDefaultView(parsed.data);
        if (!viewChanged.current) setView(parsed.data);
        setPreferenceReady(true);
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setPreferenceError(reason instanceof Error ? reason.message : "No se pudo cargar la vista predeterminada.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      fetch("/api/clients", { signal: controller.signal }).then((response) =>
        readResponse<{ clients: Client[] }>(response),
      ),
      fetch("/api/services", { signal: controller.signal }).then((response) =>
        readResponse<{ services: Service[] }>(response),
      ),
    ]).then(([clientResult, serviceResult]) => {
      setClients(clientResult.clients);
      setServices(serviceResult.services);
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar clientes y servicios.");
    });
    return () => controller.abort();
  }, []);

  const startCreate = useCallback((date: Date) => {
    setEditing(null);
    setForm({
      ...initialForm,
      clientId: "",
      serviceId: "",
      startsAt: defaultStart(date),
      durationMinutes: 30,
    });
    setConflicts([]);
    setError("");
    setFormOpen(true);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("nueva") === "1") {
      startCreate(selectedDate);
      window.history.replaceState({}, "", "/citas");
    }
  }, [selectedDate, startCreate]);

  const startEdit = useCallback((appointment: Appointment) => {
    setEditing(appointment);
    setForm({
      clientId: appointment.clientId,
      serviceId: appointment.serviceId,
      startsAt: toLocalDateTimeInput(appointment.startsAt),
      durationMinutes: appointment.durationMinutes,
      notes: appointment.notes ?? "",
    });
    setConflicts([]);
    setError("");
    setFormOpen(true);
  }, []);

  const openNotificationAppointment = useCallback((appointment: Appointment) => {
    setSelectedDate(startOfDay(new Date(appointment.startsAt)));
    setSelectedAppointmentId(appointment.id);
    startEdit(appointment);
  }, [startEdit]);

  const hasUnsavedChanges = !!editing && (
    form.clientId !== editing.clientId ||
    form.serviceId !== editing.serviceId ||
    form.startsAt !== toLocalDateTimeInput(editing.startsAt) ||
    form.durationMinutes !== editing.durationMinutes ||
    form.notes !== (editing.notes ?? "")
  );

  function moveDate(amount: number) {
    setSelectedDate((current) => moveCalendarDate(current, view, amount));
    setSelectedAppointmentId(null);
  }

  async function saveDefaultView(nextView: AppointmentView) {
    setPreferenceSaving(true);
    setPreferenceError("");
    try {
      const response = await fetch("/api/appointments/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultView: nextView }),
      });
      await readResponse(response);
      setDefaultView(nextView);
      toast.success("Vista predeterminada guardada.");
    } catch (reason) {
      setPreferenceError(reason instanceof Error ? reason.message : "No se pudo guardar la vista predeterminada.");
    } finally {
      setPreferenceSaving(false);
    }
  }

  function selectDate(date: Date) {
    setSelectedDate(startOfDay(date));
    setSelectedAppointmentId(null);
  }

  async function saveAppointment(event: FormEvent<HTMLFormElement> | undefined, confirmOverlap = false) {
    event?.preventDefault();
    if (!form.startsAt || !form.clientId || !form.serviceId) {
      setError("Selecciona cliente, servicio y fecha y hora.");
      return;
    }

    setSaving(true);
    setError("");
    setConflicts([]);
    const payload = {
      clientId: form.clientId,
      serviceId: form.serviceId,
      startsAt: new Date(form.startsAt).toISOString(),
      durationMinutes: Number(form.durationMinutes),
      notes: form.notes,
      confirmOverlap,
    };

    try {
      const response = await fetch(editing ? `/api/appointments/${editing.id}` : "/api/appointments", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await readJson(response);
      if (response.status === 409 && Array.isArray(result.conflicts)) {
        if (!result.conflicts.every(isConflict)) {
          throw new Error("El servidor devolvió datos de solapamiento no válidos.");
        }
        setConflicts(result.conflicts);
        return;
      }
      if (!response.ok) throw new Error(errorMessage(result, `Error del servidor (${response.status}).`));

      if (!isRecord(result.appointment) || typeof result.appointment.id !== "string") {
        throw new Error("El servidor no devolvió la cita guardada.");
      }
      const savedStart = new Date(payload.startsAt);
      setSelectedDate(startOfDay(savedStart));
      setSelectedAppointmentId(result.appointment.id);
      setFormOpen(false);
      setEditing(null);
      window.dispatchEvent(new Event(APPOINTMENTS_CHANGED_EVENT));
      toast.success(result.hasOverlap === true
        ? "Cita guardada con solapamiento confirmado."
        : editing ? "Cita actualizada." : "Cita agendada.");
      await loadAppointments(undefined, savedStart);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar la cita.");
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(appointment: Appointment, status: "CONFIRMADA" | "COMPLETADA" | "CANCELADA") {
    if (status === "CANCELADA" && !window.confirm(`¿Cancelar la cita de ${appointment.clientFirstName}?`)) return;
    setError("");
    setStatusBusy(true);
    try {
      const response = await fetch(`/api/appointments/${appointment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(errorMessage(result, `Error del servidor (${response.status}).`));
      window.dispatchEvent(new Event(APPOINTMENTS_CHANGED_EVENT));
      toast.success(status === "CANCELADA" ? "Cita cancelada." : status === "COMPLETADA" ? "Cita marcada como realizada." : "Cita confirmada con el servicio en la operación.");
      if (status === "CONFIRMADA" && operationPanel && (!operationPanel.id || operationPanel.id === appointment.operationId)) {
        if (operationPanel.id && isRecord(result.appointment) && typeof result.appointment.operationId === "string" && result.appointment.operationId !== operationPanel.id) {
          setOperationPanel({ id: result.appointment.operationId, serviceId: "" });
        } else {
          setOperationRevision((revision) => revision + 1);
        }
      }
      await loadAppointments();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo actualizar la cita.");
      return false;
    } finally {
      setStatusBusy(false);
    }
  }

  async function openAppointmentOperation(appointment: Appointment) {
    setOperationBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/appointments/${appointment.id}/operation`, { method: "POST" });
      const result = await readJson(response);
      if (!response.ok) throw new Error(errorMessage(result, "No se pudo abrir la operación."));
      if (!isRecord(result.operation) || typeof result.operation.id !== "string") {
        throw new Error("El servidor no devolvió la operación.");
      }
      setOperationPanel({ id: result.operation.id, serviceId: response.status === 201 ? appointment.serviceId : "" });
      if (response.status === 201) toast.success("Operación abierta. Añade los servicios y productos realizados.");
      window.dispatchEvent(new Event(APPOINTMENTS_CHANGED_EVENT));
      await loadAppointments();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo abrir la operación.");
      return false;
    } finally {
      setOperationBusy(false);
    }
  }

  const title = view === "month" ? monthFormatter.format(selectedDate) : view === "day"
    ? dayFormatter.format(selectedDate)
    : `${shortDayFormatter.format(startOfWeek(selectedDate))} — ${dayFormatter.format(addDays(startOfWeek(selectedDate), 6))}`;

  return (
    <AppShell>
      <Suspense fallback={null}>
        <OpenNotificationAppointment onOpen={openNotificationAppointment} onError={setError} />
      </Suspense>
      <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 salon:px-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <h1 className="text-headline-lg text-ink">Agenda</h1>
              <p className="mt-1 text-body-sm capitalize text-muted">{title}</p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-full border border-rule bg-paper-2 p-1">
              <button type="button" aria-label="Fecha anterior" onClick={() => moveDate(-1)} className="grid h-9 w-9 place-items-center rounded-full text-ink hover:bg-surface">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => selectDate(new Date())} className="rounded-full bg-surface px-3 py-1.5 text-label-sm text-ink shadow-sm">
                Hoy
              </button>
              <button type="button" aria-label="Fecha siguiente" onClick={() => moveDate(1)} className="grid h-9 w-9 place-items-center rounded-full text-ink hover:bg-surface">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <label className="sr-only" htmlFor="agenda-date">Ir a una fecha</label>
            <input
              id="agenda-date"
              type="date"
              value={dateKey(selectedDate)}
              onChange={(event) => {
                if (event.target.value) selectDate(new Date(`${event.target.value}T12:00:00`));
              }}
              className="min-h-10 rounded-full border border-rule bg-surface px-3 text-body-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div role="tablist" aria-label="Vista de agenda" className="inline-flex items-center gap-1 rounded-full border border-rule bg-paper-2 p-1">
              <button
                type="button"
                role="tab"
                aria-selected={view === "day"}
                onClick={() => { viewChanged.current = true; setView("day"); }}
                className={`rounded-full px-4 py-2 text-label-sm transition-colors ${view === "day" ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              >
                Día
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === "week"}
                onClick={() => { viewChanged.current = true; setView("week"); }}
                className={`rounded-full px-4 py-2 text-label-sm transition-colors ${view === "week" ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              >
                Semana
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === "month"}
                onClick={() => { viewChanged.current = true; setView("month"); }}
                className={`rounded-full px-4 py-2 text-label-sm transition-colors ${view === "month" ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              >
                Mes
              </button>
            </div>
            <label className="flex items-center gap-2 text-body-sm text-muted">
              Vista predeterminada
              <select value={defaultView} disabled={!preferenceReady || preferenceSaving} onChange={(event) => {
                const parsed = appointmentViewSchema.safeParse(event.target.value);
                if (parsed.success) void saveDefaultView(parsed.data);
              }} className="min-h-10 rounded-full border border-rule bg-surface px-3 text-ink disabled:opacity-50">
                <option value="day">Día</option>
                <option value="week">Semana</option>
                <option value="month">Mes</option>
              </select>
            </label>
            <button type="button" disabled={!agendaAvailable} onClick={() => startCreate(selectedDate)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-olive px-5 text-label-lg text-accent-ink shadow-sm transition-colors hover:bg-olive/90 disabled:cursor-not-allowed disabled:opacity-50">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nueva cita
            </button>
            <button type="button" onClick={() => setOperationPanel({ id: "", serviceId: "" })} className="min-h-11 rounded-full border border-rule bg-surface px-5 text-label-lg text-ink hover:bg-paper-2">
              Operaciones en curso
            </button>
          </div>
        </div>

        {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-body-sm text-red-800">{error}</p>}
        {preferenceError && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-body-sm text-red-800">Vista predeterminada: {preferenceError}</p>}

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <section aria-label={view === "day" ? "Citas del día" : view === "week" ? "Citas de la semana" : "Citas del mes"} className="min-w-0 overflow-hidden rounded-lg border border-rule bg-surface shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-olive" aria-hidden="true" />
                <h2 className="text-title-md text-ink">{view === "day" ? "Citas del día" : view === "week" ? "Semana" : "Mes"}</h2>
              </div>
              <p className="text-body-sm text-muted">
                {view === "day" ? `${dayAppointments.length} ${dayAppointments.length === 1 ? "cita" : "citas"}` : `${appointments.length} ${appointments.length === 1 ? "cita" : "citas"}`}
              </p>
            </div>
            {loading ? (
              <p role="status" className="px-5 py-10 text-center text-body-sm text-muted">Cargando agenda…</p>
            ) : view === "day" ? (
              <DayAgenda
                date={selectedDate}
                appointments={dayAppointments}
                selectedId={selectedAppointmentId}
                canCreate={agendaAvailable}
                onSelect={(appointment) => setSelectedAppointmentId(appointment.id)}
                onCreate={() => startCreate(selectedDate)}
              />
            ) : view === "week" ? (
              <WeekAgenda
                date={selectedDate}
                appointments={appointments}
                selectedId={selectedAppointmentId}
                canCreate={agendaAvailable}
                onSelect={(date, appointment) => {
                  setSelectedDate(date);
                  setSelectedAppointmentId(appointment.id);
                }}
                onCreate={(date) => startCreate(date)}
              />
            ) : (
              <MonthAgenda
                date={selectedDate}
                appointments={appointments}
                selectedId={selectedAppointmentId}
                canCreate={agendaAvailable}
                onSelect={(date, appointment) => {
                  setSelectedDate(date);
                  setSelectedAppointmentId(appointment.id);
                }}
                onCreate={startCreate}
              />
            )}
          </section>

          <aside aria-label="Detalle de la cita seleccionada" className="rounded-lg border border-rule bg-surface p-5 shadow-sm">
            {selectedAppointment ? (
              <AppointmentDetails
                appointment={selectedAppointment}
                onEdit={() => startEdit(selectedAppointment)}
                onStatusChange={(status) => void updateStatus(selectedAppointment, status)}
                onOperation={() => void openAppointmentOperation(selectedAppointment)}
                operationBusy={operationBusy}
                statusBusy={statusBusy}
              />
            ) : (
              <div className="py-2">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-paper-2 text-olive">
                  <CalendarDays className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="text-title-md text-ink">Detalle de cita</h2>
                <p className="mt-2 text-body-sm text-muted">
                  Selecciona una cita para ver sus datos o crea una nueva para {dayFormatter.format(selectedDate)}.
                </p>
                <button type="button" disabled={!agendaAvailable} onClick={() => startCreate(selectedDate)} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-full bg-olive px-4 text-label-sm text-accent-ink hover:bg-olive/90 disabled:cursor-not-allowed disabled:opacity-50">
                  <Plus className="h-4 w-4" /> Agendar cita
                </button>
              </div>
            )}
          </aside>
        </div>
        {operationPanel && (
          <OpenOperations
            key={`${operationPanel.id}:${operationPanel.serviceId}:${operationRevision}`}
            initialOperationId={operationPanel.id}
            initialServiceId={operationPanel.serviceId}
            onOperationsChanged={() => {
              window.dispatchEvent(new Event(APPOINTMENTS_CHANGED_EVENT));
              void loadAppointments();
            }}
          />
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/25 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="appointment-form-title" className="my-auto max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-lg border border-rule bg-surface p-5 shadow-xl sm:p-7">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-label-sm uppercase tracking-wide text-olive">{editing ? "Modificar reserva" : "Agenda del salón"}</p>
                <h2 id="appointment-form-title" className="mt-1 text-headline-md text-ink">{editing ? "Editar cita" : "Nueva cita"}</h2>
              </div>
              <button type="button" onClick={() => setFormOpen(false)} aria-label="Cerrar formulario" className="grid h-9 w-9 place-items-center rounded-full bg-paper-2 text-muted hover:bg-paper-3">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(event) => void saveAppointment(event)} className="grid gap-4">
              <SearchablePicker
                label="Cliente"
                placeholder="Escribe el nombre del cliente"
                options={clientOptions}
                value={form.clientId}
                onChange={(clientId) => {
                  setForm((current) => ({ ...current, clientId }));
                  setConflicts([]);
                }}
              />
              <SearchablePicker
                label="Servicio"
                placeholder="Escribe el nombre del servicio"
                options={serviceOptions}
                value={form.serviceId}
                onChange={(serviceId) => {
                  const service = services.find((item) => item.id === serviceId);
                  setForm((current) => ({
                    ...current,
                    serviceId,
                    ...(serviceId ? { durationMinutes: service ? service.durationMinutes ?? 30 : current.durationMinutes } : {}),
                  }));
                  setConflicts([]);
                }}
              />
              {editing?.operationId && form.serviceId && form.serviceId !== editing.serviceId && (
                <p role="alert" className="text-body-sm text-on-warning-container">
                  Cambiar el servicio de la cita no modifica la operación vinculada. Revisa sus líneas para evitar importes incorrectos.
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-[1fr_150px]">
                <label className="grid gap-1.5 text-label-lg text-ink">
                  Fecha y hora *
                  <input required type="datetime-local" value={form.startsAt} onChange={(event) => {
                    setForm({ ...form, startsAt: event.target.value });
                    setConflicts([]);
                  }} className="min-h-11 w-full rounded-md border border-rule px-3 text-body-md" />
                </label>
                <label className="grid gap-1.5 text-label-lg text-ink">
                  Duración (min) *
                  <input required type="number" min="1" max="1440" value={form.durationMinutes} onChange={(event) => {
                    setForm({ ...form, durationMinutes: Number(event.target.value) });
                    setConflicts([]);
                  }} className="min-h-11 w-full rounded-md border border-rule px-3 text-body-md" />
                </label>
              </div>
              <label className="grid gap-1.5 text-label-lg text-ink">
                Notas
                <textarea rows={3} maxLength={2000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} className="w-full rounded-md border border-rule px-3 py-2 text-body-md" />
              </label>

              {conflicts.length > 0 && (
                <div role="alert" className="rounded-lg border border-warning/30 bg-warning-container p-4 text-body-sm text-on-warning-container">
                  <p className="font-semibold">Hay citas que se solapan con este horario.</p>
                  <ul className="mt-2 list-inside list-disc">
                    {conflicts.map((conflict, index) => (
                      <li key={`${conflict.startsAt}-${index}`}>
                        {timeFormatter.format(new Date(conflict.startsAt))} · {conflict.clientName} {conflict.clientLastName ?? ""} — {conflict.serviceName}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2">Puedes guardar igualmente si confirmas el solapamiento.</p>
                </div>
              )}
              {error && <p role="alert" className="text-body-sm text-red-700">{error}</p>}
              {editing && (
                <div className="grid gap-2 border-t border-rule pt-4">
                  {hasUnsavedChanges && <p className="text-body-sm text-muted">Guarda o descarta los cambios antes de gestionar la operación.</p>}
                  {editing.status === "PROGRAMADA" ? (
                    <button type="button" disabled={hasUnsavedChanges || statusBusy || operationBusy || saving} onClick={() => void updateStatus(editing, "CONFIRMADA").then((success) => {
                      if (success) { setFormOpen(false); setEditing(null); }
                    })} className="min-h-11 rounded-full bg-olive px-5 text-label-lg text-accent-ink disabled:opacity-50">
                      Confirmar cita y preparar operación
                    </button>
                  ) : !editing.operationId || editing.operationStatus === "CANCELADA" ? (
                    <button type="button" disabled={hasUnsavedChanges || statusBusy || operationBusy || saving} onClick={() => void updateStatus(editing, "CONFIRMADA").then((success) => {
                      if (success) { setFormOpen(false); setEditing(null); }
                    })} className="min-h-11 rounded-full bg-olive px-5 text-label-lg text-accent-ink disabled:opacity-50">
                      Crear operación con el servicio
                    </button>
                  ) : editing.operationStatus === "COBRADA" ? (
                    <p className="text-body-sm text-muted">La operación está cobrada y no se pueden modificar sus líneas.</p>
                  ) : (
                    <button type="button" disabled={hasUnsavedChanges || statusBusy || operationBusy || saving} onClick={() => void openAppointmentOperation(editing).then((success) => {
                      if (success) { setFormOpen(false); setEditing(null); }
                    })} className="min-h-11 rounded-full bg-olive px-5 text-label-lg text-accent-ink disabled:opacity-50">
                      Revisar operación y servicios
                    </button>
                  )}
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2 border-t border-rule pt-4">
                <button type="button" onClick={() => setFormOpen(false)} className="min-h-11 rounded-full border border-rule px-5 text-label-lg text-ink hover:bg-paper-2">Cancelar</button>
                {conflicts.length > 0 ? (
                  <button type="button" disabled={saving} onClick={() => void saveAppointment(undefined, true)} className="min-h-11 rounded-full bg-olive px-5 text-label-lg text-accent-ink disabled:opacity-60">
                    {saving ? "Guardando…" : "Guardar igualmente"}
                  </button>
                ) : (
                  <button type="submit" disabled={saving || !agendaAvailable || !clients.length || !services.length} className="min-h-11 rounded-full bg-olive px-5 text-label-lg text-accent-ink disabled:opacity-60">
                    {saving ? "Guardando…" : editing ? "Guardar cambios" : "Agendar cita"}
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}

function OpenNotificationAppointment({ onOpen, onError }: {
  onOpen: (appointment: Appointment) => void;
  onError: (message: string) => void;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const query = searchParams.toString();
  const id = searchParams.get("editar");

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/appointments/${encodeURIComponent(id)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await readResponse<{ appointment: Appointment }>(response);
        if (controller.signal.aborted) return;
        if (!["PROGRAMADA", "CONFIRMADA"].includes(result.appointment.status)) {
          throw new Error("La cita ya está cerrada y no se puede editar.");
        }
        onOpen(result.appointment);
      } catch (reason) {
        if (controller.signal.aborted) return;
        onError(reason instanceof Error ? reason.message : "No se pudo abrir la cita.");
      } finally {
        if (!controller.signal.aborted) {
          const remaining = new URLSearchParams(query);
          remaining.delete("editar");
          const suffix = remaining.toString();
          router.replace(suffix ? `/citas?${suffix}` : "/citas", { scroll: false });
        }
      }
    })();
    return () => controller.abort();
  }, [id, onError, onOpen, query, router]);

  return null;
}

function SearchablePicker({
  label,
  placeholder,
  options,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  options: SearchOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const inputId = useId();
  const listId = `${inputId}-options`;
  const selectedLabel = options.find((option) => option.id === value)?.label;
  const [query, setQuery] = useState(selectedLabel ?? "");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const matches = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    return options.filter((option) => normalizeSearch(option.label).includes(normalizedQuery));
  }, [options, query]);
  const visibleOptions = matches.slice(0, 20);

  useEffect(() => {
    if (selectedLabel !== undefined) setQuery(selectedLabel);
  }, [selectedLabel]);

  function choose(option: SearchOption) {
    setQuery(option.label);
    onChange(option.id);
    setOpen(false);
    setActiveIndex(-1);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (event.key === "ArrowDown" && visibleOptions.length) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => index < 0 ? 0 : Math.min(index + 1, visibleOptions.length - 1));
      return;
    }
    if (event.key === "ArrowUp" && visibleOptions.length) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => index < 0 ? visibleOptions.length - 1 : Math.max(index - 1, 0));
      return;
    }
    if (event.key === "Enter" && open && visibleOptions.length) {
      event.preventDefault();
      choose(visibleOptions[activeIndex < 0 ? 0 : activeIndex]);
    }
  }

  return (
    <div className="relative grid gap-1.5">
      <label htmlFor={inputId} className="text-label-lg text-ink">{label} *</label>
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-required="true"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
        autoComplete="off"
        value={query}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          setActiveIndex(0);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActiveIndex(0);
          if (value) onChange("");
        }}
        className="min-h-11 w-full rounded-md border border-rule px-3 text-body-md"
      />
      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-md border border-rule bg-surface shadow-lg">
          {visibleOptions.length ? (
            <div id={listId} role="listbox" aria-label={label} className="py-1">
              {visibleOptions.map((option, index) => (
                <div
                  id={`${listId}-${index}`}
                  key={option.id}
                  role="option"
                  aria-selected={value === option.id}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                  className={`cursor-pointer px-3 py-2 text-sm text-ink hover:bg-paper-2 ${activeIndex === index ? "bg-paper-2" : ""}`}
                >
                  {option.label}
                </div>
              ))}
            </div>
          ) : (
            <p role="status" className="px-3 py-2 text-sm text-muted">No se encontraron coincidencias.</p>
          )}
          {matches.length > visibleOptions.length && (
            <p className="border-t border-rule px-3 py-2 text-xs text-muted">Mostrando 20 resultados; escribe para afinar la búsqueda.</p>
          )}
        </div>
      )}
    </div>
  );
}

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
}

function DayAgenda({
  date,
  appointments,
  selectedId,
  canCreate,
  onSelect,
  onCreate,
}: {
  date: Date;
  appointments: Appointment[];
  selectedId: string | null;
  canCreate: boolean;
  onSelect: (appointment: Appointment) => void;
  onCreate: () => void;
}) {
  if (appointments.length === 0) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center px-5 py-10 text-center">
        <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-paper-2 text-olive">
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="text-title-md text-ink">No hay citas para este día</p>
        <p className="mt-1 max-w-sm text-body-sm text-muted">Agenda una cita y la verás aquí junto con cualquier solapamiento horario.</p>
        <button type="button" disabled={!canCreate} onClick={onCreate} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-olive px-4 text-label-sm text-accent-ink hover:bg-olive/90 disabled:cursor-not-allowed disabled:opacity-50">
          <Plus className="h-4 w-4" /> Nueva cita
        </button>
        <span className="sr-only">{dayFormatter.format(date)}</span>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-rule">
      {appointments.map((appointment) => (
        <li key={appointment.id}>
          <AppointmentCard appointment={appointment} selected={selectedId === appointment.id} onClick={() => onSelect(appointment)} />
        </li>
      ))}
    </ul>
  );
}

function WeekAgenda({
  date,
  appointments,
  selectedId,
  canCreate,
  onSelect,
  onCreate,
}: {
  date: Date;
  appointments: Appointment[];
  selectedId: string | null;
  canCreate: boolean;
  onSelect: (date: Date, appointment: Appointment) => void;
  onCreate: (date: Date) => void;
}) {
  const start = startOfWeek(date);
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(start, index));

  return (
    <div className="grid divide-y divide-rule sm:grid-cols-2 sm:divide-y-0 salon:grid-cols-4 xl:grid-cols-7">
      {weekDays.map((day) => {
        const key = dateKey(day);
        const dailyAppointments = appointments.filter(
          (appointment) => dateKey(new Date(appointment.startsAt)) === key,
        );
        const isCurrentDay = key === dateKey(new Date());
        return (
          <section key={key} className="min-h-48 border-rule sm:border-b salon:border-r salon:last:border-r-0">
            <button type="button" disabled={!canCreate} onClick={() => onCreate(day)} className="flex min-h-14 w-full items-center justify-between gap-2 border-b border-rule bg-paper-2 px-3 text-left hover:bg-paper-3 disabled:cursor-not-allowed">
              <span className="text-label-sm capitalize text-muted">{shortDayFormatter.format(day)}</span>
              <span className={`grid h-8 w-8 place-items-center rounded-full text-body-sm ${isCurrentDay ? "bg-olive font-semibold text-accent-ink" : "text-ink"}`}>{day.getDate()}</span>
            </button>
            <div className="space-y-2 p-2">
              {dailyAppointments.map((appointment) => (
                <AppointmentCard
                  key={appointment.id}
                  compact
                  appointment={appointment}
                  selected={selectedId === appointment.id}
                  onClick={() => onSelect(day, appointment)}
                />
              ))}
              <button type="button" disabled={!canCreate} onClick={() => onCreate(day)} aria-label={`Añadir cita el ${dayFormatter.format(day)}`} className="flex min-h-9 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-rule text-body-sm text-muted hover:border-olive hover:text-olive disabled:cursor-not-allowed disabled:opacity-50">
                <Plus className="h-3.5 w-3.5" /> Añadir
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function MonthAgenda({
  date, appointments, selectedId, canCreate, onSelect, onCreate,
}: {
  date: Date;
  appointments: Appointment[];
  selectedId: string | null;
  canCreate: boolean;
  onSelect: (date: Date, appointment: Appointment) => void;
  onCreate: (date: Date) => void;
}) {
  const days = monthGrid(date);
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[700px] grid-cols-7">
        {["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"].map((day) => (
          <div key={day} className="border-b border-rule bg-paper-2 px-2 py-2 text-label-sm text-muted">{day}</div>
        ))}
        {days.map((day, index) => {
          if (!day) return <div key={`empty-${index}`} className="min-h-32 border-b border-r border-rule bg-paper-2/50" />;
          const key = dateKey(day);
          const dailyAppointments = appointments.filter((appointment) => dateKey(new Date(appointment.startsAt)) === key);
          return (
            <section key={key} aria-label={dayFormatter.format(day)} className="min-h-32 border-b border-r border-rule p-2">
              <button type="button" disabled={!canCreate} onClick={() => onCreate(day)}
                aria-label={`Añadir cita el ${dayFormatter.format(day)}`}
                className={`mb-2 grid h-8 w-8 place-items-center rounded-full text-body-sm hover:bg-paper-3 disabled:opacity-50 ${key === dateKey(new Date()) ? "bg-olive font-semibold text-accent-ink" : "text-ink"}`}>
                {day.getDate()}
              </button>
              <div className="space-y-2">
                {dailyAppointments.map((appointment) => (
                  <AppointmentCard key={appointment.id} compact appointment={appointment}
                    selected={selectedId === appointment.id} onClick={() => onSelect(day, appointment)} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function AppointmentCard({
  appointment,
  selected,
  compact = false,
  onClick,
}: {
  appointment: Appointment;
  selected: boolean;
  compact?: boolean;
  onClick: () => void;
}) {
  const status = statusPresentation[appointment.status];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`block w-full rounded-lg border p-3 text-left transition-colors ${
        selected ? "border-olive bg-success-container/60 shadow-sm" : "border-rule bg-surface hover:bg-paper-2"
      } ${compact ? "p-2" : "sm:flex sm:items-center sm:gap-4 sm:px-5 sm:py-4"}`}
    >
      <span className="flex shrink-0 items-center gap-1.5 font-mono text-mono-sm text-muted">
        <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
        {timeFormatter.format(new Date(appointment.startsAt))}
        {!compact && ` – ${timeFormatter.format(new Date(appointment.endsAt))}`}
      </span>
      <span className="mt-2 block min-w-0 flex-1 sm:mt-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate text-title-md text-ink">{appointment.clientFirstName} {appointment.clientLastName ?? ""}</span>
          <span className={`rounded-full px-2 py-1 text-label-sm ${status.className}`}>{status.label}</span>
        </span>
        <span className="mt-1 block truncate text-body-sm text-muted">{appointment.serviceName} · {appointment.durationMinutes} min</span>
      </span>
    </button>
  );
}

function AppointmentDetails({
  appointment,
  onEdit,
  onStatusChange,
  onOperation,
  operationBusy,
  statusBusy,
}: {
  appointment: Appointment;
  onEdit: () => void;
  onStatusChange: (status: "CONFIRMADA" | "COMPLETADA" | "CANCELADA") => void;
  onOperation: () => void;
  operationBusy: boolean;
  statusBusy: boolean;
}) {
  const status = statusPresentation[appointment.status];
  const closed = ["CANCELADA", "COMPLETADA", "NO_PRESENTADO"].includes(appointment.status);

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className={`inline-flex rounded-full px-2.5 py-1 text-label-sm ${status.className}`}>{status.label}</span>
          <h2 className="mt-3 text-headline-md text-ink">{appointment.clientFirstName} {appointment.clientLastName ?? ""}</h2>
          <p className="mt-1 text-body-sm text-muted">{appointment.serviceName}</p>
        </div>
        {!closed && (
          <button type="button" disabled={statusBusy} onClick={onEdit} aria-label="Editar cita" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper-2 text-ink hover:bg-paper-3 disabled:opacity-50">
            <Pencil className="h-4 w-4" />
          </button>
        )}
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-paper-2 p-3">
          <dt className="text-label-sm text-muted">Horario</dt>
          <dd className="mt-1 font-mono text-mono-sm text-ink">{timeFormatter.format(new Date(appointment.startsAt))} – {timeFormatter.format(new Date(appointment.endsAt))}</dd>
        </div>
        <div className="rounded-lg bg-paper-2 p-3">
          <dt className="text-label-sm text-muted">Duración</dt>
          <dd className="mt-1 text-body-md font-semibold text-ink">{appointment.durationMinutes} min</dd>
        </div>
      </dl>
      {appointment.notes && (
        <div className="mt-4 rounded-lg border border-rule bg-paper-2 p-3">
          <h3 className="text-label-lg text-ink">Notas</h3>
          <p className="mt-1 whitespace-pre-wrap text-body-sm text-muted">{appointment.notes}</p>
        </div>
      )}
      {appointment.operationStatus === "COBRADA" ? (
        <p className="mt-4 text-body-sm text-muted">Operación cobrada.</p>
      ) : (appointment.operationId && appointment.operationStatus !== "CANCELADA") || !["CANCELADA", "NO_PRESENTADO"].includes(appointment.status) ? (
        <button type="button" disabled={operationBusy || statusBusy} onClick={onOperation} className="mt-5 min-h-11 w-full rounded-full bg-olive px-4 text-label-lg text-accent-ink hover:bg-olive/90 disabled:opacity-50">
          {operationBusy ? "Abriendo…" : appointment.operationId && appointment.operationStatus !== "CANCELADA" ? "Ver operación" : "Crear operación"}
        </button>
      ) : null}
      {!closed && (
        <div className="mt-5 grid gap-2 border-t border-rule pt-4">
          {appointment.status === "PROGRAMADA" && (
            <button type="button" disabled={statusBusy || operationBusy} onClick={() => onStatusChange("CONFIRMADA")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-olive px-4 text-label-lg text-accent-ink hover:bg-olive/90 disabled:opacity-50">
              <Check className="h-4 w-4" /> Confirmar cita
            </button>
          )}
          <button type="button" disabled={statusBusy || operationBusy} onClick={() => onStatusChange("COMPLETADA")} className="min-h-10 rounded-full border border-rule px-4 text-label-sm text-ink hover:bg-paper-2 disabled:opacity-50">
            Marcar como realizada
          </button>
          <button type="button" disabled={statusBusy || operationBusy} onClick={() => onStatusChange("CANCELADA")} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-label-sm text-red-700 hover:bg-red-50 disabled:opacity-50">
            <X className="h-4 w-4" /> Cancelar cita
          </button>
        </div>
      )}
    </div>
  );
}

const statusPresentation: Record<AppointmentStatus, { label: string; className: string }> = {
  PROGRAMADA: { label: "Programada", className: "bg-paper-2 text-muted" },
  CONFIRMADA: { label: "Confirmada", className: "bg-success-container text-success" },
  COMPLETADA: { label: "Realizada", className: "bg-paper-2 text-muted" },
  CANCELADA: { label: "Cancelada", className: "bg-error-container text-red-800" },
  NO_PRESENTADO: { label: "No asistió", className: "bg-warning-container text-on-warning-container" },
};

async function readJson(response: Response): Promise<Record<string, unknown>> {
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error(`No se pudo leer la respuesta del servidor (HTTP ${response.status}).`);
  }
  if (!isRecord(result)) throw new Error("El servidor devolvió una respuesta no válida.");
  return result;
}

async function readResponse<T>(response: Response): Promise<T> {
  const result = await readJson(response);
  if (!response.ok) throw new Error(errorMessage(result, `Error del servidor (${response.status}).`));
  return result as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isConflict(value: unknown): value is Conflict {
  return isRecord(value) &&
    typeof value.clientName === "string" &&
    (typeof value.clientLastName === "string" || value.clientLastName === null) &&
    typeof value.serviceName === "string" &&
    typeof value.startsAt === "string" &&
    typeof value.endsAt === "string";
}

function errorMessage(result: Record<string, unknown>, fallback: string) {
  return typeof result.error === "string" ? result.error : fallback;
}

function defaultStart(date: Date) {
  const start = startOfDay(date);
  start.setHours(10, 0, 0, 0);
  if (dateKey(start) === dateKey(new Date())) {
    const now = new Date();
    const nextHalfHour = Math.ceil(now.getMinutes() / 30) * 30;
    start.setHours(now.getHours(), nextHalfHour, 0, 0);
    if (start <= now) start.setMinutes(start.getMinutes() + 30);
  }
  return toLocalDateTimeInput(start.toISOString());
}

function toLocalDateTimeInput(isoString: string) {
  const date = new Date(isoString);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}
