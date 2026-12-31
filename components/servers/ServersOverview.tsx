import type { ReactNode } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { formatBytes } from "@/lib/format-bytes";
import { byServer, missingCopies, serviceLabel, type SystemInstances } from "@/lib/servers";

const CELL = "px-4 py-2 text-left";

function Section({
  title,
  headers,
  children,
}: {
  title: string;
  headers: string[];
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="mb-8">
      <h2 className="mb-2 text-base font-semibold text-content">{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] table-fixed text-sm">
          <thead>
            <tr className="border-b border-border text-console-muted">
              {headers.map((header) => (
                <th key={header} scope="col" className={`${CELL} font-medium`}>
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">{children}</tbody>
        </table>
      </div>
    </section>
  );
}

/** Says whether Muxon can lose a server now. A setup with one server cannot, and needs no warning. */
function Redundancy({ data }: { data: SystemInstances }) {
  if (data.redundancy === "NOT_EXPECTED") return null;
  if (data.redundancy === "COMPLETE") {
    return (
      <p
        role="status"
        className="mb-6 flex items-center gap-2.5 rounded-md bg-success-50 px-4 py-3 text-sm text-success-700"
      >
        <CircleCheck size={18} className="shrink-0" aria-hidden />
        Every copy is running. Muxon can lose a server.
      </p>
    );
  }
  return (
    <div
      role="status"
      className="mb-6 flex items-start gap-2.5 rounded-md bg-error-50 px-4 py-3 text-sm text-error-700"
    >
      <TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden />
      <div>
        <p className="font-medium">Muxon may not survive the loss of another server.</p>
        <ul>
          {missingCopies(data).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Each server with its copies, and the replicas of the database. */
export function ServersOverview({ data }: { data: SystemInstances }) {
  const { database } = data;
  return (
    <>
      <Redundancy data={data} />
      {byServer(data.instances).map(([server, copies]) => (
        <Section
          key={server}
          title={server}
          headers={["Service", "State", "Version", "Started", "Last report"]}
        >
          {copies.map((copy) => (
            <tr key={copy.id}>
              <td className={CELL}>
                <span className="font-medium text-content">{serviceLabel(copy.service)}</span>
                <span className="block text-xs text-console-muted">{copy.name}</span>
              </td>
              <td className={CELL}>
                <Badge variant={copy.state === "MISSING" ? "error" : "success"}>
                  {copy.state === "MISSING" ? "Missing" : "Running"}
                </Badge>
              </td>
              <td className={CELL}>{copy.version}</td>
              <td className={CELL}>{formatDetailDate(copy.startedAt)}</td>
              <td className={CELL}>{formatDetailDate(copy.lastSeenAt)}</td>
            </tr>
          ))}
        </Section>
      ))}
      {(database.expected > 1 || database.replicas.length > 0) && (
        <Section title="Database replicas" headers={["Replica", "State", "Behind the primary"]}>
          {database.replicas.length === 0 ? (
            <tr>
              <td className={CELL} colSpan={3}>
                No replica follows the primary.
              </td>
            </tr>
          ) : (
            database.replicas.map((replica) => (
              <tr key={replica.name}>
                <td className={`${CELL} font-medium text-content`}>{replica.name}</td>
                <td className={CELL}>
                  {!replica.state ? (
                    "Unknown"
                  ) : (
                    <Badge variant={replica.state === "streaming" ? "success" : "warning"}>
                      {replica.state === "streaming" ? "Following" : replica.state}
                    </Badge>
                  )}
                </td>
                <td className={CELL}>
                  {replica.lagBytes == null ? "Unknown" : formatBytes(replica.lagBytes)}
                </td>
              </tr>
            ))
          )}
        </Section>
      )}
      {!database.readable && (
        <p className="text-sm text-console-muted">
          Muxon&apos;s database user may not see the state of the replicas. Give it the PostgreSQL
          role pg_read_all_stats.
        </p>
      )}
    </>
  );
}
