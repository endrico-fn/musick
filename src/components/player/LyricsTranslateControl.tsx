import { Check, ChevronDown, Languages } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/primitives/DropdownMenu";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { Spinner } from "@/components/primitives/Spinner";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { TRANSLATE_LANGUAGES, type TranslateLanguageOption } from "@/lib/languages";

interface LyricsTranslateControlProps {
  langOption: TranslateLanguageOption;
  translateEnabled: boolean;
  translating: boolean;
  sameLanguage?: boolean;
  onToggleTranslate: () => void;
  onSelectLanguage: (code: string) => void;
}

export function LyricsTranslateControl({
  langOption,
  translateEnabled,
  translating,
  sameLanguage = false,
  onToggleTranslate,
  onSelectLanguage,
}: LyricsTranslateControlProps) {
  const toggleLabel = sameLanguage
    ? `Already in ${langOption.label} — click to hide`
    : translateEnabled
      ? `Hide ${langOption.label} translation`
      : `Translate to ${langOption.label}`;

  return (
    <div className="inline-flex shrink-0 items-center rounded-md border border-border-subtle/80 bg-bg-surface/85 p-0.5">
      <Tooltip label={toggleLabel} side="bottom">
        <button
          type="button"
          onClick={onToggleTranslate}
          aria-label={
            translateEnabled
              ? `Hide ${langOption.label} translation`
              : `Translate lyrics to ${langOption.label}`
          }
          aria-pressed={translateEnabled}
          className={cn(
            "relative inline-flex h-6 w-7 cursor-pointer items-center justify-center rounded-sm transition-colors duration-fast ease-utilitarian",
            translateEnabled
              ? "bg-accent text-accent-fg"
              : "text-text-secondary hover:bg-bg-hover hover:text-text-primary",
          )}
        >
          {translating ? (
            <Spinner size="sm" label="Translating lyrics" />
          ) : (
            <Languages className="h-3.5 w-3.5" strokeWidth={1.7} />
          )}
        </button>
      </Tooltip>

      <DropdownMenu>
        <Tooltip label={`Translation language · ${langOption.label}`}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Choose lyrics translation language"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted transition-colors duration-fast hover:bg-bg-hover hover:text-text-primary"
            >
              <ChevronDown className="h-3 w-3" strokeWidth={1.8} />
            </button>
          </DropdownMenuTrigger>
        </Tooltip>
        <DropdownMenuContent align="end" className="p-0">
          <ScrollArea className="h-64 w-48 p-1">
            {TRANSLATE_LANGUAGES.map((item) => {
              const selected = item.code.toLowerCase() === langOption.code.toLowerCase();
              return (
                <DropdownMenuItem
                  key={item.code}
                  active={selected}
                  onSelect={() => onSelectLanguage(item.code)}
                >
                  <span className="w-7 font-mono text-meta text-text-muted">{item.short}</span>
                  <span className="flex-1">{item.label}</span>
                  {selected ? <Check className="h-3.5 w-3.5 text-text-primary" /> : null}
                </DropdownMenuItem>
              );
            })}
          </ScrollArea>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
