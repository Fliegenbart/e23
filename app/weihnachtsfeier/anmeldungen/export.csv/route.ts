import { NextResponse } from "next/server";
import { authenticated } from "@/lib/auth";
import { listAnmeldungen, type Status } from "@/lib/feier-db";

export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});
const answer = (status: Status) =>
  status === "vielleicht" ? "unsicher" : status === "abgesagt" ? "abgesagt" : "zugesagt";
/**
 * One CSV cell. Quotes are doubled; text that a spreadsheet would run as a
 * formula (starting with = + - @) gets a leading apostrophe.
 */
const cell = (value: string | number) => {
  const text = String(value).replace(/\r?\n/g, " ");
  return `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

/**
 * Internal: the guest list as a file. Semicolons and a byte order mark, so
 * Excel with German settings opens it with umlauts and columns intact.
 */
export async function GET() {
  if (!(await authenticated()))
    return new NextResponse("Bitte melde dich erneut an.", { status: 401 });
  try {
    const rows = await listAnmeldungen();
    const lines = [
      ["Name", "Status", "E-Mail", "Personen", "Nachricht", "Eingetragen", "War da", "Herkunft"],
      ...rows.map((row) => [
        row.name,
        answer(row.status),
        row.email ?? "",
        row.guests,
        row.note,
        when.format(new Date(row.created_at)),
        row.attended ? "ja" : "nein",
        row.email ? "Anmeldung" : "von Hand",
      ]),
    ];
    const csv = lines.map((line) => line.map(cell).join(";")).join("\r\n") + "\r\n";
    return new NextResponse(`﻿${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="e23-weihnachtsfeier-gaeste.csv"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(
      "feier export failed",
      error instanceof Error ? error.name : "unknown",
    );
    return new NextResponse("Die Liste ist gerade nicht erreichbar.", { status: 503 });
  }
}
