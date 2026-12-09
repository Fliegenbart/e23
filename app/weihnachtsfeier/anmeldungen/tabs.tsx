"use client";
import { useState } from "react";
import { GuestList, type Guest } from "./guest-list";
import { Links, type Link } from "./links";

const tabs = [
  { id: "liste", label: "Gästeliste" },
  { id: "links", label: "Verknüpfungen" },
] as const;

/**
 * The guest list and the connections side by side as tabs. Both stay mounted,
 * so nothing typed in one tab is lost when looking at the other.
 */
export function Tabs({ guests, links }: { guests: Guest[]; links: Link[] | null }) {
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("liste");
  // The list owns the guests; the connections follow what it shows.
  const [current, setCurrent] = useState(guests);
  return (
    <>
      <div className="feier-tabs" role="tablist" aria-label="Ansicht">
        {tabs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            id={`feier-tab-${entry.id}`}
            aria-selected={tab === entry.id}
            aria-controls={`feier-panel-${entry.id}`}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="feier-panel-liste" aria-labelledby="feier-tab-liste" hidden={tab !== "liste"}>
        <GuestList initial={guests} onChange={setCurrent} />
      </div>
      <div role="tabpanel" id="feier-panel-links" aria-labelledby="feier-tab-links" hidden={tab !== "links"}>
        {links === null ? (
          <p>Die Verknüpfungen sind gerade nicht erreichbar.</p>
        ) : (
          <Links guests={current} initial={links} visible={tab === "links"} />
        )}
      </div>
    </>
  );
}
