import type {
  AdminChatBanList,
  AdminChatReport,
  AdminChatReportList,
} from "@ourdiu/shared";
import {
  CHAT_BAN_DAYS,
  CHAT_REPORT_REASON_LABELS,
  chatBanLabel,
  type ChatReportStatus,
} from "@ourdiu/shared/chat";
import { Ban, Flag, MessagesSquare } from "lucide-react";
import { useState } from "react";
import { useFormAction } from "~/components/actions";
import { AdminPageHeader } from "~/components/admin/admin-header";
import { AdminRouteError } from "~/components/admin/route-error";
import { UserAvatar } from "~/components/admin/user-avatar";
import { EmptyState } from "~/components/empty-state";
import { TablePagination } from "~/components/table-pagination";
import { UrlTabs } from "~/components/url-tabs";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { adminGetJson, adminRequest } from "~/lib/admin.server";
import { formatDate } from "~/lib/dates";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/admin-chat";

export const handle = { breadcrumb: "Chat" };

export const meta: Route.MetaFunction = () => [
  { title: "Chat — Admin — OurDIU" },
  { name: "robots", content: "noindex" },
];

const PAGE_SIZE = 20;
type Tab = "open" | "all" | "bans";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const param = url.searchParams.get("tab");
  const tab: Tab = param === "all" || param === "bans" ? param : "open";
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  if (tab === "open") query.set("status", "open");
  const [list, bans] = await Promise.all([
    adminGetJson<AdminChatReportList>(request, `/chat/reports?${query}`),
    adminGetJson<AdminChatBanList>(request, "/chat/bans"),
  ]);
  return { list, bans, tab };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = String(form.get("intent"));
  if (intent === "lift") {
    return adminRequest(
      request,
      intent,
      "DELETE",
      `/chat/bans/${encodeURIComponent(String(form.get("userId")))}`,
    );
  }
  const action = String(form.get("action"));
  const days = form.get("days");
  return adminRequest(
    request,
    intent,
    "POST",
    `/chat/reports/${encodeURIComponent(String(form.get("reportId")))}/decision`,
    action === "ban"
      ? { action, days: days === "forever" ? null : Number(days) }
      : { action },
  );
}

export { AdminRouteError as ErrorBoundary };

const STATUS_LABELS: Record<ChatReportStatus, string> = {
  open: "Open",
  dismissed: "Dismissed",
  warned: "Warned",
  banned: "Banned",
};

export default function AdminChat({ loaderData }: Route.ComponentProps) {
  const { list, bans, tab } = loaderData;
  // Owned by the page: a decided report leaves the open list, row and all.
  const { run, busy } = useFormAction();
  const [openId, setOpenId] = useState<number | null>(null);
  const opened = list.items.find((r) => r.id === openId) ?? null;

  const tabs = [
    { value: "open", label: "Open", search: "", count: list.open },
    { value: "all", label: "All reports", search: "?tab=all" },
    {
      value: "bans",
      label: "Bans",
      search: "?tab=bans",
      count: bans.items.length,
    },
  ];
  const hrefFor = (page: number) => {
    const params = new URLSearchParams();
    if (tab !== "open") params.set("tab", tab);
    if (page > 1) params.set("page", String(page));
    return `?${params}`;
  };

  return (
    <>
      <AdminPageHeader
        title="Chat"
        description="Reports from the one-to-one chat, with the chat's last messages. Chats themselves aren't kept; reports are deleted after 90 days."
      />
      <UrlTabs label="Show" tabs={tabs} value={tab}>
        {tab === "bans" ? (
          <BanList bans={bans} run={run} busy={busy} />
        ) : list.items.length === 0 ? (
          <EmptyState
            icon={Flag}
            title={tab === "open" ? "No open reports" : "No reports yet"}
            description="When a student reports someone in a chat, it shows up here."
          />
        ) : (
          <>
            <div className="overflow-hidden rounded-2xl bg-surface-low">
              <Table>
                <TableHeader className="bg-surface-high">
                  <TableRow>
                    <TableHead>Reported</TableHead>
                    <TableHead className="hidden @3xl/main:table-cell">
                      Reports in 30 days
                    </TableHead>
                    <TableHead className="hidden @5xl/main:table-cell">
                      When
                    </TableHead>
                    <TableHead className="w-24">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.items.map((report) => (
                    <TableRow key={report.id}>
                      <TableCell className="w-full max-w-0">
                        <div className="flex items-center gap-2">
                          <UserAvatar
                            name={report.reported.name}
                            image={report.reported.image}
                            className="size-6"
                          />
                          <span className="truncate font-medium">
                            {report.reported.name}
                          </span>
                          {report.status !== "open" && (
                            <Badge variant="secondary" className="shrink-0">
                              {STATUS_LABELS[report.status]}
                            </Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {CHAT_REPORT_REASON_LABELS[report.reason]} ·{" "}
                          {report.reported.email}
                        </p>
                      </TableCell>
                      <TableCell className="hidden tabular-nums @3xl/main:table-cell">
                        {report.recentReports}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap @5xl/main:table-cell">
                        {formatDate(report.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setOpenId(report.id)}
                        >
                          <MessagesSquare aria-hidden />
                          Read
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <TablePagination
              page={list.page}
              pageSize={list.pageSize}
              total={list.total}
              noun="report"
              hrefFor={hrefFor}
            />
          </>
        )}
      </UrlTabs>
      <ReportDialog
        report={opened}
        onClose={() => setOpenId(null)}
        busy={busy}
        decide={(fields, message) => {
          run(
            { intent: "decide", reportId: String(openId), ...fields },
            message,
          );
          setOpenId(null);
        }}
      />
    </>
  );
}

function ReportDialog({
  report,
  onClose,
  decide,
  busy,
}: {
  report: AdminChatReport | null;
  onClose: () => void;
  decide: (fields: Record<string, string>, message: string) => void;
  busy: boolean;
}) {
  return (
    <Dialog open={!!report} onOpenChange={(open) => !open && onClose()}>
      {report && (
        <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {CHAT_REPORT_REASON_LABELS[report.reason]}
            </DialogTitle>
            <DialogDescription>
              {report.reporter.name} reported {report.reported.name} (
              {report.reported.email}) on {formatDate(report.createdAt)}.{" "}
              {report.recentReports > 1 &&
                `${report.recentReports} reports about them in 30 days. `}
              {report.ban &&
                (report.ban.until
                  ? `Banned until ${formatDate(report.ban.until)}.`
                  : "Banned for good.")}
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-2 overflow-y-auto rounded-2xl bg-surface-low p-3">
            {report.messages.length === 0 && (
              <li className="text-sm text-muted-foreground">
                No messages: the chat ended before anyone wrote.
              </li>
            )}
            {report.messages.map((m, i) => (
              <li
                key={i}
                className={cn(
                  "max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words",
                  m.from === "reported"
                    ? "bg-surface-highest"
                    : "ml-auto bg-primary-container text-primary-container-foreground",
                )}
              >
                <span className="block text-xs font-semibold">
                  {m.from === "reported" ? report.reported.name : "Reporter"}
                </span>
                {m.text}
              </li>
            ))}
          </ol>
          <DialogFooter className="flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => decide({ action: "dismiss" }, "Report dismissed")}
            >
              Dismiss
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                decide(
                  { action: "warn" },
                  `${report.reported.name} will see a warning`,
                )
              }
            >
              Warn
            </Button>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="destructive" disabled={busy}>
                  <Ban aria-hidden />
                  Ban
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {CHAT_BAN_DAYS.map((days) => (
                  <DropdownMenuItem
                    key={String(days)}
                    onSelect={() =>
                      decide(
                        {
                          action: "ban",
                          days: days === null ? "forever" : String(days),
                        },
                        `${report.reported.name} is banned from the chat`,
                      )
                    }
                  >
                    {chatBanLabel(days)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}

function BanList({
  bans,
  run,
  busy,
}: {
  bans: AdminChatBanList;
  run: ReturnType<typeof useFormAction>["run"];
  busy: boolean;
}) {
  if (bans.items.length === 0) {
    return (
      <EmptyState
        icon={Ban}
        title="Nobody is banned"
        description="Students banned from a report show up here until their ban ends."
      />
    );
  }
  return (
    <ul className="divide-y divide-surface-high overflow-hidden rounded-2xl bg-surface-low">
      {bans.items.map((ban) => (
        <li key={ban.user.id} className="flex items-center gap-3 px-4 py-3">
          <UserAvatar
            name={ban.user.name}
            image={ban.user.image}
            className="size-8"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{ban.user.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {ban.user.email} ·{" "}
              {ban.until ? `until ${formatDate(ban.until)}` : "for good"}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              run(
                { intent: "lift", userId: ban.user.id },
                `${ban.user.name} can chat again`,
              )
            }
          >
            Lift ban
          </Button>
        </li>
      ))}
    </ul>
  );
}
