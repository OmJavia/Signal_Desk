"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { THEMES } from "./theme-toggle";

export function ThemePreference() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- theme is only known after hydration
  useEffect(() => setMounted(true), []);
  return (
    <RadioGroup
      value={mounted ? theme : undefined}
      onValueChange={setTheme}
      aria-label="Theme"
      className="grid grid-cols-3 gap-2"
    >
      {THEMES.map((t) => (
        <Label
          key={t.value}
          htmlFor={`theme-${t.value}`}
          className="flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-lg border px-2 py-3 text-ui has-data-[state=checked]:border-foreground has-data-[state=checked]:font-semibold"
        >
          <t.icon className="size-4" aria-hidden />
          <span className="flex items-center gap-1.5">
            <RadioGroupItem id={`theme-${t.value}`} value={t.value} />
            {t.label}
          </span>
        </Label>
      ))}
    </RadioGroup>
  );
}
