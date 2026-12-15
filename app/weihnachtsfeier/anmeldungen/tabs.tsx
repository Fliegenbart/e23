"use client";
import { useState } from "react";
import { GuestList, type Guest } from "./guest-list";
import { Links, type Link } from "./links";
import { KreisScreen } from "../kreis/kreis";

const tabs = [
  { id: "liste", label: "Gästeliste" },
  { id: "links", label: "Verknüpfungen" },
  { id: "tv", label: "Fernseher" },
] as const;

/**
 * The guest list, the connections and the big-screen view as tabs. The first
 * two stay mounted, so nothing typed in one is lost when looking at the other;
 * the big-screen view only runs while it is shown.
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
      <div role="tabpanel" id="feier-panel-tv" aria-labelledby="feier-tab-tv" hidden={tab !== "tv"}>
        {tab === "tv" && (
          <KreisScreen
            embedded
            initial={{
              guests: current.map((guest) => ({
                id: guest.id,
                name: guest.name,
                photo: guest.photo,
                host: guest.host,
                coming: guest.status !== "abgesagt",
              })),
              // The latest connections are fetched as soon as the tab opens.
              links: [],
            }}
          />
        )}
      </div>
    </>
  );
}
