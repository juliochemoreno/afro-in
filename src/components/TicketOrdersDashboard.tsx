"use client";

import * as React from "react";
import { Eye, CheckCircle2, Copy, Check, Gift, Download, Mail, Search, Ticket, Clock, ScanLine, Wallet, User, Phone } from "lucide-react";

import type { ColDef } from "ag-grid-community";
import { useGridFilter, type CustomFilterProps } from "ag-grid-react";
import AdminGrid from "@/components/admin/AdminGrid";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { orderRef } from "@/lib/orderRef";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const COP = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

interface TicketOrderRow {
  id: number;
  bold_order_id: string;
  status: string;
  provider?: string;
  provider_status?: string | null;
  amount: number;
  event_id: number;
  event_name: string;
  quantity: number;
  buyer_name: string;
  buyer_email: string;
  buyer_phone?: string | null;
  access_token: string;
  ticket_count: number;
  checked_in_count: number;
  created_at: string;
  paid_at?: string | null;
  email_status?: string | null;
  email_sent_at?: string | null;
  email_error?: string | null;
}

interface TicketItem {
  id: number;
  code: string;
  status: string;
  checked_in_at?: string | null;
  // Multi-day pass (D25): one entry per door day; empty for one-day events.
  checkins?: { day: number; days: number; checked_in_at: string }[];
}

const STATUS: Record<string, { label: string; cls: string }> = {
  completed: {
    label: "Pagado",
    cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
  },
  pending: {
    label: "Pendiente",
    cls: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
  },
  rejected: {
    label: "Rechazado",
    cls: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400",
  },
  cancelled: {
    label: "Cancelado",
    cls: "bg-muted text-muted-foreground",
  },
};

// A checkout opened and never paid is closed by hand as "rejected" with our own
// ABANDONED mark, so a late Bold approval can still complete it. The admin shows
// it as cancelled, apart from the payments Bold rejected.
function paymentStatus(o: TicketOrderRow): string {
  return o.status === "rejected" && o.provider_status === "ABANDONED" ? "cancelled" : o.status;
}

function formatDate(ts?: string | null): string {
  if (!ts) return "—";
  const d = new Date(ts.includes("T") ? ts : ts.replace(" ", "T") + "Z");
  if (isNaN(d.getTime())) return ts;
  const date = d.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Bogota",
  });
  const time = d
    .toLocaleTimeString("es-CO", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "America/Bogota",
    })
    .toLowerCase();
  return `${date} · ${time}`;
}

function emailStatusText(o: TicketOrderRow): string {
  switch (o.email_status) {
    case "sent":
      return `Enviado · ${formatDate(o.email_sent_at)}`;
    case "failed":
      return `Falló${o.email_error ? `: ${o.email_error}` : ""}`;
    case "sending":
      return "Enviando…";
    case "skipped":
      return "No enviado (compra anterior al correo)";
    default:
      return "No enviado";
  }
}

// Send / resend the ticket email of a completed order from its detail.
function EmailSection({
  order,
  onSent,
}: {
  order: TicketOrderRow;
  onSent: (o: Partial<TicketOrderRow>) => void;
}) {
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/tickets/${order.id}/email`, { method: "POST" });
      const data = (await res.json()) as {
        error?: string;
        order?: Partial<TicketOrderRow>;
      };
      if (data.order) onSent(data.order);
      if (!res.ok) setError(data.error || "No se pudo enviar el correo.");
    } catch {
      setError("Error de conexión al enviar el correo.");
    } finally {
      setSending(false);
    }
  };
  return (
    <section>
      <h4 className="text-muted-foreground mb-1 text-xs font-semibold uppercase">
        Correo
      </h4>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-foreground min-w-0 flex-1">{emailStatusText(order)}</span>
        <button
          type="button"
          onClick={send}
          disabled={sending}
          className="border-border text-foreground hover:bg-muted inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold disabled:opacity-50"
        >
          <Mail className="size-3.5" />
          {sending
            ? "Enviando…"
            : order.email_status === "sent"
              ? "Reenviar correo"
              : "Enviar correo"}
        </button>
      </div>
      {error && <p className="text-destructive mt-1 text-xs">{error}</p>}
    </section>
  );
}

function StatusPill({ status }: { status: string }) {
  const s = STATUS[status] || { label: status, cls: "bg-muted text-foreground" };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}
    >
      {s.label}
    </span>
  );
}

function OrderCell(p: any) {
  const d = p.data as TicketOrderRow;
  return (
    <div className="flex h-full flex-col justify-center leading-tight">
      <span className="text-foreground font-semibold">#{d.id}</span>
      <span className="text-muted-foreground text-xs">
        {formatDate(d.created_at)}
      </span>
    </div>
  );
}

function BuyerCell(p: any) {
  const d = p.data as TicketOrderRow;
  return (
    <div className="flex h-full flex-col justify-center leading-tight">
      <span className="text-foreground truncate font-medium">
        {d.buyer_name}
      </span>
      <span className="text-muted-foreground truncate text-xs">
        {d.buyer_email}
      </span>
    </div>
  );
}

function CheckedInCell(p: any) {
  const d = p.data as TicketOrderRow;
  return (
    <div className="flex h-full items-center justify-end">
      <span className="text-foreground text-sm">
        {d.checked_in_count}/{d.ticket_count || d.quantity}
      </span>
    </div>
  );
}

// What the Estado column shows: courtesies apart from the paid purchases.
const STATUS_OPTIONS = [
  { value: "completed", label: "Pagado" },
  { value: "courtesy", label: "Cortesía" },
  { value: "pending", label: "Pendiente" },
  { value: "rejected", label: "Rechazado" },
  { value: "cancelled", label: "Cancelado" },
] as const;

function shownStatus(o: TicketOrderRow): string {
  return o.provider === "courtesy" ? "courtesy" : paymentStatus(o);
}

// Estado column filter: tick the statuses to show (model null = all).
function StatusColumnFilter({ model, onModelChange }: CustomFilterProps<TicketOrderRow, any, string[]>) {
  const doesFilterPass = React.useCallback(
    ({ data }: { data: TicketOrderRow }) => !model || model.includes(shownStatus(data)),
    [model]
  );
  useGridFilter({ doesFilterPass });

  const all = STATUS_OPTIONS.map((o) => o.value as string);
  const selected = model ?? all;
  const set = (next: string[]) => onModelChange(next.length === all.length ? null : next);
  const toggle = (v: string) =>
    set(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);

  return (
    <div className="flex min-w-[180px] flex-col gap-0.5 p-2 text-sm">
      <label className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 font-semibold">
        <input
          type="checkbox"
          className="accent-primary size-4"
          checked={selected.length === all.length}
          onChange={() => set(selected.length === all.length ? [] : all)}
        />
        Todos
      </label>
      {STATUS_OPTIONS.map((o) => (
        <label key={o.value} className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5">
          <input
            type="checkbox"
            className="accent-primary size-4"
            checked={selected.includes(o.value)}
            onChange={() => toggle(o.value)}
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

function StatusCell(p: any) {
  const d = p.data as TicketOrderRow;
  if (d.provider === "courtesy") {
    return (
      <div className="flex h-full items-center">
        <span className="bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-400 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold">
          Cortesía
        </span>
      </div>
    );
  }
  return (
    <div className="flex h-full items-center">
      <StatusPill status={paymentStatus(d)} />
    </div>
  );
}

function ViewCell(p: any) {
  const d = p.data as TicketOrderRow;
  const onView = p.context?.onView as (d: TicketOrderRow) => void;
  return (
    <div className="flex h-full items-center justify-end">
      <button
        type="button"
        onClick={() => onView?.(d)}
        aria-label="Ver detalles"
        className="hover:bg-muted text-muted-foreground hover:text-foreground inline-flex size-8 items-center justify-center rounded-md"
      >
        <Eye className="size-4" />
      </button>
    </div>
  );
}


function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          /* ignore */
        }
      }}
      className="border-border text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? "Copiado" : "Copiar enlace"}
    </button>
  );
}

interface EventOption {
  id: number;
  name_es: string;
  capacity: number;
  sold: number;
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="bg-card border-border flex items-center gap-3 rounded-xl border p-4 shadow-sm">
      <div className="bg-muted text-foreground flex size-10 items-center justify-center rounded-lg">
        {icon}
      </div>
      <div className="flex flex-col">
        <span className="text-muted-foreground text-xs">{label}</span>
        <span className="text-foreground text-xl font-bold">{value}</span>
      </div>
    </div>
  );
}

interface DashboardProps {
  /** One event's tickets (the event's "Entradas" page); all events when absent. */
  event?: { id: number; name: string };
}

export default function TicketOrdersDashboard({ event }: DashboardProps = {}) {
  const [orders, setOrders] = React.useState<TicketOrderRow[]>([]);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [selected, setSelected] = React.useState<TicketOrderRow | null>(null);
  const [tickets, setTickets] = React.useState<TicketItem[] | null>(null);

  const [courtesyOpen, setCourtesyOpen] = React.useState(false);
  const [eventsList, setEventsList] = React.useState<EventOption[]>([]);
  const [courtesyLoading, setCourtesyLoading] = React.useState(false);
  const [courtesyError, setCourtesyError] = React.useState<string | null>(null);
  const [courtesySuccess, setCourtesySuccess] = React.useState<{
    eventName: string;
    quantity: number;
    accessToken: string;
    ticketCodes: string[];
  } | null>(null);

  const [courtesyForm, setCourtesyForm] = React.useState({
    eventId: "",
    name: "",
    email: "",
    phone: "",
    quantity: 1,
    lang: "es",
  });

  const openCourtesyModal = async () => {
    setCourtesyOpen(true);
    setCourtesyError(null);
    setCourtesySuccess(null);
    try {
      const res = await fetch("/api/admin/events");
      if (res.ok) {
        const data = (await res.json()) as { events: EventOption[] };
        setEventsList(data.events || []);
        if (data.events?.length > 0) {
          setCourtesyForm((f) => ({
            ...f,
            eventId: f.eventId || String(event?.id ?? data.events[0].id),
          }));
        }
      }
    } catch (e) {
      console.error("Error loading events", e);
    }
  };

  const submitCourtesy = async (e: React.FormEvent) => {
    e.preventDefault();
    setCourtesyError(null);

    if (!courtesyForm.eventId) {
      setCourtesyError("Selecciona un evento.");
      return;
    }
    if (!courtesyForm.name.trim()) {
      setCourtesyError("El nombre del beneficiario es obligatorio.");
      return;
    }
    if (!courtesyForm.email.trim() || !courtesyForm.email.includes("@")) {
      setCourtesyError("Ingresa un correo electrónico válido.");
      return;
    }

    setCourtesyLoading(true);
    try {
      const res = await fetch("/api/admin/tickets/courtesy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: Number(courtesyForm.eventId),
          quantity: Number(courtesyForm.quantity),
          lang: courtesyForm.lang,
          buyer: {
            name: courtesyForm.name.trim(),
            email: courtesyForm.email.trim(),
            phone: courtesyForm.phone.trim() || null,
          },
        }),
      });

      const data = (await res.json()) as any;
      if (!res.ok) {
        setCourtesyError(data?.error || "No se pudo emitir la cortesía.");
        return;
      }

      setCourtesySuccess({
        eventName: data.eventName,
        quantity: data.quantity,
        accessToken: data.accessToken,
        ticketCodes: data.ticketCodes || [],
      });
      setCourtesyForm({
        eventId: courtesyForm.eventId,
        name: "",
        email: "",
        phone: "",
        quantity: 1,
        lang: courtesyForm.lang,
      });
      fetchOrders();
    } catch (err: any) {
      setCourtesyError("Error de conexión al emitir cortesía.");
    } finally {
      setCourtesyLoading(false);
    }
  };

  const fetchOrders = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/tickets");
      if (res.ok) {
        const data = (await res.json()) as { orders: TicketOrderRow[] };
        setOrders(data.orders || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const onView = React.useCallback(async (o: TicketOrderRow) => {
    setSelected(o);
    setTickets(null);
    try {
      const res = await fetch(`/api/admin/tickets/${o.id}`);
      if (res.ok) {
        const data = (await res.json()) as { order: { tickets: TicketItem[] } };
        setTickets(data.order.tickets || []);
      } else setTickets([]);
    } catch {
      setTickets([]);
    }
  }, []);


  const columnDefs = React.useMemo<ColDef<TicketOrderRow>[]>(
    () => [
      { headerName: "Compra", field: "id", width: 180, cellRenderer: OrderCell },
      {
        headerName: "Evento",
        field: "event_name",
        flex: 1.5,
        minWidth: 160,
        hide: !!event,
      },
      {
        headerName: "Comprador",
        field: "buyer_name",
        flex: 1.5,
        minWidth: 200,
        cellRenderer: BuyerCell,
      },
      {
        headerName: "Cant.",
        field: "quantity",
        width: 90,
        type: "rightAligned",
      },
      {
        headerName: "Total",
        field: "amount",
        width: 140,
        type: "rightAligned",
        valueFormatter: (p) =>
          p.value != null ? COP.format(Number(p.value)) : "",
      },
      {
        headerName: "Check-in",
        field: "checked_in_count",
        width: 110,
        cellRenderer: CheckedInCell,
      },
      {
        headerName: "Estado",
        field: "status",
        width: 130,
        cellRenderer: StatusCell,
        filter: StatusColumnFilter,
      },
      {
        headerName: "",
        colId: "actions",
        width: 70,
        sortable: false,
        filter: false,
        resizable: false,
        cellRenderer: ViewCell,
      },
    ],
    [event]
  );

  const ownOrders = React.useMemo(
    () => (event ? orders.filter((o) => o.event_id === event.id) : orders),
    [orders, event]
  );

  const visibleOrders = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ownOrders;
    return ownOrders.filter((o) =>
      [String(o.id), o.bold_order_id ? orderRef(o.bold_order_id) : "", o.event_name, o.buyer_name, o.buyer_email, o.buyer_phone]
        .some((v) => String(v ?? "").toLowerCase().includes(q))
    );
  }, [ownOrders, search]);

  // One event's totals (only on the event's page: across all events they would grow forever).
  const eventStats = React.useMemo(() => {
    if (!event) return null;
    const own = orders.filter((o) => o.event_id === event.id);
    const completed = own.filter((o) => o.status === "completed");
    const count = (list: TicketOrderRow[]) =>
      list.reduce((s, o) => s + Number(o.ticket_count || o.quantity || 0), 0);
    // Courtesies are complimentary tickets: counted apart from the ones sold.
    const courtesy = completed.filter((o) => o.provider === "courtesy");
    const sold = completed.filter((o) => o.provider !== "courtesy");
    return {
      tickets: count(sold),
      courtesy: count(courtesy),
      total: count(completed),
      revenue: sold.reduce((s, o) => s + Number(o.amount || 0), 0),
      checkedIn: completed.reduce((s, o) => s + Number(o.checked_in_count || 0), 0),
      pending: own.filter((o) => o.status === "pending").length,
    };
  }, [orders, event]);

  const permalink =
    selected && typeof window !== "undefined"
      ? `${window.location.origin}/entradas/${selected.access_token}`
      : "";

  return (
    <div className="text-foreground flex flex-col gap-4 p-6 lg:h-full lg:min-h-0">
      <header className="shrink-0">
        {event && (
          <a href="/admin/eventos" className="text-muted-foreground hover:text-foreground text-sm">
            ← Eventos
          </a>
        )}
        <h1 className="text-3xl font-extrabold tracking-tight">
          {event ? `Entradas · ${event.name}` : "Entradas"}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Compras de entradas pagadas con Bold
        </p>
      </header>

      {eventStats && (
        <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat icon={<Ticket className="size-5" />} label="Entradas vendidas" value={String(eventStats.tickets)} />
          <Stat icon={<Gift className="size-5" />} label="Cortesías" value={String(eventStats.courtesy)} />
          <Stat icon={<Wallet className="size-5" />} label="Ingresos" value={COP.format(eventStats.revenue)} />
          <Stat icon={<ScanLine className="size-5" />} label="Ingresaron" value={`${eventStats.checkedIn} / ${eventStats.total}`} />
          <Stat icon={<Clock className="size-5" />} label="Pagos pendientes" value={String(eventStats.pending)} />
        </div>
      )}

      {/* Toolbar: search on the left, actions on the right (Julio). */}
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={event ? "Buscar por compra, nombre, correo o teléfono" : "Buscar por compra, evento, nombre, correo o teléfono"}
            className="border-border bg-background pl-9 shadow-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openCourtesyModal}
            className="bg-secondary text-secondary-foreground hover:bg-secondary/90 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold shadow-sm transition-colors"
          >
            <Gift className="size-4" />
            Emitir cortesía
          </button>
          <button
            type="button"
            onClick={() => {
              if (!orders || orders.length === 0) return;
              const headers = ["ID", "Evento", "Comprador", "Email", "Teléfono", "Cantidad", "Total", "Check-in", "Estado", "Fecha"];
              // Buyer fields come from the public checkout: quote them and
              // neutralise spreadsheet formulas (=, +, -, @, tab, CR).
              const cell = (v: string | null | undefined) => {
                const text = String(v ?? "");
                const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
                return `"${safe.replace(/"/g, '""')}"`;
              };
              const rows = orders.map(o => [
                o.id,
                cell(o.event_name),
                cell(o.buyer_name),
                cell(o.buyer_email),
                cell(o.buyer_phone),
                o.quantity,
                o.amount,
                `${o.checked_in_count}/${o.ticket_count || o.quantity}`,
                paymentStatus(o),
                `"${formatDate(o.created_at)}"`
              ]);
              const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
              const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.setAttribute("href", url);
              link.setAttribute("download", `asistentes_eventos_${new Date().toISOString().split('T')[0]}.csv`);
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            }}
            className="border-border text-foreground hover:bg-muted inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold shadow-sm transition-colors"
          >
            <Download className="size-4" />
            Exportar CSV
          </button>
        </div>
      </div>

      <AdminGrid<TicketOrderRow>
        rowData={visibleOrders}
        columnDefs={columnDefs}
        context={{ onView }}
        loading={loading}
        rowHeight={56}
        onRowClicked={(e: any) => e.data && onView(e.data)}
        overlayNoRowsTemplate={
          ownOrders.length === 0
            ? "Aún no hay compras de entradas."
            : "No hay compras con este filtro."
        }
      />

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  Compra #{selected.id}
                  <span className="text-muted-foreground font-mono text-sm font-normal">
                    Ref. {orderRef(selected.bold_order_id)}
                  </span>
                  <StatusPill status={paymentStatus(selected)} />
                </DialogTitle>
                <DialogDescription>
                  {selected.event_name} ·{" "}
                  {COP.format(Number(selected.amount))}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                <section>
                  <h4 className="text-muted-foreground mb-1 text-xs font-semibold uppercase">
                    Comprador
                  </h4>
                  <p className="text-foreground font-medium">
                    {selected.buyer_name}
                  </p>
                  <p className="text-muted-foreground">{selected.buyer_email}</p>
                  {selected.buyer_phone && (
                    <p className="text-muted-foreground">
                      {selected.buyer_phone}
                    </p>
                  )}
                </section>

                {selected.status === "completed" && (tickets?.length ?? 0) > 0 && (
                  <EmailSection
                    order={selected}
                    onSent={(patch) => {
                      setSelected((s) => (s ? { ...s, ...patch } : s));
                      setOrders((list) =>
                        list.map((o) => (o.id === selected.id ? { ...o, ...patch } : o))
                      );
                    }}
                  />
                )}

                {selected.status === "completed" && (
                  <section>
                    <h4 className="text-muted-foreground mb-1 text-xs font-semibold uppercase">
                      Enlace permanente
                    </h4>
                    <div className="flex items-center gap-2">
                      <input
                        readOnly
                        value={permalink}
                        onFocus={(e) => e.target.select()}
                        className="border-border bg-muted/40 min-w-0 flex-1 rounded-md border px-2 py-1 text-xs"
                      />
                      <CopyLink url={permalink} />
                    </div>
                  </section>
                )}

                <section>
                  <h4 className="text-muted-foreground mb-2 text-xs font-semibold uppercase">
                    Entradas
                  </h4>
                  {tickets === null ? (
                    <p className="text-muted-foreground">Cargando…</p>
                  ) : tickets.length === 0 ? (
                    <p className="text-muted-foreground">
                      Sin entradas emitidas (pago no completado).
                    </p>
                  ) : (
                    <ul className="divide-border divide-y">
                      {tickets.map((tk) => (
                        <li
                          key={tk.id}
                          className="flex items-center justify-between gap-3 py-2"
                        >
                          <span className="text-foreground font-mono tracking-wider">
                            {tk.code}
                          </span>
                          {tk.checkins?.length ? (
                            <span className="text-emerald-600 dark:text-emerald-400 flex flex-col items-end text-xs">
                              {tk.checkins.map((c) => (
                                <span key={c.day}>
                                  Día {c.day} · {formatDate(c.checked_in_at)}
                                </span>
                              ))}
                            </span>
                          ) : tk.status === "checked_in" ? (
                            <span className="text-emerald-600 dark:text-emerald-400 text-xs">
                              Usada · {formatDate(tk.checked_in_at)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground text-xs">
                              Válida
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={courtesyOpen}
        onOpenChange={(o) => {
          if (!o) {
            setCourtesyOpen(false);
            setCourtesySuccess(null);
            setCourtesyError(null);
          }
        }}
      >
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Gift className="text-primary size-5" />
              Emitir cortesía
            </DialogTitle>
            <DialogDescription>
              Entradas gratuitas para invitados, equipo o prensa. Les llega el correo con sus QR.
            </DialogDescription>
          </DialogHeader>

          {courtesySuccess ? (
            <div className="space-y-4 py-2">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                <div className="mb-1 flex items-center gap-2 text-base font-semibold">
                  <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
                  ¡Cortesía emitida con éxito!
                </div>
                <p className="text-sm">
                  Se generaron {courtesySuccess.quantity} entrada(s) para <strong>{courtesySuccess.eventName}</strong>.
                </p>
              </div>

              <div>
                <label className="text-muted-foreground mb-1 block text-xs font-semibold uppercase">
                  Enlace de las entradas (Compártelo con el invitado)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={`${typeof window !== "undefined" ? window.location.origin : ""}/entradas/${courtesySuccess.accessToken}`}
                    onFocus={(e) => e.target.select()}
                    className="border-border bg-muted/40 min-w-0 flex-1 rounded-md border px-3 py-2 font-mono text-xs"
                  />
                  <CopyLink
                    url={`${typeof window !== "undefined" ? window.location.origin : ""}/entradas/${courtesySuccess.accessToken}`}
                  />
                </div>
              </div>

              <div>
                <label className="text-muted-foreground mb-1 block text-xs font-semibold uppercase">
                  Códigos de entradas generados
                </label>
                <div className="flex flex-wrap gap-2">
                  {courtesySuccess.ticketCodes.map((code) => (
                    <span
                      key={code}
                      className="bg-muted text-foreground rounded px-2.5 py-1 font-mono text-xs font-bold tracking-wider"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-3">
                <Button
                  type="button"
                  onClick={() => {
                    setCourtesySuccess(null);
                    setCourtesyOpen(false);
                  }}
                >
                  Cerrar
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={submitCourtesy} className="space-y-4 py-2">
              {courtesyError && (
                <div className="bg-destructive/10 border-destructive/20 text-destructive rounded-lg border p-3 text-sm font-medium">
                  {courtesyError}
                </div>
              )}

              {/* On an event's page the event is fixed; elsewhere pick it. */}
              {event ? (
                <p className="text-muted-foreground text-sm">
                  Evento: <span className="text-foreground font-semibold">{event.name}</span>
                </p>
              ) : (
                <div className="space-y-1.5">
                  <Label>Evento</Label>
                  <Select
                    value={courtesyForm.eventId}
                    onValueChange={(v) => setCourtesyForm((f) => ({ ...f, eventId: v }))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={eventsList.length ? "Elige el evento" : "Cargando eventos…"} />
                    </SelectTrigger>
                    <SelectContent>
                      {eventsList.map((ev) => (
                        <SelectItem key={ev.id} value={String(ev.id)}>
                          {ev.name_es} · {Math.max(0, ev.capacity - ev.sold)} cupos
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem]">
                <div className="space-y-1.5">
                  <Label htmlFor="courtesy-name">Nombre</Label>
                  <div className="relative">
                    <User className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <Input
                      id="courtesy-name"
                      required
                      placeholder="Ej. María Palacios"
                      value={courtesyForm.name}
                      onChange={(e) => setCourtesyForm((f) => ({ ...f, name: e.target.value }))}
                      className="pl-9"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="courtesy-qty">Entradas</Label>
                  <Input
                    id="courtesy-qty"
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={courtesyForm.quantity}
                    onChange={(e) =>
                      setCourtesyForm((f) => ({ ...f, quantity: Math.max(1, parseInt(e.target.value) || 1) }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="courtesy-email">Correo</Label>
                  <div className="relative">
                    <Mail className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <Input
                      id="courtesy-email"
                      type="email"
                      required
                      placeholder="Ej. maria@correo.com"
                      value={courtesyForm.email}
                      onChange={(e) => setCourtesyForm((f) => ({ ...f, email: e.target.value }))}
                      className="pl-9"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="courtesy-phone">
                    Teléfono <span className="text-muted-foreground font-normal">(opcional)</span>
                  </Label>
                  <div className="relative">
                    <Phone className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <Input
                      id="courtesy-phone"
                      type="tel"
                      placeholder="300 123 4567"
                      value={courtesyForm.phone}
                      onChange={(e) => setCourtesyForm((f) => ({ ...f, phone: e.target.value }))}
                      className="pl-9"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Idioma del correo</Label>
                <Select
                  value={courtesyForm.lang}
                  onValueChange={(v) => setCourtesyForm((f) => ({ ...f, lang: v }))}
                >
                  <SelectTrigger className="w-full sm:w-1/2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="es">Español</SelectItem>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="fr">Français</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setCourtesyOpen(false)} disabled={courtesyLoading}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={courtesyLoading}>
                  {courtesyLoading ? "Emitiendo…" : "Emitir cortesía"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
