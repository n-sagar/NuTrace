import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CircadianPill } from "@/components/CircadianPill";
import { LOCATION_KEY } from "@/lib/circadian";

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

describe("Responsive location controls", () => {
  it("opens mobile location choices, saves the manual timezone and restores trigger focus", async () => {
    const original = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ ...original(query), matches: query === "(max-width: 640px)" }));
    render(<CircadianPill resetCountdown="4h" />);
    const trigger = screen.getByRole("button", { name: "Choose sunrise and sunset location" });
    fireEvent.click(trigger);
    const close = screen.getByRole("button", { name: "Close location" });
    await waitFor(() => expect(close).toHaveFocus());
    fireEvent.change(screen.getByLabelText("City (optional)"), { target: { value: "Los Angeles" } });
    expect(screen.getByRole("combobox", { name: "Timezone" })).toHaveTextContent("America/Los_Angeles");
    fireEvent.click(screen.getByRole("button", { name: "Save manual location" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem(LOCATION_KEY) ?? "null")).toEqual({ mode: "manual", city: "Los Angeles", timezone: "America/Los_Angeles" });
    await waitFor(() => expect(trigger).toHaveFocus());
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole("button", { name: "Close location" })).toHaveFocus());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("keeps the anchored desktop popover", () => {
    render(<CircadianPill resetCountdown="4h" />);
    fireEvent.click(screen.getByRole("button", { name: "Choose sunrise and sunset location" }));
    expect(screen.getByRole("dialog", { name: "Circadian location" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close location" })).not.toBeInTheDocument();
  });

  it("warns after a manual timezone override and offers a one-tap saved correction", async () => {
    render(<CircadianPill resetCountdown="4h" />);
    fireEvent.click(screen.getByRole("button", { name: "Choose sunrise and sunset location" }));
    const city = screen.getByLabelText("City (optional)");
    fireEvent.change(city, { target: { value: "Los Angeles" } });
    const timezone = screen.getByRole("combobox", { name: "Timezone" });
    expect(timezone).toHaveTextContent("America/Los_Angeles");
    fireEvent.click(timezone);
    fireEvent.click(screen.getByRole("option", { name: "Eastern Time (US & Canada) — America/New_York" }));
    expect(screen.getByText("Los Angeles is usually Pacific Time — update timezone?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use Pacific Time" }));
    expect(timezone).toHaveTextContent("America/Los_Angeles");
    expect(screen.queryByText("Los Angeles is usually Pacific Time — update timezone?")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save manual location" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem(LOCATION_KEY) ?? "null")).toMatchObject({ city: "Los Angeles", timezone: "America/Los_Angeles" });
  });

  it("also warns for previously saved mismatches without silently changing saved choices", async () => {
    const saved = { mode: "manual", city: "Los Angeles", timezone: "America/New_York" };
    localStorage.setItem(LOCATION_KEY, JSON.stringify(saved));
    render(<CircadianPill resetCountdown="4h" />);
    fireEvent.click(screen.getByRole("button", { name: "Choose sunrise and sunset location" }));
    expect(await screen.findByText("Los Angeles is usually Pacific Time — update timezone?")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(LOCATION_KEY) ?? "null")).toEqual(saved);
    fireEvent.change(screen.getByLabelText("City (optional)"), { target: { value: "Springfield" } });
    expect(screen.queryByRole("button", { name: "Use Pacific Time" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Timezone" })).toHaveTextContent("America/New_York");
  });
});
