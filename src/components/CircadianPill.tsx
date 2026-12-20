/**
 * Dashboard day timeline (sunrise, sunset, midnight reset) plus location row. Sunrise/sunset widget with device-local GPS or manual timezone
 * preferences. Owns the clock, location form and request/status state, refreshes
 * saved choices across tabs and calculates events only after hydration. GPS is
 * explicitly requested; manual locations use labeled timezone-based estimates.
 * Mobile controls use a viewport-fixed dialog; desktop retains an anchored popover.
 */
import { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { LocateFixed, Moon, Sunrise, Sunset, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LOCATION_KEY, dayFraction, loadLocation, nextSolarEvent, saveLocation, validTimezone, type LocationPreference } from "@/lib/circadian";
import { TimezoneCombobox } from "@/components/TimezoneCombobox";
import { cityTimezoneMismatch, timezoneForCity } from "@/lib/timezones";

export function CircadianPill({ resetCountdown }: { resetCountdown: string }) {
  const [now, setNow] = useState<Date | null>(null);
  const [preference, setPreference] = useState<LocationPreference | null>(null);
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 640px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const [city, setCity] = useState("");
  const [timezone, setTimezone] = useState("");
  const [locating, setLocating] = useState(false);
  const [status, setStatus] = useState("");
  const timezoneMismatch = cityTimezoneMismatch(city, timezone);
  useEffect(() => {
    setNow(new Date());
    const refresh = () => {
      const saved = loadLocation();
      setPreference(saved);
      setCity(saved?.mode === "manual" ? saved.city : "");
      setTimezone(saved?.mode === "manual" ? saved.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone);
    };
    refresh();
    const onStorage = (event: StorageEvent) => { if (event.key === LOCATION_KEY || event.key === null) refresh(); };
    window.addEventListener("storage", onStorage);
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => { clearInterval(timer); window.removeEventListener("storage", onStorage); };
  }, []);
  const gps = preference?.mode === "gps";
  const coords = gps ? preference.coords : null;
  const zone = preference?.mode === "manual" ? preference.timezone : undefined;
  const sunrise = now ? nextSolarEvent(now, coords, zone, "sunrise") : null;
  const sunset = now ? nextSolarEvent(now, coords, zone, "sunset") : null;
  const pos = (date: Date | undefined) => date ? `${Math.min(96, Math.max(4, dayFraction(date, zone) * 100))}%` : undefined;
  const nowPos = now ? pos(now) : undefined;
  const summary = `Sunrise ${sunrise ? `in ${sunrise.countdown}` : "not expected soon"}, sunset ${sunset ? `in ${sunset.countdown}` : "not expected soon"}, daily reset at midnight in ${resetCountdown || "—"}.`;
  const apply = (value: LocationPreference) => {
    setPreference(value);
    setStatus(saveLocation(value) ? "Location preference saved on this device." : "Location selected, but this browser cannot save it for reloads.");
    setOpen(false);
  };
  const locate = () => {
    if (!navigator.geolocation) { setStatus("Location unavailable; using estimated local times."); return; }
    setLocating(true);
    setStatus("Finding local sunrise and sunset…");
    navigator.geolocation.getCurrentPosition((position) => {
      setLocating(false);
      apply({ mode: "gps", coords: { latitude: position.coords.latitude, longitude: position.coords.longitude } });
    }, () => { setLocating(false); setStatus("Location unavailable. Your previous choice is unchanged; you can save a manual timezone instead."); }, { timeout: 10000, maximumAge: 3600000 });
  };
  const locationTrigger = <Button variant="plain" aria-label="Choose sunrise and sunset location" title="Choose location" className="size-11 shrink-0 rounded-full"><LocateFixed size={17} /></Button>;
  const locationForm = <>
        {mobile ? <DialogPrimitive.Title className="pr-12 font-medium">Sunrise & sunset location</DialogPrimitive.Title> : <h2 className="font-medium">Sunrise & sunset location</h2>}
        <Button variant="outline" disabled={locating} onClick={locate} className="mt-3 min-h-11 w-full"><LocateFixed size={16} />{locating ? "Finding location…" : "Enable browser location"}</Button>
        <p className="mt-2 text-xs text-muted-foreground">GPS coordinates stay on this device.</p>
        <form className="mt-4 grid gap-3" onSubmit={(e) => {
          e.preventDefault();
          if (!validTimezone(timezone.trim())) { setStatus("Enter a valid timezone, such as Europe/London."); return; }
          apply({ mode: "manual", city: city.trim(), timezone: timezone.trim() });
        }}>
          {/* Dec 2026 research: a sample city looked like a saved city and undermined timezone trust. */}
          <div><label htmlFor="circadian-city" className="text-xs">City (optional)</label><Input id="circadian-city" aria-describedby={timezoneMismatch ? "city-timezone-warning" : undefined} className="mt-1 min-h-11" value={city} maxLength={100} onChange={(e) => {
            const name = e.target.value; setCity(name);
            const matched = timezoneForCity(name);
            if (matched) { setTimezone(matched); setStatus(`Timezone matched to ${matched}.`); }
            else setStatus(name.trim() ? "City not recognized yet. Your selected timezone is unchanged." : "");
          }} placeholder="Enter your city (optional)" /></div>
          <div><label htmlFor="circadian-timezone" className="text-xs">Timezone</label><TimezoneCombobox value={timezone} onChange={(value) => { setTimezone(value); setStatus("Timezone selected."); }} /></div>
          {/* Dec 2026 research: flag manual overrides that visibly conflict with a recognizable city. */}
          {timezoneMismatch && <div className="rounded-xl border border-energy/30 bg-energy/5 p-3">
            <p id="city-timezone-warning" role="status" className="text-xs leading-relaxed text-foreground">{city.trim()} is usually {timezoneMismatch.label.replace(/\s*\([^)]*\)/g, "")} — update timezone?</p>
            <Button type="button" variant="outline" className="mt-2 h-auto min-h-11 w-full whitespace-normal text-xs" onClick={() => { setTimezone(timezoneMismatch.value); setStatus(`Timezone updated to ${timezoneMismatch.label}.`); }}>Use {timezoneMismatch.label.replace(/\s*\([^)]*\)/g, "")}</Button>
          </div>}
          <p id="timezone-note" className="text-xs text-muted-foreground">Manual times are 6am / 6pm estimates in the selected timezone, not calculated solar times.</p>
          <Button type="submit" className="min-h-11">Save manual location</Button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground" role="status">{status}</p>
  </>;
  return <div className="space-y-4 md:space-y-3">
    {/* === Day timeline: decorative bar, readable labels below === */}
    <div>
      <p className="sr-only">{summary}</p>
      <div aria-hidden="true" className="relative mx-2 mt-8 h-2.5 rounded-full" style={{ background: "var(--gradient-day)" }}>
        {nowPos && <span className="absolute -top-7 -translate-x-1/2 whitespace-nowrap px-1 text-xs font-medium leading-4 text-foreground" style={{ left: `clamp(1.25rem, ${nowPos}, calc(100% - 1.25rem))` }}>Now</span>}
        {nowPos && <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground" style={{ left: nowPos }} />}
      </div>
      {/* Dec 2026 research: mobile icons and labels felt cramped; separate them and shorten Reset below 400px. */}
      <div aria-hidden="true" className="mt-4 grid grid-cols-3 gap-3 text-xs leading-relaxed text-muted-foreground md:mt-3 md:gap-2">
        <div className="flex min-w-0 flex-col items-center gap-2 text-center md:gap-1"><Sunrise size={18} strokeWidth={2} className="shrink-0 text-energy" /><p><span className="block font-medium text-foreground">Sunrise</span>{sunrise ? `in ${sunrise.countdown}` : "—"}</p></div>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center md:gap-1"><Sunset size={18} strokeWidth={2} className="shrink-0 text-energy" /><p><span className="block font-medium text-foreground">Sunset</span>{sunset ? `in ${sunset.countdown}` : "—"}</p></div>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center md:gap-1"><Moon size={18} strokeWidth={2} className="shrink-0 text-sleep" /><p><span className="block font-medium text-foreground"><span className="min-[400px]:hidden">Reset</span><span className="hidden min-[400px]:inline">Midnight reset</span></span>{resetCountdown ? `in ${resetCountdown}` : "—"}</p></div>
      </div>
    </div>
    {/* === Location row === */}
    {/* Dec 2026 research: collapse location context so repeat habit logging stays prominent. */}
    <div className="circadian-glass flex items-center gap-2 border border-border pl-4 pr-1.5">
      <div className="min-w-0 flex-1 text-xs">
        <p className={`truncate font-medium ${gps ? "text-trend-positive" : "text-foreground"}`} title={gps ? "Hyper-local (GPS)" : `Estimated · 6am / 6pm · ${preference?.mode === "manual" ? preference.city || preference.timezone : "local"}`}>
          <span>{gps ? "Hyper-local (GPS)" : "Manual / Estimated"}</span>
          {preference?.mode === "manual" && <span className="font-normal text-muted-foreground"> · {preference.city || preference.timezone}</span>}
        </p>
        {!gps && <p className="sr-only">Estimated · 6am / 6pm{preference?.mode === "manual" ? ` · ${preference.city || preference.timezone}` : " local"}</p>}
      </div>
    {mobile ? <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>{locationTrigger}</DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background/80" />
        <DialogPrimitive.Content aria-label="Circadian location" aria-describedby={undefined} className="fixed left-4 right-4 z-50 max-h-[75dvh] overflow-y-auto rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-lg" style={{ bottom: "max(1rem, env(safe-area-inset-bottom))" }}>
          <DialogPrimitive.Close asChild><Button variant="plain" aria-label="Close location" className="absolute right-2 top-2 size-11"><X size={18} /></Button></DialogPrimitive.Close>
          {locationForm}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root> : <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>{locationTrigger}</PopoverTrigger>
      <PopoverContent align="end" collisionPadding={16} className="w-80 max-w-[calc(100vw-2rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto" aria-label="Circadian location">
        {locationForm}
      </PopoverContent>
    </Popover>}
    </div>
    {!open && <p className="sr-only" role="status">{status}</p>}
  </div>;
}