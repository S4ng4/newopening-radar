'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  createSavedRadarAction,
  deleteSavedPlaceAction,
  deleteSavedRadarAction,
  savePlaceAction,
  toggleRadarAlertsAction,
  updateSavedPlaceAction,
} from '@/app/(protected)/dashboard/actions';
import { SUPPORTED_METROS } from '@/lib/radar/feeds';
import type {
  RadarOpening,
  SavedPlace,
  SavedPlaceStatus,
  SavedRadar,
} from '@/types/database';

interface DashboardWorkspaceProps {
  openings: RadarOpening[];
  savedRadars: SavedRadar[];
  savedPlaces: SavedPlace[];
  isPro: boolean;
  totalAvailable: number;
  isLive: boolean;
}

const PLACE_STATUS_OPTIONS: SavedPlaceStatus[] = [
  'new',
  'contacted',
  'visited',
  'ignored',
];

const KNOWN_CATEGORIES = [
  'Full Liquor',
  'Beer & Wine',
  'Restaurant (30+ Seats)',
  'Bar / Assembly',
  'Food & Beverage',
  'Alcohol License',
];

function scoreBadgeCls(tier: RadarOpening['scoreTier']) {
  if (tier === 'Hot') {
    return 'border-[#FF647C]/40 bg-[#FF647C]/15 text-[#FF647C]';
  }
  if (tier === 'Warm') {
    return 'border-[#FFBF69]/40 bg-[#FFBF69]/15 text-[#FFBF69]';
  }
  return 'border-[#384C69] bg-[#162238] text-[#C5D2E3]';
}

export function DashboardWorkspace({
  openings,
  savedRadars,
  savedPlaces,
  isPro,
  totalAvailable,
  isLive,
}: DashboardWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const radarFormRef = useRef<HTMLFormElement>(null);

  const savedExternalIds = useMemo(
    () => new Set(savedPlaces.map((p) => p.place_external_id).filter(Boolean)),
    [savedPlaces]
  );

  const categories = useMemo(() => {
    const set = new Set([...KNOWN_CATEGORIES, ...openings.map((o) => o.category)]);
    if (categoryFilter !== 'all') set.add(categoryFilter);
    return [...set].sort();
  }, [openings, categoryFilter]);

  const filteredOpenings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return openings.filter((item) => {
      if (cityFilter !== 'all') {
        const target = cityFilter.toLowerCase();
        const matchesCity =
          item.metro.toLowerCase().includes(target) ||
          item.city.toLowerCase().includes(target);
        if (!matchesCity) return false;
      }
      if (categoryFilter !== 'all') {
        const targetCat = categoryFilter.toLowerCase();
        if (!item.category.toLowerCase().includes(targetCat)) {
          return false;
        }
      }
      if (q) {
        const hay = `${item.businessName} ${item.address} ${item.city} ${item.category} ${item.sourceName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [openings, query, cityFilter, categoryFilter]);

  function handleSavePlace(item: RadarOpening) {
    setFeedback(null);
    startTransition(async () => {
      const res = await savePlaceAction({
        placeExternalId: item.externalId,
        placeName: item.businessName,
        address: item.address,
        category: item.category,
      });
      setFeedback(
        res?.error
          ? `Error: ${res.error}`
          : `Saved "${item.businessName}" to your monitored places.`
      );
    });
  }

  function handleCreateRadar(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const res = await createSavedRadarAction(formData);
      if (res?.error) {
        setFeedback(`Error: ${res.error}`);
      } else {
        radarFormRef.current?.reset();
        setFeedback('Saved territory radar.');
      }
    });
  }

  function applyRadar(radar: SavedRadar) {
    setCityFilter(radar.city);
    setCategoryFilter(radar.category || 'all');
    setFeedback(`Applied radar "${radar.name}" (${radar.city}).`);
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#263449] bg-[#111A2C] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#9BAAC0]">
            Feed Access
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-[#F4F7FC]">
              {openings.length}
              <span className="ml-1 text-sm font-normal text-[#9BAAC0]">
                / {totalAvailable}
              </span>
            </span>
            <span className="font-mono text-[11px] text-[#42D6A4]">
              {isLive ? 'Live US Feeds' : 'Snapshot'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#263449] bg-[#111A2C] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#9BAAC0]">
            Saved Radars
          </div>
          <div className="mt-1 text-2xl font-bold text-[#C7F36B]">
            {savedRadars.length}
          </div>
        </div>

        <div className="rounded-2xl border border-[#263449] bg-[#111A2C] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#9BAAC0]">
            Monitored Places
          </div>
          <div className="mt-1 text-2xl font-bold text-[#F4F7FC]">
            {savedPlaces.length}
          </div>
        </div>

        <div className="rounded-2xl border border-[#263449] bg-[#111A2C] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#9BAAC0]">
            Contacted / Visited
          </div>
          <div className="mt-1 text-2xl font-bold text-[#42D6A4]">
            {
              savedPlaces.filter(
                (p) => p.status === 'contacted' || p.status === 'visited'
              ).length
            }
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className="rounded-xl border border-[#C7F36B]/40 bg-[#C7F36B]/10 px-4 py-2.5 font-mono text-xs text-[#C7F36B]"
          role="status"
        >
          {feedback}
        </div>
      )}

      {/* Main Two-Column Grid: Live Radar Feed (Left) + Saved Radars & Places (Right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Live Filings Feed */}
        <section className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-[#263449] bg-[#111A2C] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#F4F7FC]">
                  Hospitality Filing Radar
                </h2>
                <p className="font-mono text-[11px] text-[#9BAAC0]">
                  Public license records — administrative signals, not confirmed openings.
                </p>
              </div>
              <span className="rounded-full border border-[#384C69] bg-[#0B1220] px-2.5 py-1 font-mono text-[11px] text-[#C5D2E3]">
                {filteredOpenings.length} shown {!isPro && '(Preview cap)'}
              </span>
            </div>

            {/* Filter Bar */}
            <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search venue, street..."
                className="rounded-xl border border-[#384C69] bg-[#0B1220] px-3 py-2 text-sm text-[#F4F7FC] placeholder-[#9BAAC0]/60 focus:border-[#C7F36B] focus:outline-none"
              />
              <select
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                className="rounded-xl border border-[#384C69] bg-[#0B1220] px-3 py-2 text-sm text-[#F4F7FC] focus:border-[#C7F36B] focus:outline-none"
              >
                <option value="all">All metros</option>
                {SUPPORTED_METROS.map((m) => (
                  <option key={m.slug} value={m.label}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-xl border border-[#384C69] bg-[#0B1220] px-3 py-2 text-sm text-[#F4F7FC] focus:border-[#C7F36B] focus:outline-none"
              >
                <option value="all">All categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Filings List */}
            <div className="mt-4 divide-y divide-[#263449]">
              {filteredOpenings.length === 0 ? (
                <p className="py-8 text-center font-mono text-xs text-[#9BAAC0]">
                  No openings match the current filter.
                </p>
              ) : (
                filteredOpenings.map((item) => {
                  const isSaved = savedExternalIds.has(item.externalId);
                  return (
                    <article
                      key={item.externalId}
                      className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${scoreBadgeCls(
                              item.scoreTier
                            )}`}
                          >
                            {item.leadScore}/100 · {item.scoreTier}
                          </span>
                          <span className="rounded-md border border-[#C7F36B]/35 bg-[#C7F36B]/10 px-2 py-0.5 font-mono text-[11px] text-[#C7F36B]">
                            {item.stageLabel}
                          </span>
                          <span className="rounded-md border border-[#384C69] bg-[#162238] px-2 py-0.5 font-mono text-[11px] text-[#C5D2E3]">
                            {item.category} · Inf
                          </span>
                        </div>
                        <h3 className="truncate text-base font-bold text-[#F4F7FC]">
                          {item.businessName}
                        </h3>
                        <p className="text-xs text-[#9BAAC0]">
                          {item.address} ·{' '}
                          <span className="font-mono">
                            {item.filingDate || 'Recent'} · {item.sourceName}
                          </span>
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <a
                          href={item.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-[#384C69] bg-[#0B1220] px-3 py-2 font-mono text-xs font-semibold text-[#C5D2E3] transition hover:border-[#C7F36B] hover:text-[#C7F36B]"
                        >
                          Maps ↗
                        </a>
                        <button
                          type="button"
                          disabled={isSaved || isPending}
                          onClick={() => handleSavePlace(item)}
                          className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                            isSaved
                              ? 'border border-[#42D6A4]/40 bg-[#42D6A4]/15 text-[#42D6A4]'
                              : 'bg-[#C7F36B] text-[#0B1220] hover:bg-[#D8F98F]'
                          } disabled:cursor-default disabled:opacity-75`}
                        >
                          {isSaved ? 'Saved ✓' : '+ Save'}
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* Right Sidebar: Saved Radars + Saved Places CRM */}
        <aside className="space-y-6 lg:col-span-5">
          {/* Saved Radars Panel */}
          <section className="rounded-2xl border border-[#263449] bg-[#111A2C] p-5">
            <h2 className="text-base font-bold text-[#F4F7FC]">
              Saved Territory Radars
            </h2>
            <p className="mt-0.5 text-xs text-[#9BAAC0]">
              Save recurring city and category filters for your territory.
            </p>

            <form
              ref={radarFormRef}
              action={handleCreateRadar}
              className="mt-4 space-y-2.5"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  name="name"
                  type="text"
                  required
                  placeholder="Radar name (e.g. Philly Bars)"
                  className="rounded-lg border border-[#384C69] bg-[#0B1220] px-3 py-2 text-xs text-[#F4F7FC] placeholder-[#9BAAC0]/60 focus:border-[#C7F36B] focus:outline-none"
                />
                <select
                  name="city"
                  defaultValue={
                    cityFilter !== 'all' ? cityFilter : 'Philadelphia, PA'
                  }
                  required
                  className="rounded-lg border border-[#384C69] bg-[#0B1220] px-3 py-2 text-xs text-[#F4F7FC] focus:border-[#C7F36B] focus:outline-none"
                >
                  {SUPPORTED_METROS.map((m) => (
                    <option key={m.slug} value={m.label}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  name="category"
                  defaultValue={categoryFilter !== 'all' ? categoryFilter : ''}
                  aria-label="Category filter (optional)"
                  className="col-span-2 rounded-lg border border-[#384C69] bg-[#0B1220] px-3 py-2 text-xs text-[#F4F7FC] focus:border-[#C7F36B] focus:outline-none"
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  name="radius_km"
                  type="number"
                  min={1}
                  max={250}
                  defaultValue={10}
                  aria-label="Radius in km"
                  className="rounded-lg border border-[#384C69] bg-[#0B1220] px-3 py-2 text-xs text-[#F4F7FC] focus:border-[#C7F36B] focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#C5D2E3]">
                  <input
                    type="checkbox"
                    name="alerts_enabled"
                    className="h-4 w-4 accent-[#C7F36B]"
                  />
                  Enable alerts
                </label>
                <button
                  type="submit"
                  disabled={isPending}
                  className="cursor-pointer rounded-full bg-[#C7F36B] px-4 py-1.5 text-xs font-bold text-[#0B1220] transition hover:bg-[#D8F98F] disabled:opacity-60"
                >
                  + Save Radar
                </button>
              </div>
            </form>

            <div className="mt-4 space-y-2">
              {savedRadars.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#263449] py-4 text-center font-mono text-xs text-[#9BAAC0]">
                  No saved radars yet.
                </p>
              ) : (
                savedRadars.map((radar) => (
                  <div
                    key={radar.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#263449] bg-[#0B1220] px-3 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => applyRadar(radar)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <div className="truncate text-sm font-semibold text-[#F4F7FC] hover:text-[#C7F36B]">
                        {radar.name}
                      </div>
                      <div className="font-mono text-[11px] text-[#9BAAC0]">
                        {radar.city}
                        {radar.category ? ` · ${radar.category}` : ''} ·{' '}
                        {radar.radius_km} km
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            await toggleRadarAlertsAction(
                              radar.id,
                              !radar.alerts_enabled
                            );
                          })
                        }
                        className={`cursor-pointer rounded-md border px-2 py-1 font-mono text-[10px] font-semibold ${
                          radar.alerts_enabled
                            ? 'border-[#42D6A4]/40 bg-[#42D6A4]/15 text-[#42D6A4]'
                            : 'border-[#384C69] text-[#9BAAC0]'
                        }`}
                      >
                        {radar.alerts_enabled ? 'Alerts ON' : 'Alerts OFF'}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            await deleteSavedRadarAction(radar.id);
                          })
                        }
                        aria-label={`Delete radar ${radar.name}`}
                        className="cursor-pointer rounded-md border border-[#384C69] px-2 py-1 font-mono text-[10px] text-[#FF647C] hover:border-[#FF647C]/50"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Saved Places Pipeline Panel */}
          <section className="rounded-2xl border border-[#263449] bg-[#111A2C] p-5">
            <h2 className="text-base font-bold text-[#F4F7FC]">
              Saved Places Pipeline
            </h2>
            <p className="mt-0.5 text-xs text-[#9BAAC0]">
              Track outreach status and private notes for your saved venues.
            </p>

            <div className="mt-4 space-y-3">
              {savedPlaces.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#263449] py-5 text-center font-mono text-xs text-[#9BAAC0]">
                  Click “+ Save” on any opening to track it here.
                </p>
              ) : (
                savedPlaces.map((place) => (
                  <SavedPlaceCard
                    key={place.id}
                    place={place}
                    disabled={isPending}
                    onSave={(status, notes) =>
                      startTransition(async () => {
                        const res = await updateSavedPlaceAction(
                          place.id,
                          status,
                          notes
                        );
                        setFeedback(
                          res?.error
                            ? `Error: ${res.error}`
                            : `Updated "${place.place_name}" (${status}).`
                        );
                      })
                    }
                    onDelete={() =>
                      startTransition(async () => {
                        await deleteSavedPlaceAction(place.id);
                        setFeedback(`Removed "${place.place_name}".`);
                      })
                    }
                  />
                ))
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function SavedPlaceCard({
  place,
  disabled,
  onSave,
  onDelete,
}: {
  place: SavedPlace;
  disabled: boolean;
  onSave: (status: SavedPlaceStatus, notes: string) => void;
  onDelete: () => void;
}) {
  const [status, setStatus] = useState<SavedPlaceStatus>(place.status);
  const [notes, setNotes] = useState<string>(place.notes || '');

  useEffect(() => {
    setStatus(place.status);
    setNotes(place.notes || '');
  }, [place.status, place.notes]);

  return (
    <div className="space-y-2.5 rounded-xl border border-[#263449] bg-[#0B1220] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-[#F4F7FC]">
            {place.place_name}
          </h3>
          {place.address && (
            <p className="truncate text-xs text-[#9BAAC0]">{place.address}</p>
          )}
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={onDelete}
          aria-label={`Remove ${place.place_name}`}
          className="cursor-pointer rounded border border-[#384C69] px-1.5 py-0.5 font-mono text-[10px] text-[#FF647C] hover:border-[#FF647C]/50"
        >
          ✕
        </button>
      </div>

      <div className="flex items-center gap-2">
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as SavedPlaceStatus)}
          aria-label={`Status for ${place.place_name}`}
          className="rounded-lg border border-[#384C69] bg-[#111A2C] px-2.5 py-1.5 font-mono text-xs text-[#F4F7FC] focus:border-[#C7F36B] focus:outline-none"
        >
          {PLACE_STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
        {place.category && (
          <span className="truncate font-mono text-[11px] text-[#9BAAC0]">
            {place.category}
          </span>
        )}
      </div>

      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={2}
        placeholder="Outreach notes, tasting follow-up..."
        className="w-full rounded-lg border border-[#384C69] bg-[#111A2C] px-2.5 py-1.5 text-xs text-[#F4F7FC] placeholder-[#9BAAC0]/60 focus:border-[#C7F36B] focus:outline-none"
      />

      <div className="flex justify-end">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSave(status, notes)}
          className="cursor-pointer rounded-lg border border-[#C7F36B]/45 bg-[#C7F36B]/15 px-3 py-1 font-mono text-[11px] font-semibold text-[#C7F36B] transition hover:bg-[#C7F36B] hover:text-[#0B1220] disabled:opacity-60"
        >
          Save note &amp; status
        </button>
      </div>
    </div>
  );
}
