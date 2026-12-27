// src/components/InfoPanel/InfoPanel.tsx

import { COMPONENTS } from "@/scenes/cassini/data/components";
import {
  DESCENT_VIEW_END_T,
  DESCENT_VIEW_T,
  HUYGENS_SEPARATION_T,
  SOI_BURN_T_START,
} from "@/scenes/cassini/data/missionConstants";
import { stateAt } from "@/scenes/cassini/lib/stateAt";
import {
  BODY_CONTENT,
  eventsAllOutOfReach,
  findActiveEvent,
} from "@/scenes/cassini/data/phases";
import {
  formatMissionDate,
  tToDateMs,
} from "@/scenes/cassini/data/missionDates";
import {
  getActiveTableau,
  getBodyContentId,
} from "@/scenes/cassini/data/tableaus";
import { flybyDistance } from "@/scenes/cassini/lib/flybyPath";
import {
  earthRangeMkm,
  missionSpeed,
  type MissionSpeed,
} from "@/scenes/cassini/lib/missionSpeed";
import { FinaleTelemetryBlock } from "@/scenes/cassini/finale/parts/FinaleTelemetryBlock";
import { inDescentView } from "@/scenes/cassini/lib/titanCamera";
import { readingAtT } from "@/scenes/cassini/titan/lib/descentPath";
import { useThrottledMissionT } from "@/hooks/useThrottledMissionT";
import { useMissionStore } from "@/store/missionStore";
import { useEffect, useRef, useState } from "react";
import styles from "./InfoPanel.module.css";

// Sub-components

interface BarRowProps {
  label: string;
  value: number; // 0-1
  precision?: number;
  unit?: string;
  warn?: boolean;
}

function BarRow({ label, value, precision = 0, unit = "%", warn }: BarRowProps) {
  const display = `${(value * 100).toFixed(precision)}${unit}`;
  return (
    <div className={styles.barRow}>
      <span className={styles.barLabel}>{label}</span>
      <div className={styles.bar}>
        <div
          className={styles.barFill}
          style={{
            width: `${value * 100}%`,
            background:
              warn && value < 0.15 ? "var(--color-warn, #ff6b35)" : undefined,
          }}
        />
      </div>
      <span className={styles.barValue}>{display}</span>
    </div>
  );
}

interface StatProps {
  label: string;
  value: string;
}

function Stat({ label, value }: StatProps) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statValue}>{value}</span>
    </div>
  );
}

// Slides to keep the active event visible when a body has more than this.
const MAX_VISIBLE_EVENTS = 5;

function sliceEvents(
  events: { dateMs: number }[],
  activeDateMs: number,
): [number, number] {
  if (events.length <= MAX_VISIBLE_EVENTS) return [0, events.length];
  let idx = events.findIndex((e) => e.dateMs >= activeDateMs);
  if (idx < 0) idx = events.length; // all events are past
  const startMax = events.length - MAX_VISIBLE_EVENTS;
  const start = Math.max(0, Math.min(idx, startMax));
  return [start, start + MAX_VISIBLE_EVENTS];
}

type Page = "body" | "spacecraft";
const PAGE_ORDER: Page[] = ["body", "spacecraft"];

interface PageNavProps {
  page: Page;
  label: string;
  onPrev: () => void;
  onNext: () => void;
}

function PageNav({ page, label, onPrev, onNext }: PageNavProps) {
  const idx = PAGE_ORDER.indexOf(page);
  return (
    <div className={styles.pageNav}>
      <button
        type="button"
        className={styles.pageArrow}
        onClick={onPrev}
        aria-label="Previous page"
      >
        ‹
      </button>
      <span className={styles.pageLabel}>
        {label}
        <span className={styles.pageIndicator}>
          {idx + 1}/{PAGE_ORDER.length}
        </span>
      </span>
      <button
        type="button"
        className={styles.pageArrow}
        onClick={onNext}
        aria-label="Next page"
      >
        ›
      </button>
    </div>
  );
}

// Main component

export function InfoPanel() {
  // date/stat text doesn't need to update faster than 12hz
  const currentT = useThrottledMissionT(12);
  const activeComponentId = useMissionStore((s) => s.activeComponent);
  const setActiveComponent = useMissionStore((s) => s.setActiveComponent);
  const renderMode = useMissionStore((s) => s.renderMode);

  const [page, setPage] = useState<Page>("body");

  const scrollRef = useRef<HTMLDivElement>(null);
  const syncOverflow = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.dataset.overflowing = String(el.scrollHeight > el.clientHeight + 1);
  };
  useEffect(syncOverflow);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(syncOverflow);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const state = stateAt(currentT);
  const activeComponent = COMPONENTS.find((c) => c.id === activeComponentId);

  const activeTableau = getActiveTableau(currentT);
  const bodyId = getBodyContentId(activeTableau);
  const body = bodyId ? BODY_CONTENT[bodyId] : null;
  const activeEvent = body
    ? findActiveEvent(
        body.events,
        tToDateMs(currentT),
        eventsAllOutOfReach(
          body.events,
          tToDateMs(activeTableau.tStart),
          tToDateMs(Math.min(1, activeTableau.tEnd)),
        ),
      )
    : null;
  const distanceMkm = earthRangeMkm(currentT);
  const lightDelaySec = (distanceMkm * 1e6) / 299792;
  const speed = missionSpeed(currentT);

  const isCruise = currentT < SOI_BURN_T_START;
  const isHuygensWindow =
    currentT >= HUYGENS_SEPARATION_T && currentT <= DESCENT_VIEW_END_T;

  const overSky = useMissionStore((s) =>
    inDescentView(s.currentT, s.titanCameraOverride),
  );

  const cyclePage = (dir: 1 | -1) => {
    const idx = PAGE_ORDER.indexOf(page);
    const next = (idx + dir + PAGE_ORDER.length) % PAGE_ORDER.length;
    setPage(PAGE_ORDER[next]!);
  };

  const bodyPageLabel = body ? body.displayName : activeTableau.label;

  return (
    <div
      className={styles.wrapper}
      data-position={activeComponent ? "right" : "left"}
      data-theme={activeComponent ? "default" : renderMode.toLowerCase()}
      data-over-sky={overSky || undefined}
      role="region"
      aria-label="Mission information panel"
    >
      {/* Header */}
      <header className={styles.header}>
        <span className={styles.missionId}>
          {activeComponent ? "CAS-HUY / COMP" : "CAS-HUY / MISSION"}
        </span>
        <div className={styles.headerActions}>
          {activeComponent && (
            <button
              className={styles.closeBtn}
              onClick={() => setActiveComponent(null)}
              aria-label="Close panel"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path
                  d="M1 1L13 13M1 13L13 1"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </div>
      </header>

      {/* Scrolls when content exceeds the panel's capped height. */}
      <div className={styles.scrollBody} ref={scrollRef}>
      {activeComponent ? (
        /* Component detail view (RIGHT SIDE) */
        <>
          <div className={styles.detailHeader}>
            <h2 className={styles.detailName}>{activeComponent.name}</h2>
            <p className={styles.detailSub}>
              {activeComponent.id.toUpperCase()}
            </p>
          </div>

          <p className={styles.detailBody}>{activeComponent.description}</p>

          <div className={styles.sectionLabel}>Specifications</div>
          <div className={styles.statGrid}>
            {!activeComponent.stats[0] ||
            activeComponent.stats[0].label.toLowerCase().includes("mass") ? null : (
              <Stat label="Total mass" value={`${activeComponent.mass} kg`} />
            )}
            {activeComponent.stats.map((s, i) => (
              <Stat key={i} label={s.label} value={s.value} />
            ))}
          </div>
        </>
      ) : !body ? (
        /* No body content yet: single spacecraft page, no pagination */
        <SpacecraftSection
          state={state}
          speed={speed}
          distanceMkm={distanceMkm}
          lightDelaySec={lightDelaySec}
          isCruise={isCruise}
          isHuygensWindow={isHuygensWindow}
          tableauId={activeTableau.id}
          currentT={currentT}
        />
      ) : (
        <>
          <PageNav
            page={page}
            label={page === "body" ? bodyPageLabel : "SPACECRAFT"}
            onPrev={() => cyclePage(-1)}
            onNext={() => cyclePage(1)}
          />

          {page === "body" && isHuygensWindow && (
            <HuygensSection
              signal={state.effects.huygensSignal}
              currentT={currentT}
            />
          )}

          {page === "body" ? (
            <BodySection
              body={body}
              activeEvent={activeEvent}
              activeDateMs={tToDateMs(currentT)}
              missionDateLabel={formatMissionDate(currentT, activeTableau.id)}
            />
          ) : (
            <SpacecraftSection
              state={state}
              speed={speed}
              distanceMkm={distanceMkm}
              lightDelaySec={lightDelaySec}
              isCruise={isCruise}
              isHuygensWindow={isHuygensWindow}
              tableauId={activeTableau.id}
              currentT={currentT}
            />
          )}
        </>
      )}
      </div>
    </div>
  );
}

// BODY section

function BodySection({
  body,
  activeEvent,
  activeDateMs,
  missionDateLabel,
}: {
  body: {
    displayName: string;
    hook: string;
    events: { dateMs: number; date: string; title: string }[];
  };
  activeEvent: { dateMs: number } | null;
  activeDateMs: number;
  missionDateLabel: string;
}) {
  const [start, end] = sliceEvents(body.events, activeDateMs);
  const visible = body.events.slice(start, end);
  return (
    <>
      <div className={styles.bodyHeader}>
        <span className={styles.phaseDate}>{missionDateLabel}</span>
      </div>
      <p className={styles.bodyHook}>{body.hook}</p>
      <div className={styles.sectionLabel}>Mission events</div>
      <ul className={styles.eventList}>
        {visible.map((e) => (
          <li
            key={e.dateMs}
            className={`${styles.eventRow}${
              activeEvent && activeEvent.dateMs === e.dateMs
                ? ` ${styles.eventActive}`
                : ""
            }`}
          >
            <span className={styles.eventDate}>{e.date}</span>
            <span className={styles.eventTitle}>{e.title}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

// HUYGENS section

// The published wind record tops out here.
const WIND_CEILING_KMH = 400;

function HuygensSection({
  signal,
  currentT,
}: {
  signal: number;
  currentT: number;
}) {
  const reading = currentT >= DESCENT_VIEW_T ? readingAtT(currentT) : null;
  return (
    <>
      <div className={styles.sectionLabel}>Huygens probe</div>
      {reading && (
        <div className={styles.statGrid}>
          <Stat
            label="Altitude"
            value={`${reading.altKm.toFixed(reading.altKm < 10 ? 2 : 1)} km`}
          />
          <Stat label="Speed" value={`${reading.speedKmh.toFixed(0)} km/h`} />
          <Stat
            label="Wind"
            value={`${reading.windKmh >= WIND_CEILING_KMH ? "> " : ""}${reading.windKmh.toFixed(0)} km/h`}
          />
          <Stat
            label="Pressure"
            value={`${reading.mbar.toFixed(reading.mbar < 10 ? 1 : 0)} mbar`}
          />
          <Stat label="Temperature" value={`${reading.tempC.toFixed(0)} °C`} />
        </div>
      )}
      <BarRow label="Signal link" value={signal} precision={0} />
      <div className={styles.statGrid}>
        <Stat label="Link status" value={signal > 0.01 ? "ACTIVE" : "LOST"} />
      </div>
    </>
  );
}

// SPACECRAFT section

function drawnScale(closerBy: number): string {
  if (closerBy > 1.5) return `${closerBy.toFixed(0)}x closer`;
  return Math.abs(closerBy - 1) < 0.02 ? "To scale" : "Nearly to scale";
}

function SpacecraftSection({
  state,
  speed,
  distanceMkm,
  lightDelaySec,
  isCruise,
  isHuygensWindow,
  tableauId,
  currentT,
}: {
  state: ReturnType<typeof stateAt>;
  speed: MissionSpeed;
  distanceMkm: number;
  lightDelaySec: number;
  isCruise: boolean;
  isHuygensWindow: boolean;
  tableauId: string;
  currentT: number;
}) {
  const flyby = flybyDistance(tableauId);
  return (
    <>
      <div className={styles.sectionLabel}>Navigation</div>
      <div className={styles.statGrid}>
        <Stat
          label="Velocity"
          value={`${speed.kms.toFixed(1)} km/s vs ${speed.frame}`}
        />
        <Stat
          label="Earth distance"
          value={
            distanceMkm < 100
              ? `${distanceMkm.toFixed(1)} mn km`
              : `${(distanceMkm / 1000).toFixed(2)} bn km`
          }
        />
        <Stat
          label="Light delay"
          value={
            lightDelaySec < 60
              ? `${lightDelaySec.toFixed(0)} s`
              : `${(lightDelaySec / 60).toFixed(1)} min`
          }
        />
        {flyby && (
          <>
            <Stat
              label="Closest approach"
              value={`~${Number(flyby.altitudeKm.toPrecision(2)).toLocaleString("en-US")} km`}
            />
            <Stat label="Drawn" value={drawnScale(flyby.closerBy)} />
          </>
        )}
      </div>

      {isHuygensWindow && (
        <HuygensSection
          signal={state.effects.huygensSignal}
          currentT={currentT}
        />
      )}

      {!isCruise && !isHuygensWindow && (
        <>
          <div className={styles.sectionLabel}>Mission ops</div>
          <BarRow label="SOI burn" value={state.effects.soiBurn} />
          <BarRow
            label="Disintegr."
            value={state.effects.disintegration}
            precision={1}
            warn
          />
        </>
      )}

      {tableauId.startsWith("finale_") && <FinaleTelemetryBlock t={currentT} />}
    </>
  );
}
