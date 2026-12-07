/**
 * Dashboard day timeline (sunrise, sunset, midnight reset) plus location row. Sunrise/sunset widget with device-local GPS or manual timezone
 * preferences. Owns the clock, location form and request/status state, refreshes
 * saved choices across tabs and calculates events only after hydration. GPS is
 * explicitly requested; manual locations use labeled timezone-based estimates.
 */
import { useEffect, useState } from "react";
import { LocateFixed, Moon, Sun, Sunset } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LOCATION_KEY, dayFraction, loadLocation, nextSolarEvent, saveLocation, validTimezone, type LocationPreference } from "@/lib/circadian";
import { TimezoneCombobox } from "@/components/TimezoneCombobox";
import { timezoneForCity } from "@/lib/timezones";

export function CircadianPill({ resetCountdown }: { resetCountdown: string }) {
  const [now, setNow] = useState<Date | null>(null);
  const [preference, setPreference] = useState<LocationPreference | null>(null);
  const [open, setOpen] = useState(false);
  const [city, setCity] = useState("");
  const [timezone, setTimezone] = useState("");
  const [locating, setLocating] = useState(false);
  const [status, setStatus] = useState("");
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
  return <div className="space-y-3">
    {/* === Day timeline: decorative bar, readable labels below === */}
    <div>
      <p className="sr-only">{summary}</p>
      <div aria-hidden="true" className="relative mx-2 mt-6 h-2.5 rounded-full" style={{ background: "var(--gradient-day)" }}>
        {nowPos && <span className="absolute -top-6 -translate-x-1/2 text-[11px] font-medium text-foreground" style={{ left: nowPos }}>Now</span>}
        {nowPos && <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground" style={{ left: nowPos }} />}
        {sunrise && <Sun size={16} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-energy" style={{ left: pos(sunrise.at) }} />}
        {sunset && <Sunset size={16} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-energy" style={{ left: pos(sunset.at) }} />}
        <span className="absolute -top-6 right-0 text-[11px] text-muted-foreground">Reset</span>
        <Moon size={15} className="absolute right-0 top-1/2 translate-x-1/3 -translate-y-1/2 text-sleep" />
      </div>
      <div aria-hidden="true" className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground">
        <p><span className="block text-foreground">Sunrise</span>{sunrise ? `in ${sunrise.countdown}` : "—"}</p>
        <p className="text-center"><span className="block text-foreground">Sunset</span>{sunset ? `in ${sunset.countdown}` : "—"}</p>
        <p className="text-right"><span className="block text-foreground">Midnight reset</span>{resetCountdown ? `in ${resetCountdown}` : "—"}</p>
      </div>
    </div>
    {/* === Location row === */}
    <div className="circadian-glass flex items-center gap-2 border border-border py-1.5 pl-4 pr-1.5">
      <div className="min-w-0 flex-1 text-xs">
        <p className={`font-medium ${gps ? "text-trend-positive" : "text-foreground"}`}>{gps ? "Hyper-local (GPS)" : "Manual / Estimated"}</p>
        {!gps && <p className="break-words text-muted-foreground">Estimated · 6am / 6pm{preference?.mode === "manual" ? ` · ${preference.city || preference.timezone}` : " local"}</p>}
      </div>
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild><Button variant="plain" aria-label="Choose sunrise and sunset location" title="Choose location" className="size-11 shrink-0 rounded-full"><LocateFixed size={17} /></Button></PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)]" aria-label="Circadian location">
        <h2 className="font-medium">Sunrise & sunset location</h2>
        <Button variant="outline" disabled={locating} onClick={locate} className="mt-3 min-h-11 w-full"><LocateFixed size={16} />{locating ? "Finding location…" : "Enable browser location"}</Button>
        <p className="mt-2 text-xs text-muted-foreground">GPS coordinates stay on this device.</p>
        <form className="mt-4 grid gap-3" onSubmit={(e) => {
          e.preventDefault();
          if (!validTimezone(timezone.trim())) { setStatus("Enter a valid timezone, such as Europe/London."); return; }
          apply({ mode: "manual", city: city.trim(), timezone: timezone.trim() });
        }}>
          <div><label htmlFor="circadian-city" className="text-xs">City (optional)</label><Input id="circadian-city" className="mt-1 min-h-11" value={city} maxLength={100} onChange={(e) => {
            const name = e.target.value; setCity(name);
            const matched = timezoneForCity(name);
            if (matched) { setTimezone(matched); setStatus(`Timezone matched to ${matched}.`); }
            else setStatus(name.trim() ? "City not recognized yet. Your selected timezone is unchanged." : "");
          }} placeholder="Los Angeles" /></div>
          <div><label htmlFor="circadian-timezone" className="text-xs">Timezone</label><TimezoneCombobox value={timezone} onChange={(value) => { setTimezone(value); setStatus("Timezone selected."); }} /></div>
          <p id="timezone-note" className="text-xs text-muted-foreground">Manual times are 6am / 6pm estimates in the selected timezone, not calculated solar times.</p>
          <Button type="submit" className="min-h-11">Save manual location</Button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground" role="status">{status}</p>
      </PopoverContent>
    </Popover>
    </div>
    {!open && <p className="sr-only" role="status">{status}</p>}
  </div>;
}